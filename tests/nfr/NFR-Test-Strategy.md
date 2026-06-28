# Non-Functional Requirement (NFR) Test Strategy

How we verify PRISM's non-functional requirements (wiki → Project Contract → §9).
Unlike functional tests, most NFRs are about *quality attributes* — latency,
frame rate, usability, portability — so the method is a mix of **automated
measurement**, **instrumented manual measurement**, and **structured manual
assessment with a documented protocol**. Each NFR below states the target, the
method, the tooling, and where the evidence lives.

Legend for **Method**: 🤖 automated · 📐 instrumented manual (measured, recorded)
· 📋 manual protocol (checklist/observation).

| NFR | Requirement | Target | Method | How we measure it |
|-----|-------------|--------|--------|-------------------|
| NFR-1 | Parameter write round-trip latency | < 3 s on local WiFi | 🤖 | E2E/perf test timestamps the UI "Apply" action and the success confirmation; record p50/p95 over N runs. Backend-confirmed timestamp via adapter. |
| NFR-2 | Cone-map / 3D canvas rendering | ≥ 30 fps with up to 200 cones on a mid-range 10" tablet | 📐 | Drive a fixed 200-cone scene; sample `requestAnimationFrame` deltas (or Chrome DevTools FPS / Performance trace) on the target tablet; report min/avg fps. |
| NFR-3 | Full RunConfiguration export | < 5 s | 🤖 | Unit/integration timer around the export routine with a representative large snapshot; assert wall-clock < 5 s. |
| NFR-4 | Touch-friendly UI | All Must-Have features operable entirely via touch on a 10" tablet | 📋 | Touch walkthrough protocol per feature on the real tablet; every action reachable without mouse/keyboard. Pass/fail per feature. |
| NFR-5 | Usability (onboarding) | New TUWR member completes load → inspect → modify within first week | 📋 | Moderated usability session (see wiki Usability-Test-Protocol); task completion + time-on-task, no facilitator help. |
| NFR-6 | Security | No auth in Test Mode; adapter validates **all** writes against constraints | 🤖 | Integration test sends out-of-range / wrong-type writes through the full stack; assert rejection and unchanged backend (overlaps validateParam unit tests + adapter unit tests). |
| NFR-7 | Scalability | Single EDGE17 car; no multi-car | 📋 | Design review / explicit non-goal; assert architecture has no multi-car coupling. No load test required. |
| NFR-8 | Maintainability | Clean adapter / Zenoh / UI separation; only adapter touches ROS 2 | 📋 + 🤖 | Architecture review + a guard: grep/lint assertion that the frontend has no ROS 2 runtime dependency (only `zenoh-ts`). |
| NFR-9 | Portability | Runs in modern tablet browser (Safari, Chrome); `zenohd`/adapter on Ubuntu | 📋 | Cross-browser/-device smoke matrix: load app + run a core journey on Chrome and Safari on the target tablet, and on the Ubuntu field-laptop setup. |
| NFR-10 | Reliability | Fail safe; invalid config cannot deploy; no catastrophic failure | 🤖 + 📋 | Validation tests (NFR-6) + fault-injection: kill backend / drop the Zenoh WebSocket and assert the UI recovers and never deploys a partial/invalid config. |

## Measurement principles

- **One number, recorded.** For 🤖/📐 NFRs, capture an actual measured value
  (with p50/p95 where it varies), not a thumbs-up. Store the run conditions
  (device, network, build SHA) next to the number.
- **Targets are gates.** A measured value worse than the target is a defect, not
  a note — file it.
- **Reuse lower tiers.** NFR-6/NFR-10 lean directly on the
  [validateParam unit tests](../frontend/parameter-editor/validateParam.test.ts)
  and the adapter's own tests; the NFR layer only adds the *end-to-end* and
  *fault-injection* evidence.

## What is automatable now vs. later

| Bucket | NFRs | Status |
|--------|------|--------|
| Automatable today (no extra hardware) | NFR-3, NFR-6, NFR-10 (validation half) | Can land as integration/perf tests alongside the stack rewrite |
| Needs the target tablet / instrumentation | NFR-2, NFR-4, NFR-9 | Instrumented-manual; capture numbers each milestone |
| Inherently human judgement | NFR-5, NFR-7, NFR-8 (review half) | Manual protocol / review, documented in the wiki |

## Fault-injection sketch (NFR-10)

The resilience cases from the wiki Test-Plan map to concrete, scriptable
injections once the stack is up:

- **Zenoh WebSocket drop**: kill the router mid-session → assert the connection
  badge flips to a disconnected state and auto-recovers on restart; no stale
  values presented as live.
- **Backend unavailable**: stop the controller node → assert the adapter
  invalidates its descriptor cache and the UI surfaces "disconnected", and that
  no write is accepted in that window.
- **Partial partition**: block adapter↔router only → assert graceful degradation
  (read-only / clear error), never a silent partial deploy.

These belong in [`tests/integration/`](../integration/) (host-driven, Docker
Compose) with the same contract-driven fixtures.

