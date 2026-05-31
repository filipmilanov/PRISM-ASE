"""Unit tests for docker_utils.py."""

import json
import os
from unittest import mock

import pytest

from fsds_cli import docker_utils


def _completed(stdout=""):
    return mock.Mock(stdout=stdout, stderr="", returncode=0)


def _container(
    name,
    *,
    project="fsds-headless",
    service="fsds-control",
    working_dir="/repo/simulator/fsds/compose",
    config_files="/repo/simulator/fsds/compose/docker-compose.yml,/repo/simulator/fsds/compose/docker-compose.headless.yml",
    env_file="/repo/simulator/fsds/compose/env/headless.env",
):
    return {
        "Name": f"/{name}",
        "Config": {
            "Image": f"fsds/{service}:local",
            "Labels": {
                "com.docker.compose.project": project,
                "com.docker.compose.service": service,
                "com.docker.compose.project.working_dir": working_dir,
                "com.docker.compose.project.config_files": config_files,
                "com.docker.compose.project.environment_file": env_file,
            },
        },
        "State": {"Status": "running", "Health": {"Status": "healthy"}},
    }


class TestComposeDir:
    def test_compose_dir_from_env_var(self):
        with mock.patch.object(docker_utils.Path, "is_dir", return_value=True):
            with mock.patch.dict(
                os.environ, {"FSDS_COMPOSE_DIR": "/custom/path"}, clear=True
            ):
                result = docker_utils._compose_dir()
                assert str(result) == "/custom/path"

    def test_compose_dir_default(self):
        with mock.patch.object(docker_utils.Path, "is_dir", return_value=True):
            with mock.patch.dict(os.environ, {}, clear=True):
                result = docker_utils._compose_dir()
                assert "fsds/compose" in str(result)

class TestDockerComposeCmd:
    def test_includes_base_file(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                    cmd = docker_utils._docker_compose_cmd(
                        docker_utils.Path("/fake"), ("default",)
                    )
        assert "-f" in cmd
        assert "docker-compose.yml" in str(cmd)

    def test_headless_includes_headless_yml(self):
        compose_dir = docker_utils.Path("/fake/compose")
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
            with mock.patch.object(docker_utils.Path, "exists", return_value=True):
                cmd = docker_utils._docker_compose_cmd(compose_dir, ("headless",))
        assert any("docker-compose.headless.yml" in str(a) for a in cmd)

    def test_headless_no_gpu_adds_nogpu(self):
        compose_dir = docker_utils.Path("/fake/compose")
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=False):
            with mock.patch.object(docker_utils.Path, "exists", return_value=True):
                cmd = docker_utils._docker_compose_cmd(compose_dir, ("headless",))
        assert any("docker-compose.headless-nogpu.yml" in str(a) for a in cmd)

    def test_includes_profile(self):
        compose_dir = docker_utils.Path("/fake/compose")
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                cmd = docker_utils._docker_compose_cmd(compose_dir, ("bridge",))
        assert "--profile" in cmd
        assert "bridge" in cmd

    def test_monitor_profile_has_no_overlay(self):
        compose_dir = docker_utils.Path("/fake/compose")
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                cmd = docker_utils._docker_compose_cmd(compose_dir, ("monitor",))
        assert "--profile" in cmd
        assert "monitor" in cmd
        assert not any("docker-compose.monitor.yml" in str(a) for a in cmd)

    def test_bridge_profile_includes_bridge_overlay(self):
        compose_dir = docker_utils.Path("/fake/compose")
        with mock.patch.object(docker_utils.Path, "exists", return_value=True):
            cmd = docker_utils._docker_compose_cmd(compose_dir, ("bridge",))
        assert any("docker-compose.bridge.yml" in str(a) for a in cmd)

