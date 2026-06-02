"""Essential CLI integration tests - smoke, command registration, delegation, and error propagation."""

import pytest
from click.testing import CliRunner

from fsds_cli import cli


@pytest.fixture
def runner():
    return CliRunner()


def test_cli_help_exits_zero(runner):
    result = runner.invoke(cli.cli, ["--help"])
    assert result.exit_code == 0
    assert "Usage:" in result.output


def test_cli_lists_commands(runner):
    result = runner.invoke(cli.cli, ["--help"])
    assert "up" in result.output
    assert "down" in result.output
    assert "build-images" in result.output
    assert "build-simulator" in result.output
    assert "rebuild-all" in result.output
    assert "pause" in result.output
    assert "resume" in result.output
    assert "restart" in result.output
    assert "load-track" in result.output
    assert "load-random-track" in result.output
    assert "status" in result.output


def test_build_images_command_delegates(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_build") as mock_build:
        result = runner.invoke(cli.cli, ["--profile", "x11", "build-images"])
        assert result.exit_code == 0
        mock_build.assert_called_once_with(profiles=("x11",), env_file=None, no_gpu=False)


def test_profile_option_accepts_headless(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_up") as mock_up:
        result = runner.invoke(cli.cli, ["--profile", "headless", "up", "--no-build"])
        assert result.exit_code == 0
        mock_up.assert_called_once_with(profiles=("headless",), build=False,
                                        ensure_images=False, env_file=None, no_gpu=False)


def test_profile_option_accepts_monitor(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_up") as mock_up:
        result = runner.invoke(cli.cli, ["--profile", "monitor", "up", "--no-build"])
        assert result.exit_code == 0
        mock_up.assert_called_once_with(profiles=("monitor",), build=False,
                                        ensure_images=False, env_file=None, no_gpu=False)


def test_up_defaults_to_missing_image_check_without_forced_build(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_up") as mock_up:
        result = runner.invoke(cli.cli, ["--profile", "x11,gamepad", "up"])
        assert result.exit_code == 0
        mock_up.assert_called_once_with(profiles=("x11", "gamepad"), build=False,
                                        ensure_images=True, env_file=None, no_gpu=False)


def test_up_build_forces_rebuild(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_up") as mock_up:
        result = runner.invoke(cli.cli, ["--profile", "x11", "up", "--build"])
        assert result.exit_code == 0
        mock_up.assert_called_once_with(profiles=("x11",), build=True,
                                        ensure_images=True, env_file=None, no_gpu=False)


def test_up_rejects_build_and_no_build_together(runner):
    result = runner.invoke(cli.cli, ["up", "--build", "--no-build"])
    assert result.exit_code != 0
    assert "--build and --no-build cannot be used together" in result.output


def test_load_track_command_delegates_with_file(runner, tmp_path):
    from unittest import mock
    track = tmp_path / "track.json"
    track.write_text('{"name":"t","x":[0,1],"y":[0,1],"color":[1,2],"centerline":[[0,0],[1,1],[2,0],[0,0]],"start_position":[0,0],"start_orientation":0,"start_finish_line":[[-1,0],[1,0]]}')
    with mock.patch("fsds_cli.control_commands.load_track") as mock_load:
        result = runner.invoke(cli.cli, ["load-track", str(track)])
        assert result.exit_code == 0
        mock_load.assert_called_once_with(str(track))


def test_load_random_track_command_delegates(runner):
    from unittest import mock
    with mock.patch("fsds_cli.control_commands.load_random_track") as mock_load:
        result = runner.invoke(cli.cli, [
            "load-random-track",
            "--length", "350.0",
            "--width", "6.5",
            "--seed", "0",
        ])
        assert result.exit_code == 0
        mock_load.assert_called_once_with(350.0, 0, 6.5)


def test_load_random_track_width_defaults_to_5m(runner):
    from unittest import mock
    with mock.patch("fsds_cli.control_commands.load_random_track") as mock_load:
        result = runner.invoke(cli.cli, ["load-random-track", "--length", "350.0", "--seed", "0"])
        assert result.exit_code == 0
        mock_load.assert_called_once_with(350.0, 0, 5.0)


def test_load_random_track_rejects_width_out_of_range(runner):
    result = runner.invoke(cli.cli, ["load-random-track", "--width", "2.0", "--seed", "0"])
    assert result.exit_code != 0
    assert "2.0 is not in the range" in result.output

    result = runner.invoke(cli.cli, ["load-random-track", "--width", "7.1", "--seed", "0"])
    assert result.exit_code != 0
    assert "7.1 is not in the range" in result.output


def test_bare_ps_uses_discovery(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_ps") as mock_ps:
        result = runner.invoke(cli.cli, ["ps"])
        assert result.exit_code == 0
        mock_ps.assert_called_once_with(profiles=None, env_file=None, no_gpu=False)


def test_explicit_profile_ps_uses_profile(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_ps") as mock_ps:
        result = runner.invoke(cli.cli, ["--profile", "headless", "ps"])
        assert result.exit_code == 0
        mock_ps.assert_called_once_with(profiles=("headless",), env_file=None, no_gpu=False)


def test_bare_down_uses_discovery(runner):
    from unittest import mock
    with mock.patch("fsds_cli.docker_utils.compose_down") as mock_down:
        result = runner.invoke(cli.cli, ["down"])
        assert result.exit_code == 0
        mock_down.assert_called_once_with(profiles=None, env_file=None, no_gpu=False)


def test_main_preserves_called_process_returncode():
    import subprocess
    from unittest import mock

    def fail(*args, **kwargs):
        raise subprocess.CalledProcessError(7, ["docker", "compose"])

    with mock.patch.object(cli, "cli", fail):
        with pytest.raises(SystemExit) as exc:
            cli.main()

    assert exc.value.code == 7
