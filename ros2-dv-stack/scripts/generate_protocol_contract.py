#!/usr/bin/env python3
"""Generate protocol.json with Zenoh key expressions and type hashes for dv-stack."""

import argparse
import json
import os
from pathlib import Path

ROS_DOMAIN_ID = 42

# Map of short names to ROS interface names
MESSAGE_TYPES = {
    "/fsds/control_command": "fs_msgs/ControlCommand",
    "/fsds/testing_only/odom": "nav_msgs/Odometry",
    "/fsds/prism/testing_only/track": "fs_msgs/Track",
    "/fsds/prism/loaded_track": "std_msgs/String",
    "/fsds/prism/testing_only/extra_info": "fs_msgs/ExtraInfo",
    "/fsds/testing_only/controller_probe": "fs_msgs/ControllerProbe",
    "/dv_path_follower/safety_stop_state": "std_msgs/Bool",
    "/clock": "rosgraph_msgs/Clock",
    "/fsds/prism/status": "std_msgs/String",
    "/parameter_events": "rcl_interfaces/msg/ParameterEvent",
    "/cones": "prism_msgs/msg/ConeArray",
    "/carstate": "prism_msgs/msg/CarState",
    "/fsds/wheel_states": "fs_msgs/WheelStates",
    "/paths/global_path": "nav_msgs/msg/Path",
}

SERVICE_TYPES = {
    "/dv_path_follower/get_raceline": "fs_msgs/srv/GetRaceline",
    "/dv_path_follower/set_raceline": "fs_msgs/srv/SetRaceline",
    "/dv_path_follower/get_safety_stop": "fs_msgs/srv/GetSafetyStop",
    "/dv_path_follower/set_safety_stop": "fs_msgs/srv/SetSafetyStop",
    "/dv_raceline_optimizer/get_status": "fs_msgs/srv/GetRacelineOptimizerStatus",
    "/dv_raceline_optimizer/optimize_raceline": "fs_msgs/srv/OptimizeRaceline",
    "/dv_path_follower/get_parameters": "rcl_interfaces/srv/GetParameters",
    "/dv_path_follower/set_parameters": "rcl_interfaces/srv/SetParameters",
    "/dv_path_follower/describe_parameters": "rcl_interfaces/srv/DescribeParameters",
    "/fsds/prism/pause_simulation": "sim_control/srv/PauseSimulation",
    "/fsds/prism/reset_simulation": "sim_control/srv/ResetSimulation",
    "/fsds/prism/load_track": "sim_control/srv/LoadTrack",
    "/fsds/prism/load_random_track": "sim_control/srv/LoadRandomTrack",
    "/prism/adapter/get_parameters": "prism_msgs/srv/GetParameters",
    "/prism/adapter/set_parameters": "prism_msgs/srv/SetParameters",
    "/prism/adapter/describe_parameters": "prism_msgs/srv/DescribeParameters",
}

# Search paths for type description JSON files (ordered by priority)
SHARE_SEARCH_PATHS = [
    "/opt/fsds/ros_ws/install",
    "/opt/ros/kilted",
    "/opt/ros2-dv-stack/ros2-dv-stack/contracts/type_hashes",
]


def _find_type_hash(interface_name: str, kind_hint: str = "msg") -> str:
    """Look up the RIHS01 hash from a pre-built type description JSON file."""
    parts = interface_name.split("/")
    if len(parts) == 3:
        pkg, kind, name = parts
    elif len(parts) == 2:
        pkg, name = parts
        kind = kind_hint
    else:
        raise ValueError(f"Invalid interface name: {interface_name}")

    # Build the 3-part lookup name for matching type_hashes entries.
    # Type hashes always use the full pkg/kind/Name format.
    lookup_name = f"{pkg}/{kind}/{name}"

    for prefix in SHARE_SEARCH_PATHS:
        # Two possible layouts:
        #   Underlay: <prefix>/share/<pkg>/<kind>/<name>.json
        #   Overlay:  <prefix>/<pkg>/share/<pkg>/<kind>/<name>.json
        candidates = [
            os.path.join(prefix, "share", pkg, kind, f"{name}.json"),
            os.path.join(prefix, pkg, "share", pkg, kind, f"{name}.json"),
        ]
        for json_path in candidates:
            if not os.path.isfile(json_path):
                continue
            with open(json_path) as f:
                data = json.load(f)
            for entry in data.get("type_hashes", []):
                if entry.get("type_name") == lookup_name:
                    return entry["hash_string"]

    raise RuntimeError(
        f"type hash for {lookup_name} not found in {SHARE_SEARCH_PATHS}"
    )


