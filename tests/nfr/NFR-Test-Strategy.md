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
