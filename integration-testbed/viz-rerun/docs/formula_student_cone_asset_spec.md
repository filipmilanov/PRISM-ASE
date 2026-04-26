# Formula Student Autonomous Cones — Blender Asset Specification

Units: mm. Coordinate system: Z-up; object origin at base center; bottom plane at `Z=0`.

The manufacturer datasheets define the exact bounding sizes, weights, material, product color names, and—for the two orange cones—the white foil height. The datasheets do not specify frustum diameters, bevel radii, base thicknesses, or exact color codes. Values marked `derived` below are fixed modeling dimensions derived from the datasheet images to make the assets reproducible.

## Global modeling rules

| Property | Specification |
|---|---:|
| Construction | one-piece traffic cone with separate foil band material slots |
| Body material | UV-stabilized PVC |
| Body finish | satin plastic, roughness `0.45–0.60` |
| Foil finish | non-reflecting film/foil, slightly glossier than body, roughness `0.30–0.45` |
| Mesh resolution | 64 radial segments for circular parts |
| Base | square slab, rounded corners, beveled edges |
| Cone body | circular tapered frustum, hollow/flat truncated top |
| Foil bands | thin frustum sleeves, radial offset `1` from body |
| Optional FSG event text | on foil band only; black text on white band, white text on black band |

## Mesh primitives

### Base slab

- Shape: square cuboid with rounded corners.
- Bottom: flat on ground plane.
- Top: shallow raised center collar.
- Bevel all outer base edges.

### Cone body

- Shape: tapered circular frustum.
- Starts at top of base slab.
- Ends in flat circular top, not a sharp point.
- Use smooth shading.

### Foil band

- Shape: truncated-cone sleeve following body taper.
- Use the same center axis as cone body.
- Outer radius = body radius at same Z + `1`.
- Thickness is visual only; no physical sheet thickness required beyond offset.

---

## 1. Big orange cone — WEMAS `307.610500.00.00`

### Datasheet values

| Property | Value |
|---|---:|
| Type | one-piece |
| Overall size | `285 × 285 × 505` |
| Height | `505` |
| Width | `285` |
| Length | `285` |
| Weight | `1.15 kg` |
| Material | PVC |
| Body color | traffic orange |
| Foil color | white |
| Foil height | `85` |
| Stackable | yes |

### Geometry

| Element | Dimension |
|---|---:|
| Base footprint | `285 × 285` |
| Base slab height | `28` derived |
| Base corner radius | `10` derived |
| Base bevel | `5` derived |
| Collar diameter | `210` derived |
| Collar height above base | `18` derived |
| Cone body Z range | `28–505` |
| Cone body bottom diameter at Z=28 | `185` derived |
| Cone body top diameter at Z=505 | `42` derived |
| Top flat diameter | `42` derived |

### Vertical material layout

| Z range | Material/color |
|---:|---|
| `0–28` | traffic-orange PVC base |
| `28–46` | traffic-orange PVC collar/lower transition |
| `46–165` | traffic-orange PVC cone body |
| `165–250` | white foil band, height `85` |
| `250–305` | traffic-orange PVC cone body |
| `305–390` | white foil band, height `85` |
| `390–505` | traffic-orange PVC cone body |

---

## 2. Small orange cone — WEMAS `400.000013.00.00`

### Datasheet values

| Property | Value |
|---|---:|
| Type | one-piece |
| Overall size | `230 × 230 × 305` |
| Height | `305` |
| Width | `230` |
| Length | `230` |
| Weight | `0.40 kg` |
| Material | PVC |
| Body color | traffic orange |
| Foil color | white |
| Foil height | `85` |
| Stackable | yes |

### Geometry

| Element | Dimension |
|---|---:|
| Base footprint | `230 × 230` |
| Base slab height | `20` derived |
| Base corner radius | `8` derived |
| Base bevel | `4` derived |
| Collar diameter | `165` derived |
| Collar height above base | `14` derived |
| Cone body Z range | `20–305` |
| Cone body bottom diameter at Z=20 | `132` derived |
| Cone body top diameter at Z=305 | `32` derived |
| Top flat diameter | `32` derived |

