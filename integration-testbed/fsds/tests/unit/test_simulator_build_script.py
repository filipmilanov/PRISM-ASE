from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_build_simulator_uses_unreal_automation_tool():
    text = (ROOT / "scripts/build_simulator.sh").read_text()
    assert "RunUAT.sh" in text
    assert "BuildCookRun" in text
    assert "runuser -u ue4" in text
    assert "bash ./build.sh" in text
    assert "set -euo pipefail" in text
    assert "rm -rf /workspace/fsds/UE4Project/Plugins/AirSim/Source/AirLib" in text
    assert "chmod +x" in text
    assert "/home/ue4/UnrealEngine/Engine/Build/BatchFiles/RunUAT.sh" in text
    assert "fsds-simulator-ccache:/workspace/.ccache" in text
    assert "fsds-unreal-ddc:/workspace/.unreal-ddc" in text
    assert "UE-SharedDataCachePath=/workspace/.unreal-ddc" in text
    assert "chown -R ue4:ue4 /workspace/.ccache /workspace/.unreal-ddc" in text
    assert "fetch_fsds_assets.sh" in text
    assert "apply_fsds_patches.sh" in text
    assert "disable_engine_vr_plugins" in text
    assert "third_party/fsds" in text
    assert "FSDS_SOURCE_DIR" in text
    assert '"PixelStreaming"' in text
    assert '"Enabled"' in text


def test_apply_fsds_patches_is_idempotent():
    text = (ROOT / "scripts/apply_fsds_patches.sh").read_text()
    assert "scoped-check-macro.patch" in text
    assert "start-api-server.patch" in text
    assert "disable-openxr.patch" in text
    assert "default-airsim-runtime.patch" in text
    assert "git -C" in text
    assert "apply --check" in text
    assert "apply --reverse --check" in text
    patch = (ROOT / "patches/fsds-airsim/start-api-server.patch").read_text()
    assert "FSDS_READY: rpc_port=" in patch
    assert "createApiServer()" in patch


def test_fetch_fsds_assets_uses_release_backup_outside_repo_by_default():
    text = (ROOT / "scripts/fetch_fsds_assets.sh").read_text()
    assert "backup_repo_with_large_files.zip" in text
    assert "https://github.com/FS-Driverless/Formula-Student-Driverless-Simulator/releases/download/v2.2.0/" in text
    assert "/tmp/fsds-assets" in text
    assert "rsync -rltD" in text
    assert "--no-owner --no-group" in text
    assert "chmod +x" in text


def test_runtime_image_copies_packaged_artifacts():
    text = (ROOT / "docker/simulator-runtime/Dockerfile").read_text()
    assert "COPY artifacts/simulator/" in text
    assert "xdg-user-dirs" in text


def test_runtime_entrypoint_prefers_packaged_binary_and_persists_user_home():
    text = (ROOT / "docker/simulator-runtime/entrypoint.sh").read_text()
    assert "*-Linux-Shipping" in text
    assert "XDG_CONFIG_HOME" in text
    assert 'log_dir="/artifacts/logs/fsds-simulator"' in text
    assert 'home_dir="${log_dir}/home"' in text
    assert "-nohmd" in text
    assert '"-settings"' in text
    assert '"${settings_path}"' in text
    assert "-settings=${settings_path}" not in text
    assert "reason=simulator_exited" in text
    assert "FSDS_MAP:-/Game/TrainingMap" in text
    assert "nc -z localhost 41451" in text


def test_simulator_builder_can_build_airsim_deps():
    text = (ROOT / "docker/simulator-builder/Dockerfile").read_text()
    assert "cmake" in text
    assert "clang-12" in text
    assert "clang++-12" in text
