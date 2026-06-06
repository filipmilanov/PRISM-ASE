# Track Editor — UI Test Document

> **Scope:** Full UI test coverage for the Track Editor page, including streamed data display, track/cone editing, visibility controls, import/export, reset behaviour, and undo/redo. Each section maps to a distinct feature area and covers the main success path, edge cases, and expected failure modes.

***

## 1. Initial Load & Streamed Data

### 1.1 First-time render

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.1.1 | PRISM connected, stream active | Open the Track Editor page | Track and cones render once and remain stable as new stream data arrives | |
| 1.1.2 | PRISM connected, stream active | Observe connection label | Label reads the current connection status (e.g. `CONNECTED`) in uppercase | |
| 1.1.3 | PRISM connected, no cones in stream | Open the Track Editor page | Track renders without cones; cone visibility toggle is hidden in the Edit popover | |
| 1.1.4 | PRISM connected, no track in stream | Open the Track Editor page | Scene is empty; no track line is visible | |
| 1.1.5 | PRISM connected, stream active | Wait for subsequent stream packets after initial load | Cone and track data do not update; only the initial snapshot is used | |

### 1.2 Connection status display

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.2.1 | PRISM not reachable | Open the Track Editor page | Connection label reflects disconnected/error state | |
| 1.2.2 | Imported data active | Observe connection label | Label reads `IMPORTED DATA`; a refresh icon appears next to it | |
| 1.2.3 | Imported data active | Click the refresh icon | Imported mode exits; connection label returns to live stream status; track and cones reload from stream | |

***

## 2. Track Editing

### 2.1 Sector selection

| # | Preconditions                   | User Action                              | Expected Result                                                                              | Pass/Fail |
|---|---------------------------------|------------------------------------------|----------------------------------------------------------------------------------------------|---|
| 2.1.1 | Track visible, ≥ 2 track points | Click on the track line                  | A red sphere appears at the closest control point (start marker)                             | |
| 2.1.2 | Start point selected            | Click a second location on the track line | A second red sphere appears at the closest control point (end marker)                        | |
| 2.1.3 | Start point selected            | Click the same point again as the end point | End marker placed on the same index; sector is defined; no change                            | |
| 2.1.4 | Track visible, < 2 track points | Click on the track line                  | No interaction; sector selection does not begin                                              | |
| 2.1.5 | Start and end selected          | Observe the selected arc                 | The shorter arc between the two points is highlighted; OrbitControls pan/rotate are disabled | |


### 2.2 Sector drag (bend)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 2.2.1 | Sector fully selected (start + end) | Click and drag on the track line | Track curves smoothly; strongest displacement is at the midpoint of the sector | |
| 2.2.2 | Sector fully selected | Drag and observe endpoints | Start and end control points remain fixed in place | |
| 2.2.3 | Sector fully selected | Release the drag | Edited track shape is retained; rest of track remains unchanged | |
| 2.2.4 | Sector fully selected | Drag slowly in one direction, then another | Curve follows the drag direction; no exponential drift or runaway deformation | |
| 2.2.5 | Sector drag in progress | Move pointer off the canvas and release | Drag ends cleanly; track retains last valid shape | |

### 2.3 Clearing sector selection

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 2.3.1 | Sector fully selected | Click on the ground plane outside the track | Sector selection clears; both red spheres disappear; OrbitControls re-enable | |
| 2.3.2 | Only start point selected | Click on the ground plane | Start marker clears; editing mode exits | |
| 2.3.3 | Sector fully selected | Click on a cone | Sector selection clears; the clicked cone becomes selected instead | |
| 2.3.4 | Sector editing active | Attempt to pan or rotate camera | Camera movement is blocked while a sector is selected | |
| 2.3.5 | No sector selected | Attempt to pan or rotate camera | Camera movement works normally | |

***

## 3. Cone Editing

### 3.1 Cone selection

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.1.1 | Cones visible | Click on a cone | Cone becomes selected; visual selected state is applied | |
| 3.1.2 | Cone selected | Click on empty ground | Cone is deselected; no cone is selected | |
| 3.1.3 | Cone selected | Click on a different cone | Previous cone deselects; new cone becomes selected | |
| 3.1.4 | Cones visible | Hover over a cone | Cursor changes to pointer | |
| 3.1.5 | Cones not visible (`showCones` off) | Click on the ground | No cone selection occurs; Move action is also suppressed | |

### 3.2 Move cone (click-to-place)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.2.1 | Cone selected, Move mode off | Open Edit popover, click **Move** | Move button changes to filled/contained style; caption reads "Enable click-to-place" | |
| 3.2.2 | Move mode active, cone selected | Click on the ground plane | Selected cone moves to the clicked position | |
| 3.2.3 | Move mode active, no cone selected | Click on the ground plane | No cone moves; ground click is ignored | |
| 3.2.4 | Move mode active | Click on a different cone | The different cone becomes selected; Move mode remains active | |
| 3.2.5 | Move mode active | Deselect current cone via ground click | Move button disables (no selection); caption reads "Select a cone first" | |

