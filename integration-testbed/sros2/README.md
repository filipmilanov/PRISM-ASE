# SROS2 Keystore and Policy

This directory holds the ROS 2 security material for the integration testbed. The generated keystore is local-only and never committed; the committed source of truth is the project policy at [`policies/prism_policy.xml`](policies/prism_policy.xml).

See the upstream ROS 2 security tutorial for the ROS security model, keystore layout, and enclave workflow used here: <https://docs.ros.org/en/kilted/Tutorials/Advanced/Security/Introducing-ros2-security.html>.

## Generate the Keystore

Run from `integration-testbed/`:

```sh
./sros2/generate_keystore.sh
```

The script:

- builds `integration-testbed-ros2-base` if needed
- runs `ros2 security` commands inside Docker, so no host ROS 2 install is required
- recreates `sros2/keystore/`
- provisions enclaves for `/pure_pursuit_controller` and `/prism_adapter_node`
- generates permissions from `policies/prism_policy.xml`

## Policy Structure

`prism_policy.xml` contains one enclave per ROS node identity used by the secured stack:

- `/pure_pursuit_controller` publishes `/cones`, `/carstate`, and `/paths/global_path`, and exposes the standard parameter services
- `/prism_adapter_node` subscribes to those topics, exposes `/prism/adapter/{get,set,describe}_parameters`, and calls the backend parameter services

Keep the allow-list narrow. If a new ROS node, topic, or service is introduced, update the matching enclave entry before regenerating the keystore.

## Rotate Keys

Delete `sros2/keystore/` and rerun `./sros2/generate_keystore.sh`. The script recreates the keystore from scratch from the committed policy.

## Ignored Files

`.gitignore` excludes `keystore/` because it contains generated certificates, keys, and signed permissions artifacts that are machine-local outputs rather than source code.

## Runtime Environment

The secured compose override sets:

- `ROS_SECURITY_ENABLE=true`
- `ROS_SECURITY_STRATEGY=Enforce`
- `ROS_SECURITY_KEYSTORE=/sros2/keystore`
