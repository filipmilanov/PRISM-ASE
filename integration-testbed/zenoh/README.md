# Zenoh Router Configuration

This directory contains the Zenoh router configuration used by the integration testbed. `zenohd-config.json5` configures the router listener on `tcp/7447`, exposes the `zenoh-plugin-remote-api` WebSocket endpoint on `ws/10000`, and carries the inlined access-control block consumed by the shipped `zenoh-bridge-remote-api` binary.

## Files

- `zenohd-config.json5`: router runtime config used by the `zenohd` compose service
- `acl.json5`: authoritative access-control source for the non-gated allowlist
- `session-config.json5`: client config mounted into ROS containers so `rmw_zenoh_cpp` connects to `tcp/zenohd:7447`

`acl.json5` is the operator-facing source of truth for ACL edits. The same rules are duplicated into `zenohd-config.json5` because `zenoh-bridge-remote-api` accepts a single `--config` file at runtime.

## zenohd-config.json5

The router config currently does three things:

1. runs in `router` mode and listens on `tcp/0.0.0.0:7447`
2. disables multicast scouting so discovery stays deterministic inside Docker Compose
3. enables the remote API plugin on `ws://0.0.0.0:10000`

The config also leaves a commented `secure_websocket` block in place as the TLS insertion point if the WebSocket listener ever needs certificates.

## ACL Rules

The access-control schema is defined under `access_control` with:

- `enabled`: whether enforcement is active
- `default_permission`: fallback action for unmatched traffic
- `rules`: named allow/deny entries
- `subjects`: identities policies apply to
- `policies`: rule-to-subject bindings

The testbed currently defines two allow rules:

### `prism-read`

Allows ingress and egress for:

- `put`
- `delete`
- `declare_subscriber`
- `query`
- `reply`

on the read-side topic key expressions:

- `*/cones`
- `*/carstate`
- `*/paths/global_path`

This covers the published telemetry topics that the adapter and `zenoh-cli` consume.

### `prism-write`

Allows ingress and egress for:

- `put`
- `delete`
- `query`
- `declare_queryable`
- `reply`

on:

- `*/prism/**`

This covers the adapter service namespace used for parameter operations, including the currently pinned request and reply key-expression shape under `/prism/...`. Access control still stays disabled by default in this testbed; when editing the write allowlist, update `acl.json5` first and then mirror the same change into `zenohd-config.json5`.

## Validate Changes

From `integration-testbed/`, validate the compose stack still boots and the remote API path still works:

```sh
docker compose build zenohd zenoh-cli
docker compose -f docker-compose.yml up -d --wait
docker compose exec zenoh-cli /usr/local/bin/zenoh-cli subscribe --topic /cones --count 1
```

The unsecured compose file is used here so the validation check does not depend on a
generated SROS2 keystore. If you want to validate the secured path instead, run
`./sros2/generate_keystore.sh` first and then use plain `docker compose ...`.

If you have an upstream local Zenoh install that ships `zenohd`, you can also do an offline config check directly against this file:

```sh
zenohd --config zenoh/zenohd-config.json5 --check
```

This repository's container image ships `zenoh-bridge-remote-api` rather than a standalone `zenohd` binary, so the compose validation check above is the repo-local validation path.

## Upstream Reference

For Zenoh access-control rule syntax and semantics, use the upstream documentation:

<https://zenoh.io/docs/manual/access-control/>
