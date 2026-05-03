#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

from rosidl_runtime_py.utilities import get_message


TOPICS = {
    "/fsds/control_command": {
        "rosType": "fs_msgs/ControlCommand",
        "interface": "fs_msgs/msg/ControlCommand",
    }
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate the FSDS gamepad controller Zenoh protocol contract."
    )
    parser.add_argument(
        "--output",
        default="config/contract.fsds.json",
        help="Path to write the generated JSON contract.",
    )
    parser.add_argument(
        "--ros-distro",
        default=os.environ.get("ROS_DISTRO", "kilted"),
        help="ROS distro used to locate generated interface metadata.",
    )
    parser.add_argument(
        "--domain-id",
        type=int,
        default=int(os.environ.get("ROS_DOMAIN_ID", "42")),
        help="ROS domain id to encode into Zenoh key expressions.",
    )
    return parser.parse_args()


def camel_to_snake(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


def normalize_ros_name(name: str) -> str:
    return name.strip("/")


def dds_type_name(interface_identifier: str) -> str:
    package, namespace, name = interface_identifier.split("/")
    return f"{package}::{namespace}::dds_::{name}_"


def description_paths(interface_identifier: str, ros_distro: str) -> list[Path]:
    package, namespace, name = interface_identifier.split("/")
    snake_name = camel_to_snake(name)
    relative = Path(package) / package / namespace / "detail" / f"{snake_name}__description.c"
    candidates: list[Path] = []
    seen: set[Path] = set()
    prefixes = [
        Path(prefix)
        for prefix in os.environ.get("AMENT_PREFIX_PATH", "").split(os.pathsep)
        if prefix
    ]
    prefixes.append(Path(f"/opt/ros/{ros_distro}"))
    for prefix in prefixes:
        candidate = prefix / "include" / relative
        if candidate not in seen:
            seen.add(candidate)
            candidates.append(candidate)
    return candidates


def ensure_message_installed(interface_identifier: str) -> None:
    try:
        get_message(interface_identifier)
    except (AttributeError, ModuleNotFoundError, ValueError) as exc:
        raise RuntimeError(
            f"Required ROS message interface '{interface_identifier}' is not installed."
        ) from exc


def read_type_hash(interface_identifier: str, ros_distro: str) -> str:
    ensure_message_installed(interface_identifier)
    path = next((candidate for candidate in description_paths(interface_identifier, ros_distro) if candidate.exists()), None)
    if path is None:
        searched = ", ".join(str(candidate) for candidate in description_paths(interface_identifier, ros_distro))
        raise RuntimeError(
            f"Generated type description file not found for '{interface_identifier}'. Searched: {searched}"
        )
    content = path.read_text(encoding="utf-8")
    match = re.search(
        r"static rosidl_type_hash_t hash = \{(\d+), \{\s*(.*?)\s*\}\};",
        content,
        re.DOTALL,
    )
    if match is None:
        raise RuntimeError(f"Unable to locate type hash in '{path}'.")
    version = int(match.group(1))
    byte_values = re.findall(r"0x([0-9a-fA-F]{2})", match.group(2))
    if len(byte_values) != 32:
        raise RuntimeError(
            f"Expected 32 hash bytes for '{interface_identifier}', found {len(byte_values)}."
        )
    return f"RIHS{version:02}_{''.join(value.lower() for value in byte_values)}"


def topic_keyexpr(domain_id: int, ros_name: str, interface_identifier: str, ros_distro: str) -> str:
    return "/".join(
        [
            str(domain_id),
            normalize_ros_name(ros_name),
            dds_type_name(interface_identifier),
            read_type_hash(interface_identifier, ros_distro),
        ]
    )


def build_contract(domain_id: int, ros_distro: str) -> dict:
    topics = {}
    for ros_name, topic in TOPICS.items():
        interface = topic["interface"]
        type_hash = read_type_hash(interface, ros_distro)
        dds_name = dds_type_name(interface)
        topics[ros_name] = {
            "rosType": topic["rosType"],
            "schemaName": topic["rosType"],
            "ddsTypeName": dds_name,
            "typeHash": type_hash,
            "zenohKeyExpr": topic_keyexpr(domain_id, ros_name, interface, ros_distro),
        }
    return {
        "rosDomainId": domain_id,
        "topics": topics,
    }


def main() -> int:
    args = parse_args()
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(build_contract(args.domain_id, args.ros_distro), indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
