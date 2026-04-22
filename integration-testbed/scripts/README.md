# Scripts

Utility scripts that are run from the containerized integration-testbed environment.

## Protocol Contract Generator

`generate_protocol_contract.py` generates Zenoh contract data from the ROS interfaces installed in the `adapter-node` image.

It is intended to run inside Docker so the generated type hashes and DDS-form type names used in `rmw_zenoh` key expressions come from the same ROS environment the testbed uses at runtime.

Run from `integration-testbed/`.

Build the `adapter-node` image first so the generator runs against the current
ROS interface installation:

```sh
docker compose build adapter-node
```

Full contract generation:

```sh
docker run --rm \
  -v "$PWD:/workspace" \
  integration-testbed-adapter-node \
  python3 /workspace/scripts/generate_protocol_contract.py
```

Probe-only generation:

```sh
docker run --rm \
  -v "$PWD:/workspace" \
  integration-testbed-adapter-node \
  python3 /workspace/scripts/generate_protocol_contract.py \
    --profile probe
```

The generator:

- keeps the static contract fields owned by the repo
- derives the DDS-form ROS type names embedded in `rmw_zenoh` key expressions from ROS interface identifiers
- derives type hashes from the installed generated ROS interface metadata
- writes the selected JSON artifact to the requested output path

Profiles:

- `full`: writes the full `contracts/protocol.json` shape to `contracts/protocol.json` and requires all runtime interfaces
- `probe`: writes only the probe-time Zenoh metadata for `std_msgs/msg/String` and `std_srvs/srv/Trigger` to `docs/zenoh-protocol-probe.json`

If a referenced interface is not installed in the image yet, the generator fails clearly and names the missing interface.

## Zenoh Protocol Probe

Probe helpers used to capture the pinned Zenoh request/reply observations recorded in [docs/zenoh-protocol-pins.md](../docs/zenoh-protocol-pins.md).

The probe flow reuses the existing `integration-testbed-adapter-node` image for ROS-side steps and the upstream `denoland/deno:debian` image for Deno-side steps, so no dedicated probe Dockerfile is needed.

See [zenoh-protocol-probe/README.md](./zenoh-protocol-probe/README.md).

## SROS2 Compatibility Gate

`sros2_compatibility_gate.sh` exercises the secured-path compatibility check:

- regenerates the keystore from the committed policy
- starts the secured compose stack
- verifies the adapter logs first samples on `/cones`, `/carstate`, and `/paths/global_path`
- performs a secured parameter round trip through `/prism/adapter/set_parameters`
- verifies a non-provisioned rogue enclave cannot publish to `/cones`

Run from `integration-testbed/`:

```sh
./scripts/sros2_compatibility_gate.sh
```