### 3.3 Delete cone

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.3.1 | Cone selected, skip-dialog off | Open Edit popover, click **Delete** | Confirmation dialog appears with cone details | |
| 3.3.2 | Confirmation dialog open | Click **Delete** in the dialog | Cone is removed from the map; dialog closes | |
| 3.3.3 | Confirmation dialog open | Click **Cancel** | Dialog closes; cone remains on the map | |
| 3.3.4 | Confirmation dialog open | Check "Do not ask me again" and confirm | Cone is deleted; future deletes skip the dialog for the session | |
| 3.3.5 | Skip-dialog enabled (checked previously) | Select a cone and click **Delete** | Cone is deleted immediately with no dialog | |
| 3.3.6 | No cone selected | Open Edit popover | **Delete** button is disabled | |

***

## 4. Visibility Controls

### 4.1 Track visibility

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.1.1 | Track visible | Open Edit popover, toggle Track switch off | Track line disappears; underlying data is unchanged | |
| 4.1.2 | Track hidden | Toggle Track switch on | Track line reappears | |
| 4.1.3 | Track hidden | Attempt to click on the track area | No sector selection starts; track interaction is fully disabled | |
| 4.1.4 | Track hidden | Observe sector markers | Any existing sector markers are cleared when track is toggled off | |

### 4.2 Cone visibility

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.2.1 | Cones present and visible | Open Edit popover, toggle Cones switch off | All cones disappear from the scene | |
| 4.2.2 | Cones hidden | Toggle Cones switch on | All cones reappear | |
| 4.2.3 | No cones in data | Open Edit popover | Cone visibility toggle is not displayed | |
| 4.2.4 | Cones hidden | Attempt cone selection or Move | No cone interaction is possible while hidden | |

### 4.3 Edit popover availability

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.3.1 | No track and no cone data | Observe Edit button | Edit icon button is hidden (no input data) | |
| 4.3.2 | Any data present | Observe Edit button | Edit icon button is visible in the top-right corner of the scene | |
| 4.3.3 | Edit popover open | Click outside the popover | Popover closes | |

***

## 5. Undo / Redo

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 5.1 | No actions performed | Open Edit popover | **Undo** button is disabled | |
| 5.2 | Cone moved | Open Edit popover, click **Undo** | Cone returns to its previous position | |
| 5.3 | Action undone | Open Edit popover | **Redo** button is enabled; click it | Action is reapplied | |
| 5.4 | Multiple actions performed | Click **Undo** repeatedly | Actions reverse in order until the initial state is reached; Undo then disables | |
| 5.5 | Undone state present | Perform a new action (e.g. move a cone) | Redo stack is cleared; **Redo** button disables | |
| 5.6 | No cones in data | Open Edit popover | Undo, Redo, Delete, and Move controls are hidden entirely | |

***

## 6. Import

### 6.1 Valid imports

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.1.1 | Any state | Click **Import**, select a JSON file with both `cones` and `track` arrays | Data loads; success toast shows "Imported N cones and M track points." | |
| 6.1.2 | Any state | Click **Import**, select a JSON file with only `track` array (no `cones` key) | Track loads; success toast shows "Imported M track points."; no cones are rendered | |
| 6.1.3 | Import successful | Observe connection label | Label reads `IMPORTED DATA` with a refresh icon | |
| 6.1.4 | Import successful | Observe scene | Camera resets to default position after import | |
| 6.1.5 | Import successful | Observe undo stack | Previous undo history is cleared; undo is disabled | |

### 6.2 Invalid imports

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.2.1 | Any state | Click **Import**, select a non-JSON file (e.g. `.txt`, `.csv`) | Import is rejected; error toast shows "Failed to import JSON file." | |
| 6.2.2 | Any state | Click **Import**, select a JSON file with malformed `cones` array (e.g. missing `id` field) | Import is rejected; error toast shows "Invalid import file." | |
| 6.2.3 | Any state | Click **Import**, select a JSON file with a missing `track` field | Import is rejected; error toast shows "Invalid import file. Missing track data." | |
| 6.2.4 | Any state | Click **Import**, select a JSON file with `track` items missing `x` or `y` | Import is rejected; error toast shown | |
| 6.2.5 | Import rejected | Observe existing data | Previously loaded data (streamed or imported) is unchanged | |

### 6.3 Re-import behaviour

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.3.1 | Data already imported | Click **Import** again with a new valid file | Scene resets fully; new data loads; success toast appears | |
| 6.3.2 | Import dialog cancelled (no file selected) | Click **Import**, then cancel the file picker | No change to current data; no toast appears | |