class TestComposeUp:
    def test_includes_env_file_once(self):
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
            with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                    with mock.patch.object(docker_utils, "_missing_images", return_value=()):
                        docker_utils.compose_up(profiles=("default",), build=False,
                                                env_file="test.env")
        args = mock_sub.run.call_args[0][0]
        env_count = sum(1 for a in args if "env-file" in str(a))
        assert env_count == 1, f"--env-file should appear once, got {env_count}"

    def test_includes_build_flag(self):
        with mock.patch.object(docker_utils, "compose_build") as mock_build:
            with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                    with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                        docker_utils.compose_up(profiles=("default",), build=True)
        mock_build.assert_called_once()
        args = mock_sub.run.call_args[0][0]
        assert "up" in args
        assert "-d" in args
        assert "--build" not in args

    def test_default_up_does_not_build_when_images_exist(self):
        with mock.patch.object(docker_utils, "compose_build") as mock_build:
            with mock.patch.object(docker_utils, "_build_gamepad_images") as mock_gamepad_build:
                with mock.patch.object(docker_utils, "_missing_images", return_value=()):
                    with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                        with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                                docker_utils.compose_up(profiles=("x11", "gamepad"), build=False)

        mock_build.assert_not_called()
        mock_gamepad_build.assert_not_called()
        args = mock_sub.run.call_args[0][0]
        assert args[-2:] == ["up", "-d"]

    def test_default_up_builds_missing_main_images(self):
        with mock.patch.object(docker_utils, "compose_build") as mock_build:
            with mock.patch.object(docker_utils, "_build_gamepad_images") as mock_gamepad_build:
                with mock.patch.object(
                    docker_utils,
                    "_missing_images",
                    return_value=("fsds/ros-bridge:local",),
                ):
                    with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                        with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                                docker_utils.compose_up(profiles=("x11", "gamepad"), build=False)

        mock_build.assert_called_once_with(("x11",), env_file=None, no_gpu=False)
        mock_gamepad_build.assert_not_called()
        assert mock_sub.run.call_args[0][0][-2:] == ["up", "-d"]

    def test_default_up_builds_missing_gamepad_images(self):
        with mock.patch.object(docker_utils, "compose_build") as mock_build:
            with mock.patch.object(docker_utils, "_build_gamepad_images") as mock_gamepad_build:
                with mock.patch.object(
                    docker_utils,
                    "_missing_images",
                    return_value=("fsds/gamepad-controller:local",),
                ):
                    with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                        with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                                docker_utils.compose_up(profiles=("x11", "gamepad"), build=False)

        mock_build.assert_not_called()
        mock_gamepad_build.assert_called_once()
        assert mock_sub.run.call_args[0][0][-2:] == ["up", "-d"]

    def test_monitor_missing_image_uses_main_build_script(self):
        with mock.patch.object(docker_utils, "compose_build") as mock_build:
            with mock.patch.object(docker_utils, "_build_gamepad_images") as mock_gamepad_build:
                with mock.patch.object(
                    docker_utils,
                    "_missing_images",
                    return_value=("fsds/monitor:local",),
                ):
                    with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
                        with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                            with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                                docker_utils.compose_up(profiles=("monitor",), build=False)

        mock_build.assert_called_once_with(("monitor",), env_file=None, no_gpu=False)
        mock_gamepad_build.assert_not_called()
        assert mock_sub.run.call_args[0][0][-2:] == ["up", "-d"]


