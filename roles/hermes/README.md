# Hermes Agent

Deploys the official stable Docker image as an always-on Matrix gateway. It
uses `https://matrix.frai.se` and `@hermes:frai.se`; Matrix E2EE is required.
Hermes uses the `aiagents` Docker bridge. The gateway's Webapp listens on TCP 9119
inside the container, without a published host port. Traefik routes only the
Webapp; the separate OpenAI-compatible API has no published port.
The Docker health
check only verifies the CLI starts: it does not establish gateway readiness,
Matrix connectivity, encryption, or a working model provider.

Set `hermes_matrix_allowed_users` to a nonempty list of trusted full Matrix
user IDs in inventory before deployment. The role refuses an empty list. The
user allowlist applies to DMs as well as rooms; upstream's room allowlist does
not restrict two-person DMs. Do not enable Matrix or gateway allow-all settings.
The role needs Docker and `docker.dir.config` on the target; `hermes_data_path`
can override the data location. The 4 GiB memory limit is shared by Hermes and
commands it runs.

The Webapp uses Authelia OIDC with a public PKCE client (no client secret).
Set `authelia_hermes_allowed_user` to the exact Authelia username before
deploying Authelia; its Hermes policy denies everyone when the variable is
unset. Only this user may authorize, with two-factor authentication.

Before deploying Hermes, the operator must create the `aiagents` network through
the Docker role and apply the firewall role from `playbooks/common.yml`. The
firewall permits HTTPS on TCP 443; port 80 is not externally accessible.
Deploy `playbooks/traefik.yml` on BEOKPDCOVM04. Its host-networked Traefik uses
the Docker socket proxy on its dedicated bridge and can reach local bridge
addresses. The proxy allows connections from the bridge gateway; the host
firewall drops forwarded traffic to the proxy. Its read-only Docker API remains
accessible to local host processes. Traefik's administrative endpoint listens
on port 8080; the host firewall does not allow external access to it.
Internal DNS points `hermes.frai.se` directly to the host.

For host-networked Traefik, the role sets `net.ipv4.ip_unprivileged_port_start`
to `80` on the host. This allows all unprivileged local processes, not just
Traefik, to bind ports 80 and above, including IPv4 and IPv6 port 443.

For off-VPN access, add `hermes.frai.se` as a published application route on
the existing DCO Cloudflare Tunnel. Set the origin service to
`https://10.10.48.37:443` and both the origin server name and HTTP Host header
to `hermes.frai.se`. Keep TLS certificate verification enabled. Use the
Tunnel's proxied DNS record for the public hostname. The Tunnel is managed
in Cloudflare; this repository only deploys its connector.

The connector reaches Traefik's `web-secure` entrypoint from the DCO services
network, which is allowed by its `internal-only` middleware. The Hermes router
requires the `auth-fraise` Authelia middleware, and the Webapp still checks
the restricted OIDC login. The bridge backend uses unencrypted HTTP and must
not be exposed to untrusted bridge peers. The Webapp listens on IPv4;
Traefik supports IPv6 clients.

The initial configuration trusts the `aiagents` bridge's IPv4 and IPv6 gateway
addresses for forwarded headers. Verify the source address Hermes actually sees
when host-networked Traefik connects. For existing installations, ensure
`dashboard.trusted_proxies` includes the configured addresses before deploying.
The Webapp still reads that key and the `HERMES_DASHBOARD_OIDC_*` environment
variables. Apply Authelia, firewall, and Traefik configuration before deploying
the Webapp and publishing the Tunnel route. The username restriction is
essential: Webapp users have full agent control.

## Upgrading from the Web Dashboard

Run the updated Hermes playbook to move the existing HTTPS address to the
gateway Webapp. Ansible merges the listener settings into the existing
`config.yaml`, keeps a backup when the file changes, and recreates the
container without the standalone dashboard. Avoid changing settings in Hermes
during the upgrade. The persisted data and the Authelia client and callback
stay in place. The Webapp is the Hermes Desktop workspace in the browser;
legacy dashboard admin pages are no longer served.

After deployment, run `docker exec -u hermes hermes hermes webapp --status` on
the host. From off VPN, confirm `auth.frai.se` is reachable and sign in again
at `https://hermes.frai.se`. Check that an unapproved account is denied, and
send a test message over Matrix.

## First use

After an operator deploys `playbooks/hermes.yml` and connects to the host:

```sh
docker exec -it -u hermes hermes hermes model
docker exec -it -u hermes hermes hermes gateway setup
```

