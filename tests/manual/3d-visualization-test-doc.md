# 3D Visualization — UI Test Document

> **Scope:** Full manual UI coverage for the Live view panel
> (FR-07): scene rendering, camera modes, live
> controls HUD, lap timer & knocked-cone counters, display raceline and state persistence. 

**Environment:** frontend `npm run dev` (or deployed build) · FSDS + Zenoh via
`./run-fsds-only.sh` · Chromium, hardware acceleration ON 

***

## 1. Connection & Initial Render

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.1 | Zenoh router stopped | Open the 3D Visualization page | Spinner + "Waiting for Zenoh connection..."; no WebGL error in console | Pass |
| 1.2 | Router stopped, then started | Start the Zenoh router | View transitions to the 3D scene within ~2 s of connecting | Pass |
| 1.3 | Connected, sim running | Observe the scene | Track centerline, cones, and EDGE17 car model render on the infinite grid | Pass |
| 1.4 | Connected, sim running | Observe the car placement | Car sits on the track at the odometry pose, **not** at the world origin | Pass |
| 1.5 | Connected, no track yet | Open the page before any track is published | Scene shows grid only; no crash; track appears once published | Pass |

## 2. Cone Rendering (Formula Student semantics)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 2.1 | Track with cones loaded | Observe cone colours | Left/right boundaries coloured per FS rules (blue / yellow); orange start cones distinct | Pass |
| 2.2 | Track with big-orange start cones | Observe start/finish area | Big-orange cones use the larger model; small/mini orange use the mini model | Pass |
| 2.3 | Sim knocks a cone over | Drive into a cone | Knocked cone renders tilted (not snapped upright) | Pass |

## 3. Camera Modes

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.1 | Scene rendered | Open the **Camera View** menu | Options shown: Free Camera, Chase Camera, Bird's Eye Camera | Pass |
| 3.2 | Menu open | Select **Chase Camera** | Camera follows the car from behind; transition is smooth, not a hard snap | Pass |
| 3.3 | Chase active, car driving | Observe during motion | Camera tracks the car continuously without jitter or lag spikes | Pass |
| 3.4 | Menu open | Select **Bird's Eye Camera** | Top-down overview framing the whole track | Pass |
| 3.5 | Free Camera | Drag to orbit, scroll to zoom | Orbit and zoom respond smoothly | Pass |
| 3.6 | Free Camera, moved | Click **Re-center Camera** | Framing restores to the default view | Pass |

## 4. Controls HUD

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.1 | Connected, odometry streaming | Observe the HUD | Speed, yaw, steering/throttle/brake values display and update smoothly (~15 Hz) | Pass |
| 4.2 | Car accelerating/braking | Watch throttle & brake | Throttle/brake bars track the control command in real time | Pass |
| 4.3 | Odometry stream stopped | Stop the odom publisher | HUD shows "Waiting for odometry data…" instead of frozen stale values | Pass |
| 4.4 | Steering input applied | Steer left/right | Wheel-steering visualization and steering value move in the correct direction | Pass |

## 5. Parameters HUD

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 5.1 | No segments defined | Observe the HUD | Observe parameter values and note the "Track" label meaning that parameters are defined for the whole track | Pass |
| 5.2 | Segments are defined, car is driving | Observe HUD | Parameters HUD shows text "Segment #" and displays segments-specific values | Pass |
| 5.3 | No segments defined | Change value of the parameters via dedicated panel | Observe that HUD displays new parameter values | Pass |
| 5.4 | Segments are defined | Set different segment-specific parameter values | Observe that HUD displays new segment-specific parameter values | Pass |

## 6. Lap Timer & Knocked-Cone (DOO) Counter

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.1 | Simulation running, the brakes are disengaged | Observe the lap timer | Timer advances with sim time; pauses when the sim is paused | Pass |
| 6.2 | Car completes a lap | Observe car when crossing the start/finish line | Lap counter increments by one | Pass |
| 6.3 | Car knocks a cone | Increase car speed (e.g. set to 12) via dedicated panel, observe cone model on hit | DOO (knocked-cone) counter increments, cone is knocked over on the scene | Pass |


## 7. State Persistence 

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 7.1 | Track + car visible, sim paused | Reload the page | Track, cones, and last car pose restore immediately from sessionStorage (no blank scene before first message) | Pass |
| 7.2 | Simulation is running | Choose any camera mode, apply different angle/zoom via mouse, then refresh the page or go back and force between panels | Camera mode + angle/zoom are the same as before leaving the page  | Pass |

***