# prism_adapter_node

`prism_adapter_node` is the ROS 2 service layer between the synthetic `/pure_pursuit_controller` parameter backend and the external client path. It exposes fixed adapter services, validates requests against cached parameter descriptors, and subscribes to the mock topics with sensor-data QoS.

## Public Services

- `/prism/adapter/get_parameters`
- `/prism/adapter/set_parameters`
- `/prism/adapter/describe_parameters`

Authentication is explicit in every request via the `auth_token` field. If `PRISM_API_KEY` is empty, the package runs in unsecured debug mode. Otherwise, requests must match `PRISM_API_KEY` exactly.

## Validation

`schema.py` fetches descriptors from `/pure_pursuit_controller/describe_parameters` and caches them per parameter name with a 60 second TTL. Writes are rejected locally before forwarding when the parameter is unknown, read-only, type-incompatible, or outside the descriptor-declared range.

Rejection reasons are machine-readable strings:

- `unauthorized`
- `unknown_parameter: ...`
- `type_mismatch: ...`
- `out_of_range: ...`
- `read_only: ...`
- `backend_unavailable`

## Standalone Run

```sh
source /opt/ros/kilted/setup.bash
colcon build --packages-select prism_msgs prism_adapter_node
source install/setup.bash
ros2 run prism_adapter_node adapter_node
```

The package expects a Zenoh router to already be reachable via `rmw_zenoh_cpp`,
and `/pure_pursuit_controller` must already exist on the ROS graph and expose
the standard ROS parameter services. In the integration testbed, bring up the
router first with `docker compose up -d --wait zenohd`.

## Tests

```sh
source /opt/ros/kilted/setup.bash
colcon test --packages-select prism_adapter_node prism_msgs
colcon test-result --verbose
```

When these tests run under `rmw_zenoh_cpp`, the Zenoh router must already be
running. In the integration testbed, start it first with
`docker compose up -d --wait zenohd`.
