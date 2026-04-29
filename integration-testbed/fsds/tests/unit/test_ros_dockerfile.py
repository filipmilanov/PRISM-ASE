from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_ros_bridge_dockerfile_builds_workspace_sources():
    text = (ROOT / "docker/ros-bridge/Dockerfile").read_text()
    for package in [
        "third_party/ros_src/common_lib",
        "third_party/ros_src/common_msgs",
        "third_party/ros_src/fs_msgs",
        "third_party/ros_src/can0_msgs",
        "third_party/ros_src/can2_msgs",
        "third_party/ros_src/dv_vehicle",
        "third_party/ros_src/tuwr_fsds_bridge",
    ]:
        assert package in text
    assert "colcon build" in text
    assert "rmw_zenoh_cpp" in text
    assert "demo-nodes-cpp" in text


def test_ros_bridge_entrypoint_sources_ros_setup_without_nounset():
    text = (ROOT / "docker/ros-bridge/entrypoint.sh").read_text()
    assert "set +u" in text
    assert 'source "/opt/ros/${ROS_DISTRO}/setup.bash"' in text
    assert 'source "/opt/fsds/ros_ws/install/setup.bash"' in text
    assert "set -u" in text


def test_ros_services_have_large_shared_memory_for_zenoh():
    text = (ROOT / "compose/docker-compose.yml").read_text()
    assert text.count('shm_size: "2gb"') >= 3


def test_ros_common_env_disables_zenoh_shared_memory_by_default():
    text = (ROOT / "compose/docker-compose.yml").read_text()
    assert "ZENOH_CONFIG_OVERRIDE" in text
    assert "transport/shared_memory/enabled=false" in text