### Vertical material layout

| Z range | Material/color |
|---:|---|
| `0–20` | traffic-orange PVC base |
| `20–34` | traffic-orange PVC collar/lower transition |
| `34–150` | traffic-orange PVC cone body |
| `150–235` | white foil band, height `85` |
| `235–305` | traffic-orange PVC cone body |

---

## 3. Small yellow cone — WEMAS `400.000013.01.10`

### Datasheet values

| Property | Value |
|---|---:|
| Type | one-piece |
| Overall size | `228 × 228 × 325` |
| Height | `325` |
| Width | `228` |
| Length | `228` |
| Weight | `0.45 kg` |
| Material | PVC |
| Body color | traffic yellow |
| Foil type | untested / ohne Prüfung |
| Foil color | black |
| Customizable | no |

### Geometry

| Element | Dimension |
|---|---:|
| Base footprint | `228 × 228` |
| Base slab height | `20` derived |
| Base corner radius | `8` derived |
| Base bevel | `4` derived |
| Collar diameter | `165` derived |
| Collar height above base | `14` derived |
| Cone body Z range | `20–325` |
| Cone body bottom diameter at Z=20 | `132` derived |
| Cone body top diameter at Z=325 | `32` derived |
| Top flat diameter | `32` derived |

### Vertical material layout

| Z range | Material/color |
|---:|---|
| `0–20` | traffic-yellow PVC base |
| `20–34` | traffic-yellow PVC collar/lower transition |
| `34–160` | traffic-yellow PVC cone body |
| `160–220` | black foil band, height `60` derived |
| `220–325` | traffic-yellow PVC cone body |

---

## 4. Small blue cone — WEMAS `400.000043.00.00`

### Datasheet values

| Property | Value |
|---|---:|
| Type | one-piece |
| Overall size | `228 × 228 × 325` |
| Height | `325` |
| Width | `228` |
| Length | `228` |
| Weight | `0.45 kg` |
| Material | PVC |
| Body color | traffic blue / sky blue appearance in product title |
| Foil type | untested / ohne Prüfung |
| Foil color | white |
| Customizable | no |

### Geometry

Use the same mesh as the small yellow cone.

| Element | Dimension |
|---|---:|
| Base footprint | `228 × 228` |
| Base slab height | `20` derived |
| Base corner radius | `8` derived |
| Base bevel | `4` derived |
| Collar diameter | `165` derived |
| Collar height above base | `14` derived |
| Cone body Z range | `20–325` |
| Cone body bottom diameter at Z=20 | `132` derived |
| Cone body top diameter at Z=325 | `32` derived |
| Top flat diameter | `32` derived |

### Vertical material layout

| Z range | Material/color |
|---:|---|
| `0–20` | traffic-blue PVC base |
| `20–34` | traffic-blue PVC collar/lower transition |
| `34–160` | traffic-blue PVC cone body |
| `160–220` | white foil band, height `60` derived |
| `220–325` | traffic-blue PVC cone body |

---

## Material color targets

Exact RAL, HEX, or RGB values are not specified in the datasheets. Use these Blender material targets:

| Material | Appearance |
|---|---|
| Traffic orange PVC | saturated day-glow orange, satin plastic |
| Traffic yellow PVC | saturated traffic yellow, satin plastic |
| Traffic blue PVC | saturated bright traffic blue, satin plastic |
| White foil | neutral white, smooth/glossier than PVC |
| Black foil | neutral black, smooth/glossier than PVC |

## Asset reuse

Create two geometry families:

1. `cone_big_505mm`: used only for the big orange cone.
2. `cone_small_325mm`: used for yellow and blue cones.
3. `cone_small_orange_305mm`: similar to the 325 mm cone family, but shortened to `305` height and widened to `230 × 230` base per datasheet.
