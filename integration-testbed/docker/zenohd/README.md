# Zenohd Image

Custom `zenohd` image built from pinned `eclipse-zenoh/zenoh-ts` workspace sources. Produces a single binary `zenoh-bridge-remote-api` that is `zenohd` statically linked with `zenoh-plugin-remote-api`.

## Pinned sources

| Item                      | Value |
| ------------------------- | ----- |
| Upstream repo             | `https://github.com/eclipse-zenoh/zenoh-ts` |
| Commit SHA                | `178df70de81ae808ba27e519440139d008ab28c7` |
| Workspace version         | `1.9.0` |
| Rust toolchain            | `1.93.0` |
| Cargo.lock                | committed upstream; `cargo build --locked` enforces the lockfile |

Bump by editing the `ZENOH_TS_COMMIT` build arg in `Dockerfile` and updating the table above.

## Build

```sh
docker compose build zenohd
```

The build clones the pinned commit and runs `cargo build --release --locked -p zenoh-bridge-remote-api`. Expect a cold build to take several minutes.

## Runtime

Default entrypoint: `zenoh-bridge-remote-api --config /etc/zenoh/zenohd-config.json5`.
Router mode is set inside `zenoh/zenohd-config.json5` via `mode: "router"`.
Config mounted by compose from `../../zenoh/zenohd-config.json5`.
