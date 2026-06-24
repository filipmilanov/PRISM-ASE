# 3D Visualization — UI Test Document

> **Scope:** Full manual UI coverage for the Embedded 3D Visualization panel
> (FR-07): connection/waiting states, scene rendering, camera modes, live
> telemetry HUD, lap & knocked-cone counters, Viewer/Editor modes, raceline
> optimizer, segment tuning, and state persistence. WebGL rendering is inherently
> visual and cannot be reliably asserted by automated tests, so this manual
> protocol — with screenshot evidence — is the primary verification for the
> *rendered scene*. The underlying math (coordinate transforms, segment geometry,
> overrides) is automated under [`tests/frontend/three-d-visualization`](../frontend/three-d-visualization/).
>
> **Format mirrors** [`test/track-editor-test-doc.md`](../../test/track-editor-test-doc.md).
> Attach a screenshot for every visual row, and open DevTools (F12) — an uncaught
> console error or WebGL "context lost" fails a row even if it looks correct.

**Environment:** frontend `npm run dev` (or deployed build) · FSDS + Zenoh via
`./run-fsds-only.sh` · Chromium, hardware acceleration ON · target tablet for
NFR-2/NFR-4 rows.

***

## 1. Connection & Initial Render

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.1 | Zenoh router stopped | Open the 3D Visualization page | Spinner + "Waiting for Zenoh connection..."; no WebGL error in console | |
| 1.2 | Router stopped, then started | Start the Zenoh router | View transitions to the 3D scene within ~2 s of connecting | |
| 1.3 | Connected, sim running | Observe the scene | Track centerline, cones, and EDGE17 car model render on the infinite grid | |
| 1.4 | Connected, sim running | Observe the car placement | Car sits on the track at the odometry pose, **not** at the world origin | |
| 1.5 | Connected, no track yet | Open the page before any track is published | Scene shows grid only; no crash; track appears once published | |

## 2. Cone Rendering (Formula Student semantics)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 2.1 | Track with cones loaded | Observe cone colours | Left/right boundaries coloured per FS rules (blue / yellow); orange start cones distinct | |
| 2.2 | Track with big-orange start cones | Observe start/finish area | Big-orange cones use the larger model; small/mini orange use the mini model | |
| 2.3 | Sim knocks a cone over | Drive into a cone | Knocked cone renders tilted (not snapped upright) | |
| 2.4 | Unknown/unclassified cone in data | Observe | Renders with the unknown/fallback styling; no crash | |

## 3. Camera Modes

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.1 | Scene rendered | Open the **Camera View** menu | Options shown: Free Camera, Chase Camera, Bird's Eye Camera | |
| 3.2 | Menu open | Select **Chase Camera** | Camera follows the car from behind; transition is smooth, not a hard snap | |
| 3.3 | Chase active, car driving | Observe during motion | Camera tracks the car continuously without jitter or lag spikes | |
| 3.4 | Menu open | Select **Bird's Eye Camera** | Top-down overview framing the whole track | |
| 3.5 | Free Camera | Drag to orbit, scroll to zoom | Orbit and zoom respond smoothly | |
| 3.6 | Free Camera, moved | Click **Re-center Camera** | Framing restores to the default view | |

## 4. Live Telemetry HUD ("Controls")

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.1 | Connected, odometry streaming | Observe the HUD | Speed, yaw, steering/throttle/brake values display and update smoothly (~15 Hz) | |
| 4.2 | Car accelerating/braking | Watch throttle & brake | Throttle/brake bars track the control command in real time | |
| 4.3 | Odometry stream stopped | Stop the odom publisher | HUD shows "Waiting for odometry data…" instead of frozen stale values | |
| 4.4 | Steering input applied | Steer left/right | Wheel-steering visualization and steering value move in the correct direction | |

