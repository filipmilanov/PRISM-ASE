# Backend Tests

The backend has no test files in this directory — each backend component is a
self-contained Python package (or ROS 2 package), so its tests live next to the
code they exercise, under [`simulator/`](../../simulator). This file is the index:
what exists, where it lives, and how to run it with `pytest`.

> Run on **Linux / WSL** with the repo's pinned toolchain. Several suites assert
> POSIX paths and shell out to Docker, so they fail on native Windows (you'll see
> `/repo/...` vs `\repo\...` mismatches). `pytest` is **not** listed in the
> packages' runtime dependencies — install it into your environment separately
> (`pip install pytest`). A virtualenv per package is recommended.

## Suites

| Suite                | Location                            | Needs                                           | Scope                                                                              |
| -------------------- | ----------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `fsds-cli`           | `simulator/fsds-cli/tests/`         | `click`, `jsonschema`, `pytest`                 | CLI command registration/delegation and Docker-Compose helpers (subprocess mocked). |
| `track-generator`    | `simulator/track-generator/tests/`  | `numpy<2`, `scipy`, `shapely`, `jsonschema`, `pytest` | Random track generation: seed determinism, `track.schema.json` validation, geometry. |
| `sim_control` (unit) | `simulator/fsds/tests/unit/`        | `pytest` + the `track-generator` package + `numpy`/`scipy`/`shapely` | `sim_control` ROS 2 node handler logic with ROS/FSDS modules mocked — no Docker.   |
| `sim_control` (integ)| `simulator/fsds/tests/integration/` | a **running FSDS headless stack** (Docker)      | End-to-end pause/reset/load-track round-trips against the live `sim_control` services. |

## Running

Each package is installed editable (`pip install -e .`) so its imports resolve,
then run with `pytest`:

```bash
# fsds-cli — fast unit tests, no Docker
cd simulator/fsds-cli
pip install -e . pytest
python -m pytest tests/ -v

# track-generator — fast unit tests, no Docker (heavier deps: numpy/scipy/shapely)
cd simulator/track-generator
pip install -e . pytest
python -m pytest tests/ -v

# sim_control node — unit tests, no Docker
# (needs the track-generator package importable; install it first as above)
cd simulator/fsds
python -m pytest tests/unit/ -v
```

The `sim_control` **integration** tests require the simulator stack to be up:

```bash
cd simulator/fsds
docker compose --profile headless -f compose/docker-compose.yml up -d
python -m pytest tests/integration/ -v
```

(See [`simulator/fsds/README.md`](../../simulator/fsds/README.md) for stack build
and run details, and the smoke scripts under `simulator/fsds/scripts/`.)

## Related: ROS 2 DV-stack tests

The driving stack ships its own ROS 2 package tests, run from the built ROS 2
workspace (`colcon test`, or `pytest` directly inside a sourced workspace):

- `ros2-dv-stack/ros2_ws/src/dv_raceline_optimizer/test/test_optimizer.py` — raceline optimizer unit tests.
- `ros2-dv-stack/ros2_ws/src/dv_e2e_test/test/test_full_lap_path_following.py` — full-lap path-following e2e (requires the running stack).