def ros_type_to_dds(ros_type: str, kind: str) -> str:
    parts = ros_type.split("/")
    if len(parts) == 3:
        pkg, type_kind, name = parts
        if type_kind != kind:
            raise ValueError(f"ROS type {ros_type} is not a {kind} interface")
    elif len(parts) == 2:
        pkg, name = parts
    else:
        raise ValueError(f"Invalid ROS type: {ros_type}")
    return f"{pkg}::{kind}::dds_::{name}_"


def build_topic_key_expr(ros_topic: str, ros_type: str, type_hash: str) -> str:
    """Build Zenoh key expression: {domainId}/{topic}/{ddsType}/{hash}"""
    norm = ros_topic.lstrip("/")
    dds_type = ros_type_to_dds(ros_type, "msg")
    return f"{ROS_DOMAIN_ID}/{norm}/{dds_type}/{type_hash}"


def build_service_key_expr(ros_service: str, ros_type: str, type_hash: str) -> str:
    """Build Zenoh service key expression."""
    norm = ros_service.lstrip("/")
    dds_type = ros_type_to_dds(ros_type, "srv")
    return f"{ROS_DOMAIN_ID}/{norm}/{dds_type}/{type_hash}"


def _load_existing(output_path: str) -> dict:
    """Load existing protocol.json to preserve hashes for unavailable interfaces."""
    try:
        with open(output_path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _existing_hash(existing: dict, section: str, path: str) -> str | None:
    """Extract an existing typeHash from a previously generated protocol.json."""
    try:
        return existing["interfaces"][section][path]["typeHash"]
    except (KeyError, TypeError):
        return None


def main():
    parser = argparse.ArgumentParser(description="Generate protocol contracts")
    parser.add_argument("--domain-id", type=int, default=42, help="ROS domain ID")
    parser.add_argument("-o", "--output", default="contracts/protocol.json",
                        help="Output file path")
    args = parser.parse_args()

    global ROS_DOMAIN_ID
    ROS_DOMAIN_ID = args.domain_id

    existing = _load_existing(args.output)

    topics = {}
    for topic, ros_type in MESSAGE_TYPES.items():
        dds_type = ros_type_to_dds(ros_type, "msg")
        try:
            h = _find_type_hash(ros_type, kind_hint="msg")
        except Exception as exc:
            h = _existing_hash(existing, "topics", topic)
            if h is None:
                print(f"SKIP topic {topic}: {exc} (no cached hash)", flush=True)
                continue
            print(f"REUSE topic {topic}: {h} ({exc})", flush=True)
        topics[topic] = {
            "rosType": ros_type,
            "schemaName": ros_type,
            "ddsTypeName": dds_type,
            "typeHash": h,
            "zenohKeyExpr": build_topic_key_expr(topic, ros_type, h),
        }

    services = {}
    for svc, ros_type in SERVICE_TYPES.items():
        dds_type = ros_type_to_dds(ros_type, "srv")
        try:
            h = _find_type_hash(ros_type)
        except Exception as exc:
            h = _existing_hash(existing, "services", svc)
            if h is None:
                print(f"SKIP service {svc}: {exc} (no cached hash)", flush=True)
                continue
            print(f"REUSE service {svc}: {h} ({exc})", flush=True)
        services[svc] = {
            "rosType": ros_type,
            "ddsTypeName": dds_type,
            "typeHash": h,
            "zenohKeyExpr": build_service_key_expr(svc, ros_type, h),
        }

    contract = {
        "rosDomainId": ROS_DOMAIN_ID,
        "zenoh": {
            "topics": {k: v["zenohKeyExpr"] for k, v in topics.items()},
            "services": {k: v["zenohKeyExpr"] for k, v in services.items()},
        },
        "interfaces": {
            "topics": topics,
            "services": services,
        },
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(contract, indent=2) + "\n")

    print(f"Contract written to {output_path}")
    print(f"  Topics: {len(topics)}")
    print(f"  Services: {len(services)}")


if __name__ == "__main__":
    main()
