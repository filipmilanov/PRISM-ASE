import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_all_canonical_scripts_exist_and_are_strict():
    scripts = [
        "bootstrap.sh",
        "build_simulator.sh",
        "build_ros_workspace.sh",
        "build_images.sh",
        "up.sh",
        "up_headless.sh",
        "up_ci.sh",
        "down.sh",
        "wait_for_rpc.sh",
        "wait_for_topics.sh",
        "wait_for_browser.sh",
        "verify_rmw.sh",
        "test_zenoh_local.sh",
        "test_smoke.sh",
        "test_e2e.sh",
        "collect_artifacts.sh",
        "fetch_fsds_assets.sh",
        "guard_publishable_images.sh",
        "healthcheck_simulator.sh",
        "healthcheck_bridge.sh",
        "healthcheck_signalling.sh",
        "healthcheck_router.sh",
    ]
    for script in scripts:
        path = ROOT / "scripts" / script
        assert path.exists(), script
        text = path.read_text()
        assert "set -euo pipefail" in text


def test_no_dds_fallback_in_supported_runtime_files():
    runtime_files = list((ROOT / "scripts").glob("**/*.sh")) + list((ROOT / "compose").glob("*.yml"))
    forbidden = ["rmw_fastrtps", "rmw_cyclonedds", "CYCLONEDDS_URI", "FASTRTPS_DEFAULT_PROFILES_FILE"]
    for path in runtime_files:
        text = path.read_text()
        for token in forbidden:
            assert token not in text, f"{token} in {path}"


def test_unreal_images_are_non_publishable():
    for dockerfile in ["docker/simulator-builder/Dockerfile", "docker/simulator-runtime/Dockerfile"]:
        text = (ROOT / dockerfile).read_text()
        assert 'com.fsds.distributable="false"' in text


def test_publishable_images_have_labels():
    for dockerfile in [
        "docker/ros-bridge/Dockerfile",
        "docker/zenoh-router/Dockerfile",
        "docker/coturn/Dockerfile",
        "docker/test-runner/Dockerfile",
        "docker/autonomy-test-client/Dockerfile",
    ]:
        text = (ROOT / dockerfile).read_text()
        assert 'com.fsds.distributable="true"' in text


def test_zenoh_router_uses_real_rmw_zenohd():
    text = (ROOT / "docker/zenoh-router/Dockerfile").read_text()
    assert "rmw_zenohd" in text
    assert "ZENOH_ROUTER_PLACEHOLDER" not in text


def test_fsds_settings_use_supported_sensor_types():
    supported = {2, 3, 5, 6, 7}
    for rel in ["config/fsds/settings.default.json", "config/fsds/settings.headless.json"]:
        settings = json.loads((ROOT / rel).read_text())
        for vehicle in settings.get("Vehicles", {}).values():
            for sensor_name, sensor in vehicle.get("Sensors", {}).items():
                assert sensor["SensorType"] in supported, f"{rel}:{sensor_name}"


def test_streamer_registry_does_not_send_endpoint_confirmation():
    text = (ROOT / "third_party/PixelStreamingInfrastructure/Signalling/src/StreamerRegistry.ts").read_text()
    assert "endpointIdConfirm" not in text


def test_streamer_connection_routes_replies_to_last_active_player():
    text = (ROOT / "third_party/PixelStreamingInfrastructure/Signalling/src/StreamerConnection.ts").read_text()
    assert "activePlayerId" in text
    assert "setActivePlayer" in text
    assert "clearActivePlayer" in text


def test_topic_wait_matches_built_fsds_bridge_topics():
    text = (ROOT / "scripts/wait_for_topics.sh").read_text()
    for topic in ["/fsds/control_command", "/fsds/gss", "/can2/as_master_state", "/mission_state"]:
        assert topic in text
    assert "/fsds/gps" not in text
    assert "/fsds/imu" not in text
    assert "/opt/ros/${ros_distro}/setup.bash" in text
    assert "ros2 daemon stop" not in text


def test_smoke_runs_topic_gate_inside_bridge_container_when_available():
    text = (ROOT / "scripts/test_smoke.sh").read_text()
    assert 'bridge_container="${COMPOSE_PROJECT_NAME:-fsds}-fsds-bridge-1"' in text
    assert 'docker exec "${bridge_container}" /opt/fsds/scripts/wait_for_topics.sh 30' in text
