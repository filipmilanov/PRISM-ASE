# MS1 — Integration Viability (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS1
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md). Findings:
> [MS1 review](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews/MS1-Integration-Viability.md).

## Contract acceptance criterion

> - A parameter-write request for `pure_pursuit.lookahead_distance` travels from a
>   test React form via zenoh-ts through zenohd to the Adapter Node ROS 2 Service
>   and is confirmed on the mock ROS 2 server.
> - At least 20 cone markers stream into the React page from recorded or synthetic
>   data.

**Risk gate:** if Foxglove fails the viability test, the Rerun fallback is
activated here rather than later.

## Objective

Verify the feasibility of the chosen communication topology: a user can change a
vehicle-controller parameter through the React web application and the change is
correctly propagated to the ROS 2 backend, and that vehicle topics (cones) stream
into the browser.

## Scope

**Included:**

- Starting the PRISM stack
- Writing a parameter value through the web UI and confirming it on the ROS 2 side
- Streaming ≥ 20 cone markers into the browser from recorded or synthetic data

**Out of scope:**

- Secured (SROS2) mode
- Production vehicle hardware
- Editing workflows (cones/path) — those are MS2

## System Under Test

| Component | Implementation |
|-----------|----------------|
| React web application | `frontend/` |
| Zenoh router | `ros2-dv-stack/` (zenohd, config under `config/`) |
| Adapter node | `ros2-dv-stack/` adapter (advertises parameter services over Zenoh) |
| Backend / controller | `dv_path_follower` (or the mock stack), parameter `target_speed_mps` |
| Interface contract | `ros2-dv-stack/contracts/protocol.json` |

> Naming note: the live controller parameter is `target_speed_mps` on
> `/dv_path_follower`; the contract criterion was written against the
> `pure_pursuit.lookahead_distance` placeholder. Per the MS1 review this is a
> naming gap, not a protocol gap.

## Acceptance criteria

### Manual

**Prerequisites**

- Docker Engine running
- Bring the stack up: `./run-prism-demo.sh` (or `./run-fsds-only.sh` for the
  synthetic-data variant) and wait for it to report ready

**Steps**

1. Open `http://localhost:8080/?zenoh=ws://127.0.0.1:10000` in a browser.
2. Wait for the connection status badge to show **Connected**.
3. Open the 3D / cone view and confirm **≥ 20 cone markers** are rendered from the
   recorded/synthetic stream.
4. Open the Parameter Tuning page, enter an in-range value (e.g. `5.5`) in the
   `target_speed_mps` field, and click **Apply**.
5. Confirm a success alert appears in the UI.
6. In a terminal, verify the value reached the ROS 2 backend:

   ```bash
   docker compose -f ros2-dv-stack/docker-compose.yml exec -T adapter bash -lc \
     "source /opt/ros/humble/setup.bash && ros2 param get /dv_path_follower target_speed_mps"
   ```

**Pass criterion:** step 5 shows a success alert, step 3 shows ≥ 20 cones, and
step 6 outputs the written value (`Double value is: 5.5`).

**Teardown:** stop the stack (`./run-prism-demo.sh` stop, or `docker compose -f
ros2-dv-stack/docker-compose.yml down -v`).

### Automated

| Evidence | Where |
|----------|-------|
| Browser journey (E2E-1): fill `target_speed_mps`, Apply, assert success, confirm on ROS 2 via `ros2 param get` | [`../e2e/parameter-write.spec.ts`](../e2e/parameter-write.spec.ts) |
| Full-stack write/read/reject round-trip over Zenoh | [`../integration/test_parameter_roundtrip.py`](../integration/test_parameter_roundtrip.py) |
| Validation logic (type/range/cross-param) | [`../frontend/parameter-editor/validateParam.test.ts`](../frontend/parameter-editor/validateParam.test.ts) |
| Contract resolves against the real shipped `protocol.json` | [`../frontend/shared/protocolContract.test.ts`](../frontend/shared/protocolContract.test.ts) |

The e2e and integration tests are runnable-shaped skeletons (`describe.skip` /
`pytest.mark.skip`) pending the stack-launcher wiring noted in the
[Test Plan](../../26ss-ase-pr-qse-07.wiki/Test-Plan.md); the frontend logic tests
run today.

**Pass criterion (automated):** E2E-1 `writes an in-range value and it reaches the
ROS 2 backend` passes once the stack launcher is wired.

## Status

**Met** (MS1 review): the full round-trip and cone streaming were confirmed; minor
naming/logging gaps carried forward. See
[MS1 findings](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews/MS1-Integration-Viability.md).
