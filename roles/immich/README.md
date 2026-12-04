# Immich

Deploys Immich, its PostgreSQL database, and the machine-learning service on
the shared `services` Docker network. Valkey is supplied separately by the
`valkey` role.

## ImmichFrame

`playbooks/immich.yml` has a separate ImmichFrame play using this role's
`immichframe` task entrypoint. Select it with `--tags immichframe` to leave the
Immich, PostgreSQL, machine-learning, and Valkey containers untouched.

ImmichFrame is served at **https://immichframe.frai.se** through Traefik, with
no published host port and no Authelia middleware. It connects to
`http://immich:2283` on `immich_network`. The shared network and Immich must
already exist when running only this play. DNS for the hostname must point
to the existing Traefik entrypoint.

Supply `immichframe_api_key` through encrypted inventory or secret injection.
Create a dedicated Immich API key with these upstream-documented permissions:
`album.read`, `album.statistics`, `asset.view`, `asset.read`, `asset.statistics`,
`face.read`, `memory.read`, `person.read`, `person.statistics`, and `tag.read`.
Do not use an administrative API key.

**The Immich API key does not authenticate slideshow visitors.** Anyone who can
reach this hostname can view the configured photos. Upstream recommends against
public exposure without viewer authentication; restrict reachability externally
if the slideshow must remain private.

`templates/immichframe-settings.yml.j2` is the authoritative configuration.
It produces `{{ docker.dir.config }}/immichframe/Settings.yml`, owned by the
dedicated `immichframe` service user with mode `0600`. The container runs with
that user's numeric UID:GID and mounts the configuration directory read-only.
`IMMICHFRAME_CONFIG_SOURCE: file` disables database-backed settings and the admin
UI. File changes trigger a container restart because settings are read only at
startup. Image downloading is disabled, so no persistent image cache is needed.

The official `latest` image is used without WUD tag overrides. Current upstream
requires Immich **3.3.0 or newer**. `immichframe_server_url` and
`immichframe_container_name` are deliberate overrides used by the isolated
Molecule scenario; production uses the defaults above.

Local-only validation: `molecule test --scenario-name immichframe`. The scenario
uses a mock Immich version API and separate container/network names, checks
idempotency, startup logs, non-root execution, settings permissions, read-only
mounts, disabled admin editing, and the client configuration endpoint. It does
not validate photo retrieval against a real Immich library.

## Intel Arc acceleration

Set `immich_hardware_acceleration: true` for a host with an Intel GPU. The
role requires `/dev/dri/renderD128`, installs `firmware-intel-graphics`, and
passes `/dev/dri` with the host `video` and `render` group IDs to Immich.

For the Intel Arc A310 on `bejbegiavm01`, the Proxmox host must provide enough
PCI address space for the GPU. `pci=realloc=on` is required in the Proxmox
kernel command line. The guest must bind the A310 to `i915` and expose
`/dev/dri/renderD128` before this role runs.

The machine-learning container uses the `-openvino` image variant. The server
container receives the GPU for Quick Sync transcoding. In the Immich Admin UI,
set Hardware Acceleration to **Quick Sync** and enable hardware decoding if
desired; this setting remains owned by the UI.

Verify the host before deployment:

```bash
lspci -nnk -s 01:00.0
ls -la /dev/dri
vainfo --display drm --device /dev/dri/renderD128
intel_gpu_top -L
```

After deployment, verify OpenVINO and QSV while running an ML job and a video
transcode:

```bash
docker exec immich_machine_learning ls -la /dev/dri
docker logs --since 10m immich_machine_learning
docker logs --since 10m immich
sudo intel_gpu_top
```

## Ownership migration

The role creates a dedicated `immich` system user and runs the Immich server
and machine-learning service with its numeric UID:GID. On the first hardened
deployment it stops these containers and recursively transfers ownership of the
model cache and `immich_library_path` to that user. A marker named
`ownership-migrated-UID-GID` in `{{ docker.dir.config }}/immich` prevents
repeated recursive changes while automatically rerunning the migration if the
service UID or GID changes.

Remove the active marker before applying the role after restoring the model
cache or photo library, so their ownership is reconciled again.

The Immich PostgreSQL image must start as root to initialize its data directory.
Its supported entrypoint drops to its internal `postgres` user before starting
the database; the role does not override that mechanism.

Back up the database and photo library before the initial deployment. The
shared Valkey container is not modified by this role.