Select OpenAI Codex (ChatGPT subscription), complete the interactive login and
choose a model. Then select Matrix and provide the dedicated compatibility
token for `@hermes:frai.se`. The container environment supplies the homeserver,
bot ID and required user allowlist and takes precedence over `.env`; enter the
same values if the wizard asks. Never put tokens on a command line or in Git.
Follow the prompts for headless authentication and restart the container after
setup so the running gateway picks up the settings:

```sh
docker restart hermes
docker exec -u hermes hermes hermes gateway status
docker logs --tail 200 hermes
```

Invite the bot to a private encrypted room and test a new message. Verify the
bot's device in the Matrix client if necessary. The official image contains the
Matrix encryption dependencies. `MATRIX_E2EE_MODE=required` fails closed if
crypto cannot initialize; it does not itself require every room to be encrypted.
Use encrypted rooms for private messages and confirm the client displays its
encryption indicator. The bot's cross-signing recovery key, if configured,
belongs in the private Hermes data store, never in Ansible or Git. See the
[upstream Matrix guide](https://hermes-agent.nousresearch.com/docs/user-guide/messaging/matrix).

The role seeds manual dangerous-command approvals and denies unattended
approvals only when `config.yaml` does not exist. It intentionally preserves
interactive configuration on subsequent runs. The role does not import an
existing Codex login. Subscription entitlements and rate limits apply.

## Security and operations

The upstream image requires a root entrypoint for initialization and UID/GID
remapping; supervised services drop to the dedicated Hermes user. The role does
not mount the Docker socket, SSH keys or other host paths. Agent commands run
inside the same container as Hermes and can access its writable data and
credentials; approval prompts are not a security sandbox. E2EE protects Matrix
transport, not data sent to the model provider.

Back up the data directory securely, including OAuth and Matrix tokens, Matrix
crypto store, and session history. Restore only while the container is stopped.
Losing the crypto store can require a fresh Matrix device and token; see the
upstream Matrix guide. Use a local filesystem suitable for SQLite WAL. Image
updates are external Docker image replacements, not `hermes update`.

Future work: isolated execution sandbox, tested backups, and monitoring.

## Grafana MCP

Set `hermes_grafana_mcp_enabled: true` and provide these two secrets through
inventory Vault variables:

- `hermes_grafana_mcp_service_account_token`: a Grafana service account token
  with the Viewer role and access to the required datasources.
- `hermes_grafana_mcp_client_token`: a separate token for Hermes to authenticate
  to the sidecar (generate with `openssl rand -hex 32`).

The role runs `hermes-grafana-mcp` on the same Docker bridge as Hermes, with
the network alias `grafana-mcp`, and configures the `grafana_sidecar` MCP entry
in Hermes. No host port or Traefik route is created. The sidecar exposes
read-only dashboard, alerting, Prometheus, and Loki tools. The Grafana service
account token is only passed to the sidecar.

The default upstream is `https://grafana.unitix.be`, using its existing
`X-Authelia-Bypass` route and the vaulted `authelia_bypass_header`. To use
another Grafana instance, set `hermes_grafana_mcp_url` to its HTTPS base URL;
the role does not send the Authelia bypass header to other URLs.
The sidecar targets Grafana organization `1` by default; override it with
`hermes_grafana_mcp_org_id` when the service account belongs to another org.

After deployment, run `docker exec -u hermes hermes hermes mcp test grafana_sidecar`
to check tool discovery, then try a read-only Grafana query in a new Hermes
session. Set `hermes_grafana_mcp_enabled: false` to remove the sidecar and disable
the managed entry.

## NetBox MCP

Set `hermes_netbox_mcp_enabled: true` and provide two Vault variables:

- `hermes_netbox_mcp_api_token`: a read-only NetBox API token scoped to the
  objects Hermes should be able to read.
- `hermes_netbox_mcp_client_token`: a separate token for Hermes to authenticate
  to the sidecar (generate with `openssl rand -hex 32`).

The role runs `hermes-netbox-mcp` with the network alias `netbox-mcp` on
Hermes's Docker bridge, without a published port or Traefik route. It adds
`netbox_sidecar` to Hermes automatically. Only the sidecar gets the NetBox API
token and outbound proxy headers.

The default upstream is `https://netbox.unitix.be`. The role uses the NetBox MCP
v1.6 `NETBOX_EXTRA_HEADERS` setting to send the vaulted `authelia_bypass_header`
as `X-Authelia-Bypass` to that upstream. To use a different instance, set
`hermes_netbox_mcp_url` to its HTTPS base URL and, if needed, set
`hermes_netbox_mcp_extra_headers` to a mapping of its required headers.
The Authelia header is omitted by default for other upstreams.

After deployment, run `docker exec -u hermes hermes hermes mcp test netbox_sidecar`
to check tool discovery. Set `hermes_netbox_mcp_enabled: false` to remove the
sidecar and disable the managed entry.
