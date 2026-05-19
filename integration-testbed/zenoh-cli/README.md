# zenoh-cli

TypeScript/Deno harness CLI that drives the PRISM adapter through the
`zenohd` + `zenoh-plugin-remote-api` WebSocket bridge. The TS source is
browser-portable; Deno is the testbed automation runtime, and the same modules
are reusable from a React SPA consumer of `@eclipse-zenoh/zenoh-ts`.

## Subcommands

| Command | Arguments | Behavior |
|---|---|---|
| `subscribe --topic <t> [--count N]` | `<t>` is a ROS topic name (leading slash optional) | Subscribes to `<ROS_DOMAIN_ID>/<topic>/**`, decodes each sample via the matching CDR schema, emits one decoded message per line as JSON. Exits after `N` messages or on SIGINT (after at least one message). |
| `set-param <name> <value>` | parameter name, raw string value | Calls `DescribeParameters` to read the target type, coerces `<value>` accordingly (`bool`/`integer`/`double`/`string`), then calls `SetParameters`. Emits one JSON line. |
| `get-param <name>` | parameter name | Calls `GetParameters`, emits one JSON line with the current value and its type tag. |

Known topic-to-type mapping: `/cones` → `prism_msgs/ConeArray`,
`/carstate` → `prism_msgs/CarState`, `/paths/global_path` → `nav_msgs/Path`.

## JSON output contract

Stdout is machine-readable. `subscribe` writes raw decoded ROS messages
(no envelope wrapper). `set-param` and `get-param` each write exactly one
JSON object:

```
{"ok": true,  "op": "set-param", "name": "lookahead", "value": 1.8}
{"ok": true,  "op": "get-param", "name": "lookahead", "value": 1.8, "type": "double"}
{"ok": false, "op": "set-param", "name": "velocity_desired",
 "reason_code": "out_of_range",
 "reason": "out_of_range: velocity_desired must be in [0.0, 30.0]"}
```

`reason_code` is one of `unauthorized`, `unknown_parameter`, `type_mismatch`,
`out_of_range`, `read_only`, `backend_unavailable`, or `rejected`.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Success |
| `1` | Adapter rejected the request |
| `2` | CLI usage or env-var error |
| `3` | Zenoh / remote-api transport error |

## Environment

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ZENOH_ROUTER_URL` | yes | — | WebSocket URL of `zenoh-plugin-remote-api`, e.g. `ws://zenohd:10000` |
| `PRISM_API_KEY` | when adapter enforces auth | empty | Bearer token forwarded as the adapter's `auth_token` field |
| `ROS_DOMAIN_ID` | no | `42` | Domain prefix used when constructing key-expressions |
| `PRISM_PROTOCOL_CONTRACT_PATH` | no | `/opt/prism/contracts/protocol.json` | Override for the cross-language protocol contract |

## Build and develop

```bash
deno task collect-schemas   # regenerates src/generated/schemas.ts from .msg/.srv
deno task check             # type-checks src/cli.ts
deno task test              # runs all deno tests
deno task build             # collect-schemas + check + test + deno compile binary
deno run -A src/cli.ts subscribe --topic /cones --count 3
```

The Docker image (`docker/zenoh-cli/Dockerfile`) runs `collect-schemas`,
`check`, `test`, and `deno compile` in the builder stage, so unit-test and
type-check failures gate the image build.

## Container usage

Inside the compose stack:

```bash
docker compose exec zenoh-cli /usr/local/bin/zenoh-cli subscribe --topic /cones --count 1
docker compose exec zenoh-cli /usr/local/bin/zenoh-cli set-param lookahead 1.8
docker compose exec zenoh-cli /usr/local/bin/zenoh-cli get-param lookahead
```

## Vendored ROS message definitions

`vendor/` contains the minimal `.msg` files the schema collector needs that
are not published in `@foxglove/rosmsg-msgs-common`: `rcl_interfaces/*`, plus
the `std_msgs`/`geometry_msgs`/`nav_msgs` subset actually referenced by
`prism_msgs` and the published topics. They mirror the upstream ROS Kilted
definitions verbatim.

## Troubleshooting

- If a command exits with `2`, check `ZENOH_ROUTER_URL`, `ROS_DOMAIN_ID`, and
  `PRISM_PROTOCOL_CONTRACT_PATH`.
- If a command exits with `3`, verify that `zenohd` is running and that the
  WebSocket URL points at the `zenoh-plugin-remote-api` endpoint.
- If a parameter update is rejected, inspect the `reason_code` field in the
  JSON output.
