# FSDS Track Rules & Geometric Constraints

Extracted from the Formula Student 2026 rulebooks under `simulator/rulebooks/`.

**Sources:**
- `FS-Rules_2026_v1.1.pdf` — official Formula Student rules
- `FSG26_Event_Handbook_v1.1.pdf` — FSG 2026 event-specific handbook
- `FSA-Competition-Handbook-2026-V1.1.1.pdf` — FSA 2026 event-specific handbook

---

## Cone Types

| Type | Color | Size | Use |
|------|-------|------|-----|
| Mini blue | Blue (RGB) | 228 × 228 × 325 mm | Left track boundary |
| Mini yellow | Yellow (RGB) | 228 × 228 × 325 mm | Right track boundary |
| Small orange | Orange | 228 × 228 × 325 mm | Entry/exit lanes |
| Big orange | Orange | 285 × 285 × 505 mm | Start, finish, timekeeping line markers |

*Source: FSG Event Handbook DE 7.5.1, 7.5.3, 7.5.4*

---

## General Track Marking Rules

- Track boundaries are marked with cones.
- Left borders: small **blue** cones.
- Right borders: small **yellow** cones.
- Entry and exit lanes: small **orange** cones.
- Big orange cones are placed before and after start, finish, and timekeeping lines.
- Start, finish, timekeeping lines, and keep-out zones may additionally be marked with red, orange, or pink paint.
- **Maximum distance between two cones in driving direction: 5 m.** In corners, the distance is smaller for better indication.

*Source: FSG Event Handbook DE 7.5.1*

---

## Discipline-Specific Constraints

### Acceleration (FS-Rules D 5)

| Constraint | Value |
|---|---|
| Track shape | Straight line |
| Length (start to finish) | **75 m** |
| Minimum track width | **3 m** |
| Cone spacing | approx. **5 m** intervals |
| Staging distance (manual) | 0.30 m behind start line |
| Staging distance (autonomous) | 15 m in front of start line |
| Stop distance (autonomous) | within 75 m behind finish line |

*Source: FS-Rules D 5.1, D 5.2*

### Skidpad (FS-Rules D 4)

| Constraint | Value |
|---|---|
| Layout | Two pairs of concentric circles, figure-of-eight |
| Circle center spacing | **18.25 m** |
| Inner circle diameter | **15.25 m** |
| Outer circle diameter | **21.25 m** |
| Driving path width | **3 m** (between inner/outer circles) |
| Inner circle cones | 17 around inside of each inner circle |
| Outer circle cones | 13 around outside of each outer circle |
| Entry/exit gates | 3 m wide tangent path |
| Stop distance (autonomous) | within 25 m behind finish line |

*Source: FS-Rules D 4.1, D 4.2*

### Autocross (FS-Rules D 6)

| Constraint | Value |
|---|---|
| **Minimum track width** | **3 m** |
| **Minimum turning diameter** | **9 m** (radius ≥ 4.5 m) |
| **Maximum straight length** | **80 m** |
| Slalom cone spacing | **7.5 m to 12 m** |
| Total track length | **< 1.5 km** |
| Miscellaneous | Chicanes, multiple turns, decreasing radius turns, hairpin turns |
| Staging distance (autonomous) | 6 m in front of start line |
| Stop distance (autonomous) | within 30 m behind finish line |

*Source: FS-Rules D 6.1, D 6.2*

> **Driverless Cup (DC):** Autocross for DC vehicles follows Trackdrive layout guidelines instead (FS-Rules D 6.1.1).

### Endurance (FS-Rules D 7)

| Constraint | Value |
|---|---|
| Layout | Closed lap circuit |
| **Minimum track width** | **3 m** |
| **Minimum turning diameter** | **9 m** (radius ≥ 4.5 m) |
| **Maximum straight length** | **80 m** |
| Slalom cone spacing | **9 m to 15 m** (wider than Autocross) |
| Lap length | approx. **1 km** |
| Total distance | approx. **22 km** |

*Source: FS-Rules D 7.1*

### Trackdrive (FS-Rules D 8, DC only)

| Constraint | Value |
|---|---|
| Layout | Closed loop circuit |
| **Minimum track width** | **3 m** |
| **Minimum turning diameter** | **9 m** (radius ≥ 4.5 m) |
| **Maximum straight length** | **80 m** |
| Lap length | approx. **200 m to 500 m** |
| Laps per run | **10 laps** |
| Staging distance (autonomous) | 6 m in front of start line |
| Stop distance (autonomous) | within 30 m behind finish line |
| Minimum speed | 2.5 m/s avg (first 3 laps), 3.5 m/s (subsequent laps) |

*Source: FS-Rules D 8.1, D 8.3*

---

## Summary: Verifiable Geometric Constraints

These are the constraints that can be algorithmically verified from cone-position track data:

| # | Constraint | Value | Applies To | Deterministic? |
|---|---|---|---|---|
| 1 | Max cone spacing (driving direction) | **5 m** | All disciplines | Yes |
| 2 | Min track width | **3 m** | All disciplines except Skidpad* | Approximate |
| 3 | Max straight length | **80 m** | Autocross, Endurance, Trackdrive | Approximate |
| 4 | Min turning diameter | **9 m** | Autocross, Endurance, Trackdrive | Approximate |
| 5 | Total track length | **< 1.5 km** | Autocross | Approximate |
| 6 | Slalom cone spacing | **7.5–12 m** (Autocross) / **9–15 m** (Endurance) | Autocross, Endurance | No (requires slalom annotation) |

\* Skidpad has a fixed layout (circles) and is not represented in the cone-array track format.
