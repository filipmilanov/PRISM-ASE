# Initial Compatibility Spike — Decision Record

**Date:** 2026-04-19
**Status:** FAILED (reachability) → architecture revised

Superseded note: this record captures the initial compatibility spike outcome on 2026-04-19. Later integration-testbed work established browser topic streaming and Deno-side service round-trips through the custom `zenohd` path, so this document should be read as historical context rather than the current feasibility verdict.
**Scope:** Verify that `@eclipse-zenoh/zenoh-ts` can round-trip a ROS 2
service call through a `zenohd` router equipped with
`zenoh-plugin-remote-api`, preserving the three-container C4 topology.

---

## Blockers

### Blocker 1 — No published `eclipse/zenoh` image ships `zenoh-plugin-remote-api`

Plugins present in published `eclipse/zenoh` tags (verified via
`docker run --rm --entrypoint sh eclipse/zenoh:<tag> -c 'ls /libzenoh_plugin_*.so'`):

| Tag                      | Plugins                                                         | `remote-api` |
| ------------------------ | --------------------------------------------------------------- | ------------ |
| `1.9.0`                  | `libzenoh_plugin_rest.so`, `libzenoh_plugin_storage_manager.so` | absent       |
| `1.9.0-7-gab15a4f0c`     | same                                                            | absent       |
| `nightly`                | same                                                            | absent       |
| `latest`                 | same                                                            | absent       |

- No `eclipse/zenoh-bridge-remote-api` repository exists on Docker Hub.
- No standalone `eclipse-zenoh/zenoh-plugin-remote-api` GitHub repository
  exists (`/repos/eclipse-zenoh/zenoh-plugin-remote-api` → 404). The plugin
  source lives inside the `eclipse-zenoh/zenoh-ts` repository.
- `zenohd --help` on `1.9.0` supports `--plugin <NAME>` + `--plugin-search-dir`,
  so a plugin `.so` can be loaded at runtime if supplied externally.

### Blocker 2 — `@eclipse-zenoh/zenoh-ts` does not support Node.js

`zenoh-ts` README (`main`, 2026-04-19):

> This library is currently compatible with browsers, but not with Node.js due
> to WebSocket library limitations.

Non-browser examples in the README run under **Deno**.

---

## Revised Architecture

Three-container C4 topology preserved. Two changes:

1. **Custom `zenohd` image.** `docker/zenohd/` builds a multi-stage image that
   statically compiles `zenoh-plugin-remote-api` from pinned sources against
   zenoh 1.9.0. Replaces the pulled `eclipse/zenoh:<tag>` service.
2. **Deno test harness.** The `zenoh-cli` container switches from
   `node:20-slim` to `denoland/deno:debian`. The TypeScript source remains
   portable to the React SPA that C4 names as the production `zenoh-ts`
   consumer.

Topology B (`zenohd + zenoh-plugin-remote-api` as the only companion-device
process, WebSocket on `10000`) is unchanged. Auth remains visible at the
application boundary.

---

## Deferred Follow-Up Work

The following remain unpinned and will be recorded in
`docs/zenoh-protocol-pins.md` once the custom image boots:

- pinned zenoh release + `zenoh-plugin-remote-api` commit SHA
- pinned `@eclipse-zenoh/zenoh-ts` version (default entering: `1.5.1`)
- `buildServiceKeyExpr(...)` encoding
- topic key-expression normalization
- request/reply payload framing

---

## Impact on Existing Scaffolding

Existing artifacts (base image, `mock-stack`, `adapter-node`, compose skeleton,
`.env.example`) remain valid. The `zenohd` service definition and the
`zenoh-cli` base image had to be updated to match the revised architecture
before the later protocol-pinning and integration work continued.
