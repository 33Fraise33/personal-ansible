# Arcane

Deploys [Arcane](https://getarcane.app) `v3` on the services network behind
Traefik at **https://arcane.frai.se**, replacing Portainer. Hosts with
`arcane.type: manager` run the manager; every other Docker host runs an agent.

Agents use the host network, publish no ports and connect out to the manager
over WebSocket on port 443, so no inbound firewall rules are needed.
Expect a few `agent is not connected` warnings on the manager while a new agent
first enrolls.

## Secrets

Supply these through Vault before deploying:

| Variable | Value |
| --- | --- |
| `arcane_encryption_key` | At least 32 characters, for example `openssl rand -base64 32`. Do not change it after the first start. |
| `authelia_oidc_clients.arcane.client_id` | OIDC client ID |
| `authelia_oidc_clients.arcane.client_secret` | OIDC client secret |
| `arcane_agents_enrollment_token` | Unlimited token from **Agents → Enrollment Tokens** |

Members of the `arcane_admins` group in Authelia get the admin role. Run the
Authelia playbook to register the client.

## First login

Arcane creates a local `arcane` admin and writes its generated password to
`<docker config dir>/arcane/initial-admin-password`. It must be changed at first
sign-in. Keep this account as the fallback when Authelia is unavailable, at
`https://arcane.frai.se/login/backup`.

## Updates

Arcane checks for new images at 04:00 and installs them at 04:33
(UTC) with no delay, then prunes the old image. Auto-heal is on and restarts
unhealthy containers. These settings come
from `vars/main.yml` and are read-only in the UI. Set the
`com.getarcaneapp.arcane.updater=false` label on a container to exclude it.

## Registries

Add private registries once on the manager under **Images → Registries**;
Arcane does not read the host's Docker login and syncs them to the agents.

## Notifications

Configured by hand under **System → Notifications → Generic**:

| Field | Value |
| --- | --- |
| Webhook URL | The n8n webhook URL |
| Method | `POST` |
| Custom Headers | `Authorization:Bearer <token>` |

Payload template:

```json
{
  "host": "{{.environment}}",
  "event": "{{.event}}",
  "title": "{{.title}}",
  "message": "{{.message}}",
  "timestamp": "{{.timestamp}}"
}
```

Events: Image Update Detected, Container Updated, Container Crashed, Container
Out of Memory, Container Unhealthy and Auto-Heal Restart.

## Rollback

The `config_portainer` volume is kept when the role removes the `portainer`
server or agent container.

## Testing

Run `molecule test --scenario-name arcane`. It uses the local Docker daemon and
is not part of CI. With OrbStack, set
`DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock`.