***

## 7. Export

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 7.1 | Streamed data loaded | Click **Export** | A `track-map.json` file downloads containing current cones and track; success toast appears | |
| 7.2 | Imported data loaded | Click **Export** | Exported JSON reflects the imported (and any edited) state | |
| 7.3 | Track edited before export | Click **Export** | Exported track reflects the edited shape, not the original | |
| 7.4 | Cones deleted or moved before export | Click **Export** | Exported cones reflect the current edited state | |
| 7.5 | Track hidden (`showTrack` off) | Click **Export** | Track data is still included in the export (visibility does not affect export content) | |

***

## 8. Reset

### 8.1 Reset popover options

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 8.1.1 | Track and cones streamed | Open the Reset popover | **Tracking Line**, **Cones**, and **Camera** checkboxes are all present | |
| 8.1.2 | Track streamed, no cones | Open the Reset popover | **Tracking Line** and **Camera** are present; **Cones** is hidden | |
| 8.1.3 | Imported data (no live stream) | Open the Reset popover | **Tracking Line** and **Cones** are hidden; only **Camera** is present | |
| 8.1.4 | No checkboxes selected | Observe Reset button | **Reset** button is disabled | |
| 8.1.5 | Any checkbox selected | Click **Reset** | Popover closes after applying the reset | |

### 8.2 Resetting individual components

| # | Preconditions | User Action                                  | Expected Result                                                              | Pass/Fail |
|---|---|----------------------------------------------|------------------------------------------------------------------------------|---|
| 8.2.1 | Track streamed, track edited | Select **Tracking Line** and click **Reset** | Track reverts to the initially received streamed state                       | |
| 8.2.2 | Track imported, track edited | Open Reset dialog                            | Only option is **Camera**                                                    | |
| 8.2.3 | Cones streamed, cones edited | Select **Cones** and click **Reset**         | Cones revert to the initially received streamed state; move mode deactivates | |
| 8.2.4 | Cones imported, cones edited | Open Reset dialog                            | Only option is **Camera**                                      | |
| 8.2.5 | Camera rotated/panned/zoomed | Select **Camera** and click **Reset**        | Camera returns to default position and orientation                           | |
| 8.2.6 | All three selected | Click **Reset**                              | All three components reset independently and simultaneously                  | |
| 8.2.7 | Resetting cones | Observe undo stack after reset               | Cone undo history is cleared; **Undo** is disabled                           | |

***

## 9. Notifications (Toasts)

| # | Trigger | Expected Toast | Severity | Auto-dismiss | Pass/Fail |
|---|---|---|---|---|---|
| 9.1 | Successful import | "Imported N cones and M track points." or "Imported M track points." | Success | 4 s | |
| 9.2 | Invalid import file | "Invalid import file." or "Invalid import file. Missing track data." | Error | 6 s | |
| 9.3 | Failed JSON parse | "Failed to import JSON file." | Error | 6 s | |
| 9.4 | Successful export | "Export completed successfully." | Success | 4 s | |
| 9.5 | Any toast visible | Click the × close button on the toast | Toast dismisses immediately | — | |
| 9.6 | Two rapid imports | Trigger an error then a success import quickly | Previous toast is replaced by the new one; no stacked toasts remain | — | |

***

## 10. Camera Controls

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 10.1 | Default state | Click and drag with one finger / left mouse button | Camera pans across the scene | |
| 10.2 | Default state | Pinch with two fingers / right mouse drag | Camera rotates around the scene | |
| 10.3 | Default state | Scroll wheel / pinch zoom | Camera zooms in and out smoothly with damping | |
| 10.4 | Sector editing active | Attempt pan or rotate | Camera movement is locked; only zoom is permitted | |
| 10.5 | Sector editing active | Attempt scroll zoom | Zoom still works while sector editing | |
| 10.6 | Any state | Camera reset applied | Camera returns to position `[0, 8, 8]` with FOV 45 | |

***

## 11. Scene Rendering

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 11.1 | Track data present | Observe track line | Track renders as a smooth Catmull-Rom spline through control points | |
| 11.2 | Track editing active | Observe track line thickness | Track line appears thicker while a sector is being edited | |
| 11.3 | Sector start selected | Observe scene | A red sphere marks the start control point | |
| 11.4 | Sector start and end selected | Observe scene | Two red spheres mark start and end control points | |
| 11.5 | Cones present | Observe cones | Cones render at correct positions with correct colour styling | |
| 11.6 | Cone selected | Observe selected cone | Selected cone displays a distinct visual selected state | |
| 11.7 | Any state | Observe scene background | Background colour is `#0b0e14`; grid is visible with green cell and section colours | |