class TestComposeDown:
    def test_includes_v_flag(self):
        with mock.patch.object(docker_utils, "_has_nvidia_gpu", return_value=True):
            with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                    docker_utils.compose_down(profiles=("default",))
        args = mock_sub.run.call_args[0][0]
        assert "down" in args
        assert "-v" in args

    def test_x11_prepares_xauthority_env(self, tmp_path):
        xauth = tmp_path / ".Xauthority"
        xauth.write_text("")
        env = {"DISPLAY": ":1", "XAUTHORITY": str(xauth), "HOME": str(tmp_path)}
        with mock.patch.dict(os.environ, env, clear=True):
            with mock.patch.object(docker_utils, "subprocess") as mock_sub:
                with mock.patch.object(docker_utils.Path, "exists", return_value=False):
                    with mock.patch.object(docker_utils, "_missing_images", return_value=()):
                        docker_utils.compose_up(profiles=("x11",), build=False)
            args = mock_sub.run.call_args[0][0]
            assert os.environ["FSDS_XAUTHORITY"] == str(xauth)
        assert "--profile" in args
        assert "x11" in args

    def test_bare_down_discovers_and_stops_running_projects(self):
        inspect_payload = json.dumps([
            _container("fsds-headless-fsds-control-1"),
            _container("fsds-headless-fsds-bridge-1", service="fsds-bridge"),
        ])
        with mock.patch.object(docker_utils, "_compose_dir", return_value=docker_utils.Path("/repo/simulator/fsds/compose")):
            with mock.patch.object(
                docker_utils.subprocess,
                "run",
                side_effect=[_completed("abc\ndef\n"), _completed(inspect_payload), _completed()],
            ) as mock_run:
                docker_utils.compose_down(profiles=None)

        down_args = mock_run.call_args_list[-1][0][0]
        assert down_args[:2] == ["docker", "compose"]
        assert "--env-file=/repo/simulator/fsds/compose/env/headless.env" in down_args
        assert "--profile" in down_args
        assert "headless" in down_args
        assert "-p" in down_args
        assert "fsds-headless" in down_args
        assert down_args[-2:] == ["down", "-v"]
        assert mock_run.call_args_list[-1][1]["cwd"] == "/repo/simulator/fsds/compose"

    def test_bare_down_no_projects_prints_message(self, capsys):
        with mock.patch.object(docker_utils, "_compose_dir", return_value=docker_utils.Path("/repo/simulator/fsds/compose")):
            with mock.patch.object(docker_utils.subprocess, "run", return_value=_completed("")):
                docker_utils.compose_down(profiles=None)

        assert "No running FSDS stacks found" in capsys.readouterr().out


class TestComposePs:
    def test_bare_ps_prints_discovered_projects(self, capsys):
        inspect_payload = json.dumps([
            _container("fsds-headless-fsds-control-1"),
            _container("fsds-headless-fsds-bridge-1", service="fsds-bridge"),
        ])
        with mock.patch.object(docker_utils, "_compose_dir", return_value=docker_utils.Path("/repo/simulator/fsds/compose")):
            with mock.patch.object(
                docker_utils.subprocess,
                "run",
                side_effect=[_completed("abc\ndef\n"), _completed(inspect_payload)],
            ):
                docker_utils.compose_ps(profiles=None)

        out = capsys.readouterr().out
        assert "fsds-headless" in out
        assert "fsds-control" in out
        assert "fsds-headless-fsds-bridge-1" in out

class TestBuildCommands:
    def test_compose_build_runs_build_images_script(self):
        with mock.patch.object(docker_utils, "subprocess") as mock_sub:
            with mock.patch.object(docker_utils.Path, "is_file", return_value=True):
                docker_utils.compose_build(profiles=("default",))
        args = mock_sub.run.call_args[0][0]
        assert "build_images.sh" in str(args[0])

    def test_rebuild_all_builds_simulator_before_images(self):
        calls = []

        def build_simulator():
            calls.append("simulator")

        def compose_build(**kwargs):
            calls.append(("images", kwargs))

        with mock.patch.object(docker_utils, "build_simulator", build_simulator):
            with mock.patch.object(docker_utils, "compose_build", compose_build):
                docker_utils.rebuild_all(profiles=("x11",), env_file="x.env", no_gpu=False)

        assert calls == [
            "simulator",
            ("images", {"profiles": ("x11",), "env_file": "x.env", "no_gpu": False}),
        ]

class TestHasNvidiaGpu:
    def test_env_var_overrides_detection(self):
        with mock.patch.dict(os.environ, {"FSDS_HEADLESS_NOGPU": "1"}, clear=True):
            assert docker_utils._has_nvidia_gpu() is False

    def test_no_nvidia_smi_returns_false(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with mock.patch("shutil.which", return_value=None):
                assert docker_utils._has_nvidia_gpu() is False