## 5. Lap Timer & Knocked-Cone (DOO) Counter

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 5.1 | Sim running, `/clock` published | Observe the lap timer | Timer advances with sim time; pauses when the sim is paused | |
| 5.2 | Car completes a lap | Cross the start/finish | Lap counter increments by one | |
| 5.3 | Car knocks a cone | Hit a cone | DOO (knocked-cone) counter increments | |
| 5.4 | Transient invalid lap value arrives | (Observe during reset/edge) | Last valid lap value is kept; no flicker to a bogus value | |

## 6. Viewer ↔ Editor Modes

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.1 | Viewer mode | Click **Switch to Editor** | Editor controls appear: Segments panel, Split/Merge & Select/Edit modes | |
| 6.2 | Editor, no segment selected | Observe the tuning panel | Hint "Select a segment to tune its parameters" is shown | |
| 6.3 | Editor mode | Select a segment | Parameter Tuning panel populates with that segment's overridable params | |
| 6.4 | Editor, Split/Merge mode | Add a split boundary on the track | A new segment boundary is created (respecting the minimum segment length) | |
| 6.5 | Editor mode | Click **Switch to Viewer** | Returns to Viewer; Parameters panel shown | |

## 7. Segment Parameter Overrides (FR-05)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 7.1 | Segment selected | Enable an override (e.g. `target_speed_mps`) and set a value | Value accepted; marked enabled | |
| 7.2 | Override out of range | Enter a value below the min | Inline validation flags it; save is blocked | |
| 7.3 | Override enabled, Zenoh connected | Save segment definitions | Success; value persists (re-open shows it) | |
| 7.4 | Zenoh disconnected | Attempt to save | Graceful message ("Cannot save … while Zenoh is disconnected"); no crash | |
| 7.5 | Track changes underneath defined segments | Load a different track | "Track changed" dialog explains the segment/override reset; stale segments cleared | |

## 8. Raceline Optimizer (FR-04)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 8.1 | Track loaded | **Optimize raceline → Minimum curvature** | Raceline updates; toast "Optimized raceline applied." | |
| 8.2 | Track loaded | **Optimize raceline → Time optimal** | Raceline re-optimizes; success toast | |
| 8.3 | Optimized raceline present | **Reset to centerline** | Raceline matches centerline; toast "Raceline reset to centerline." | |
| 8.4 | No track loaded | Trigger optimize | "Load a track before optimizing the raceline." | |
| 8.5 | Zenoh disconnected | Trigger optimize | "Raceline optimizer is unavailable."; no crash | |
| 8.6 | Optimization very slow | Trigger optimize | Times out gracefully with the timeout message | |

## 9. State Persistence & Resilience

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 9.1 | Track + car visible, sim paused | Reload the page | Track, cones, and last car pose restore immediately from sessionStorage (no blank scene before first message) | |
| 9.2 | Connected | Drop the Zenoh WebSocket mid-session | UI reflects disconnect; recovers and resumes streaming on reconnect; no stale-as-live values | |
| 9.3 | Raceline service call in progress | Observe streaming | Topic streaming is briefly suspended during the service call, then resumes | |

## 10. Non-Functional Spot-Checks (see [nfr](../nfr/NFR-Test-Strategy.md))

| # | NFR | Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 10.1 | NFR-2 | Load a ~200-cone track on the target 10" tablet; record FPS while panning | ≥ 30 fps sustained | |
| 10.2 | NFR-4 | Operate camera menu, mode toggle, and segment tuning entirely via touch | All controls reachable without mouse/keyboard | |
| 10.3 | NFR-1 | Apply a segment override and time UI action → confirmation | < 3 s on local WiFi | |
| 10.4 | NFR-9 | Repeat §1–§4 on Safari and on the Ubuntu field-laptop browser | Core journey works on both | |

***

**Sign-off:** Tester · Date / Commit SHA · Browser / GPU · Rows passed __ / __ ·
Defects filed (issue #) · Screenshots attached (y/n)
