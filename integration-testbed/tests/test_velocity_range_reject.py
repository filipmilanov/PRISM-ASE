from __future__ import annotations

from statistics import mean

from tests.helpers import decode_json_lines, protocol_topic, wait_for_zenoh_cli


WINDOW_SIZE = 30


def sample_carstate(count: int) -> list[dict]:
    subscribe = wait_for_zenoh_cli(
        "subscribe",
        "--topic",
        protocol_topic("carstate"),
        "--count",
        str(count),
        timeout=60,
    )
    messages = decode_json_lines(subscribe.stdout)
    assert len(messages) == count
    return messages  # type: ignore[return-value]


def stamp_nanoseconds(stamp: dict) -> float:
    return stamp.get("nanosec", stamp.get("nsec", 0))


def observed_speed_window(messages: list[dict]) -> float:
    speeds: list[float] = []
    for previous, current in zip(messages, messages[1:]):
        prev_stamp = previous["header"]["stamp"]
        curr_stamp = current["header"]["stamp"]
        dt = (
            (curr_stamp["sec"] - prev_stamp["sec"])
            + (stamp_nanoseconds(curr_stamp) - stamp_nanoseconds(prev_stamp)) / 1_000_000_000.0
        )
        assert dt > 0

        prev_pos = previous["pose"]["position"]
        curr_pos = current["pose"]["position"]
        chord = (
            ((curr_pos["x"] - prev_pos["x"]) ** 2) + ((curr_pos["y"] - prev_pos["y"]) ** 2)
        ) ** 0.5
        speeds.append(chord / dt)

    centered = speeds[:WINDOW_SIZE]
    assert len(centered) == WINDOW_SIZE
    return mean(centered)


def test_velocity_range_reject() -> None:
    baseline_messages = sample_carstate(WINDOW_SIZE + 1)
    baseline_speed = observed_speed_window(baseline_messages)

    set_param = wait_for_zenoh_cli(
        "set-param",
        "velocity_desired",
        "999.0",
        expected_returncodes=(1,),
    )
    result = decode_json_lines(set_param.stdout)
    assert len(result) == 1
    rejection = result[0]
    assert rejection["ok"] is False
    assert rejection["op"] == "set-param"
    assert rejection["name"] == "velocity_desired"
    assert rejection["reason_code"] == "out_of_range"
    assert "velocity_desired" in rejection["reason"]
    assert "[0.0, 30.0]" in rejection["reason"]

    post_messages = sample_carstate(WINDOW_SIZE + 1)
    post_speed = observed_speed_window(post_messages)

    ratio = post_speed / baseline_speed
    assert 0.9 <= ratio <= 1.1
