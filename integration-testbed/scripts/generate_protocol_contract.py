#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

from rosidl_runtime_py.utilities import get_message, get_service


STATIC_CONTRACT = {
    "auth_token_field": "auth_token",
    "services": {
        "get_parameters": "/prism/adapter/get_parameters",
        "set_parameters": "/prism/adapter/set_parameters",
        "describe_parameters": "/prism/adapter/describe_parameters",
    },
    "topics": {
        "cones": "/cones",
        "carstate": "/carstate",
        "global_path": "/paths/global_path",
    },
    "cone_enums": {
        "color": {
            "UNKNOWN": 0,
            "YELLOW": 1,
            "BLUE": 2,
            "ORANGE_SMALL": 3,
            "ORANGE_BIG": 4,
        },
        "source": {
            "SENSOR": 0,
            "MANUAL": 1,
            "SYNTHETIC": 2,
        },
    },
    "interfaces": {
        "topics": {
            "cones": "prism_msgs/msg/ConeArray",
            "carstate": "prism_msgs/msg/CarState",
            "global_path": "nav_msgs/msg/Path",
        },
        "services": {
            "get_parameters": "prism_msgs/srv/GetParameters",
            "set_parameters": "prism_msgs/srv/SetParameters",
            "describe_parameters": "prism_msgs/srv/DescribeParameters",
        },
    },
}

PROFILES = {
    "probe": {
        "topics": {
            "test_topic": {
                "ros_name": "/prism/test_topic",
                "interface": "std_msgs/msg/String",
            }
        },
        "services": {
            "test_trigger": {
                "ros_name": "/prism/test_trigger",
                "interface": "std_srvs/srv/Trigger",
            }
        },
    },
    "full": {
        "topics": {
            "cones": {
                "ros_name": STATIC_CONTRACT["topics"]["cones"],
                "interface": "prism_msgs/msg/ConeArray",
            },
            "carstate": {
                "ros_name": STATIC_CONTRACT["topics"]["carstate"],
                "interface": "prism_msgs/msg/CarState",
            },
            "global_path": {
                "ros_name": STATIC_CONTRACT["topics"]["global_path"],
                "interface": "nav_msgs/msg/Path",
            },
        },
        "services": {
            "get_parameters": {
                "ros_name": STATIC_CONTRACT["services"]["get_parameters"],
                "interface": "prism_msgs/srv/GetParameters",
            },
            "set_parameters": {
                "ros_name": STATIC_CONTRACT["services"]["set_parameters"],
                "interface": "prism_msgs/srv/SetParameters",
            },
            "describe_parameters": {
                "ros_name": STATIC_CONTRACT["services"]["describe_parameters"],
                "interface": "prism_msgs/srv/DescribeParameters",
            },
        },
    },
}

DEFAULT_OUTPUTS = {
    "full": "/workspace/contracts/protocol.json",
    "probe": "/workspace/docs/zenoh-protocol-probe.json",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Generate contracts/protocol.json from the ROS interfaces installed "
            "inside the adapter-node image."
        )
    )
    parser.add_argument(
        "--output",
        help=(
            "Path to write the generated JSON artifact to. "
            "Defaults depend on --profile."
        ),
    )
    parser.add_argument(
        "--profile",
        choices=sorted(PROFILES.keys()),
        default="full",
        help="Interface profile to generate. 'probe' uses only the probe interfaces.",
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
    args = parser.parse_args()
    if args.output is None:
        args.output = DEFAULT_OUTPUTS[args.profile]
    return args


def camel_to_snake(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


def normalize_ros_name(name: str) -> str:
    return name.strip("/")


def dds_type_name(interface_identifier: str) -> str:
    package, namespace, name = interface_identifier.split("/")
    return f"{package}::{namespace}::dds_::{name}_"


def description_path(interface_identifier: str, ros_distro: str) -> Path:
    package, namespace, name = interface_identifier.split("/")
    snake_name = camel_to_snake(name)
    return Path(
        f"/opt/ros/{ros_distro}/include/{package}/{package}/{namespace}/detail/"
        f"{snake_name}__description.c"
    )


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

    fallback = description_path(interface_identifier, ros_distro)
    if fallback not in seen:
        candidates.append(fallback)

    return candidates


def ensure_interface_installed(interface_identifier: str) -> None:
    package, namespace, _name = interface_identifier.split("/")
    try:
        if namespace == "msg":
            get_message(interface_identifier)
        elif namespace == "srv":
            get_service(interface_identifier)
        else:
            raise ValueError(f"Unsupported interface namespace in {interface_identifier}")
    except (AttributeError, ModuleNotFoundError, ValueError) as exc:
        raise RuntimeError(
            f"Required ROS interface '{interface_identifier}' is not installed in this image."
        ) from exc


def read_type_hash(interface_identifier: str, ros_distro: str) -> str:
    ensure_interface_installed(interface_identifier)
    candidates = description_paths(interface_identifier, ros_distro)
    path = next((candidate for candidate in candidates if candidate.exists()), None)
    if path is None:
        searched = ", ".join(str(candidate) for candidate in candidates)
        raise RuntimeError(
            "Generated type description file not found for "
            f"'{interface_identifier}'. Searched: {searched}"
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


def build_zenoh_section(profile: str, domain_id: int, ros_distro: str) -> dict:
    profile_config = PROFILES[profile]
    return {
        "topics": {
            topic_name: topic_keyexpr(
                domain_id,
                topic_config["ros_name"],
                topic_config["interface"],
                ros_distro,
            )
            for topic_name, topic_config in profile_config["topics"].items()
        },
        "services": {
            service_name: topic_keyexpr(
                domain_id,
                service_config["ros_name"],
                service_config["interface"],
                ros_distro,
            )
            for service_name, service_config in profile_config["services"].items()
        },
        "reply_keyexpr_rule": "same_as_service_keyexpr",
        "request_framing": {
            "payload": "serialized ROS request body",
            "attachment": (
                "zenoh ext serialization of sequence_number, "
                "source_timestamp, source_gid"
            ),
        },
        "reply_framing": {
            "payload": "serialized ROS response body",
            "attachment": (
                "zenoh ext serialization of sequence_number, "
                "source_timestamp, source_gid"
            ),
        },
    }


def build_contract(profile: str, domain_id: int, ros_distro: str) -> dict:
    if profile == "full":
        contract = dict(STATIC_CONTRACT)
        contract["zenoh"] = build_zenoh_section(
            profile=profile, domain_id=domain_id, ros_distro=ros_distro
        )
        return contract

    return {
        "profile": profile,
        "ros_domain_id": domain_id,
        "interfaces": {
            "topics": {
                topic_name: topic_config["interface"]
                for topic_name, topic_config in PROFILES[profile]["topics"].items()
            },
            "services": {
                service_name: service_config["interface"]
                for service_name, service_config in PROFILES[profile]["services"].items()
            },
        },
        "zenoh": build_zenoh_section(
            profile=profile, domain_id=domain_id, ros_distro=ros_distro
        ),
    }


def main() -> int:
    args = parse_args()
    output_path = Path(args.output)
    contract = build_contract(
        profile=args.profile, domain_id=args.domain_id, ros_distro=args.ros_distro
    )
    output_path.write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {output_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
