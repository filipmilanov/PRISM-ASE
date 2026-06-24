# Integration Tests

Integration tests verify that PRISM's three components — the **React web app**, the
**Zenoh router** (`zenohd`), and the **Configuration Adapter Node** — work together
as a full stack, plus the mock/real ROS 2 backend behind the adapter.

These are **host-driven and black-box**: the host has no ROS 2 installed. It
orchestrates the stack with Docker Compose and inspects behaviour from the
outside — over Zenoh and (for assertions) via `ros2` CLI executed *inside* a
container. This mirrors the field topology, where only the car runs ROS 2.

## Scope (what an integration test owns)

| Path under test | Example assertion |
|-----------------|-------------------|
| Parameter **write** path: browser-side `zenoh-ts` client → Zenoh → adapter → ROS 2 | `ros2 param get` on the controller returns the written value |
| Parameter **read** path: ROS 2 → adapter → Zenoh → client | `GetParameters` RPC returns the backend's current value |
| **Out-of-range rejection** propagated through the full stack | `SetParameters` result is `successful=false`, backend value unchanged |
| **Topic delivery** over Zenoh (cones, odometry, global path, `/clock`) | A subscriber receives ≥1 well-formed CDR sample within a timeout |
| **Secured mode** (SROS2) variant of all of the above | Same assertions hold with security enabled |

What integration tests do **not** own: in-browser rendering and user interactions
(that is [e2e](../e2e/)), and isolated module logic (that is the adapter's own
`pytest`/`colcon` unit tests and the [frontend unit tests](../frontend/)).

## Stack under test

The real stack lives in [`ros2-dv-stack/`](../../ros2-dv-stack/) with its
`docker-compose.yml`, the Zenoh config under `config/`, and the interface
contract in `contracts/protocol.json` (the single source of truth for Zenoh key
expressions, topic types, and service names — tests should read it rather than
hard-coding key expressions).

## Tooling

| Tool | Role |
|------|------|
| `pytest` | Test runner (host) |
| `Docker Compose` | Brings the stack up/down (`ros2-dv-stack/docker-compose.yml`) |
| `zenoh-ts` / `zenoh-python` | Publish/subscribe and call services from the test |
| `ros2 param get` / `ros2 service call` (in-container) | Ground-truth assertions on the ROS 2 side |

## Design notes / open decisions

- **Fixtures**: a session-scoped fixture starts Compose, waits for a readiness
  signal (adapter advertises its services on Zenoh), and tears down on exit.
  Prefer polling a readiness condition over fixed `sleep`s.
- **Contract-driven**: load `protocol.json` and derive key expressions from it so
  a contract change doesn't silently break tests.
- **Determinism**: each test resets backend parameters to a known baseline in
  setup so order can't leak state.
- **Stack rewrite pending** (see wiki Test-Plan): the integration testbed is
  being rewritten, so the file in this folder is a **runnable-shaped skeleton**,
  not yet wired to the final compose topology. It documents the intended shape.

## Running (target state)

```bash
pip install -r requirements.txt          # pytest, zenoh, etc.
python -m pytest tests/integration -v
```