***

# Future roadmap — how we make each NFR a repeatable, gated measurement

The table above says *what* we verify; this section sketches *how to build the
harnesses* so each NFR becomes a number a CI job (or a milestone checklist) can
gate on. Ordered roughly by effort-to-value.

## NFR-1 — Parameter write latency (🤖, build next)

A dedicated perf spec, separate from the pass/fail e2e journey because it reports
a *distribution*, not a boolean.

```
tests/perf/param_latency.spec.ts   (Playwright + performance.now)
  for run in 1..50:
     t0 = performance.now()      # just before clicking Apply
     click Apply
     await success confirmation   # adapter-confirmed, not optimistic UI
     t1 = performance.now()
     record(t1 - t0)
  assert p95(samples) < 3000 ms   # NFR-1 gate
  write samples + {device, ssid, build SHA} to tests/perf/results/<date>.json
```

Future refinement: also capture the *backend-confirmed* timestamp (adapter logs
the `SetParameters` apply time) to split UI latency from transport latency, so a
regression points at the right layer.

## NFR-2 — Rendering frame rate (📐 → 🤖-assisted)

Today this is a manual DevTools FPS reading. To make it repeatable:

1. **Deterministic scene fixture** — a saved 200-cone track loaded via a URL/query
   param or sessionStorage seed, so every run measures the *same* scene.
2. **In-app FPS probe** — a dev-only overlay that averages `requestAnimationFrame`
   deltas over a fixed pan/orbit script and prints min/avg/p5 fps; the tester
   reads one number instead of eyeballing the graph.
3. **Later:** drive the pan/orbit script from Playwright and scrape the probe's
   number. It still must run on the *target tablet* (GPU-bound), so this stays
   instrumented-manual on real hardware even when scripted — CI desktop numbers
   are advisory only.

## NFR-3 — Export latency (🤖, cheapest win)

Pure-ish and host-runnable: wrap the export routine in a Vitest timer with a
representative large `RunConfiguration` and assert wall-clock `< 5 s`. This can
land **now** (no stack) as `tests/frontend/.../export.perf.test.ts`, mirroring how
`trackFingerprint` is already unit-tested. Pair it with a synthetic
"largest realistic snapshot" generator so the input can't silently shrink.

## NFR-6 / NFR-10 — Validation & fault tolerance (🤖)

Already half-covered by [`validateParam`](../frontend/parameter-editor/validateParam.test.ts)
at the unit tier. The end-to-end half needs the fault-injection fixtures sketched
above. Build a small `FaultInjector` helper around Docker Compose
(`pause`/`kill`/`unpause` a service, `tc`/iptables for the partial-partition case)
so each resilience case is three lines in a test, not a bespoke script.

## NFR-8 — Maintainability guard (🤖, **implemented**)

The "only the adapter touches ROS 2" boundary is now an executable assertion, not
a review opinion — see
[`architecture/no-ros2-dep.test.ts`](../frontend/architecture/no-ros2-dep.test.ts):

```
tests/frontend/architecture/no-ros2-dep.test.ts
  read frontend/package.json
  assert no dependency name is a ROS 2 runtime/client/transport package
    (rclnodejs, rclpy, roslib, rosbridge, ros2-*, @robostack/*, @ros/*)
  assert @eclipse-zenoh/zenoh-ts is the one and only car transport
  assert @foxglove/rosmsg* are recognised as serialization-only (allowed)
```

It deliberately distinguishes a ROS 2 *runtime/transport* dependency (forbidden)
from the `@foxglove/rosmsg*` CDR *serialization* libraries (allowed — they decode
bytes that already arrived over Zenoh). This is the same *flavour* as the runnable
contract test
([`protocolContract.test.ts`](../frontend/shared/protocolContract.test.ts)): a
cheap structural invariant that fails in CI the moment the boundary erodes.

## NFR-9 — Portability (📋 → matrix)

Promote the cross-browser smoke from prose to a recorded matrix: a single table
(Chrome/Safari × tablet/field-laptop) re-run each milestone with the build SHA and
a pass/fail per core journey, stored next to the milestone review notes. If/when a
hosted device farm is available, the *same* Playwright journeys run cross-browser
without rewriting them.

## Where results live (proposed)

`tests/perf/results/<iso-date>-<build-sha>.json` for 🤖/📐 numbers, and a short
table appended to the milestone review page for 📋 outcomes. Keeping the run
context (device, network, SHA) beside every number is what turns a one-off reading
into a trend we can defend at review.

## Suggested CI gating ladder

| Stage | Runs | Gates |
|-------|------|-------|
| Pre-merge (fast) | Vitest unit + contract + NFR-3/NFR-8 host checks | hard fail |
| Nightly (stack) | Integration + e2e + NFR-1/NFR-6/NFR-10 | hard fail on regression |
| Per-milestone (manual) | NFR-2/NFR-4/NFR-5/NFR-9 on real devices | review sign-off |
