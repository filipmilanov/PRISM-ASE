from __future__ import annotations

from pathlib import Path
import traceback

import rclpy
from rclpy.node import Node
from fs_msgs.srv import GetRacelineOptimizerStatus, OptimizeRaceline

from .optimizer import (
    DEFAULT_OBJECTIVE,
    SUPPORTED_OBJECTIVES,
    RacelineOptimizationError,
    load_json_schema,
    load_vehicle_config,
    optimize_track_json,
)


class RacelineOptimizerNode(Node):
    def __init__(self) -> None:
        super().__init__("dv_raceline_optimizer")
        self.declare_parameter("vehicle_config_path", "/opt/dv/config/fsds_vehicle.yaml")
        self.declare_parameter("track_schema_path", "/opt/dv/schemas/track.schema.json")
        self.declare_parameter("raceline_schema_path", "/opt/dv/schemas/raceline.schema.json")

        self._available = False
        self._reason = ""
        self._vehicle_config = None
        self._track_schema = None
        self._raceline_schema = None
        self._load_runtime_config()

        self._optimize_srv = self.create_service(
            OptimizeRaceline, "~/optimize_raceline", self._handle_optimize
        )
        self._status_srv = self.create_service(
            GetRacelineOptimizerStatus, "~/get_status", self._handle_status
        )
        self.get_logger().info(
            f"raceline optimizer ready: available={self._available} reason={self._reason!r}"
        )

    def _load_runtime_config(self) -> None:
        try:
            vehicle_config_path = Path(self.get_parameter("vehicle_config_path").value)
            track_schema_path = Path(self.get_parameter("track_schema_path").value)
            raceline_schema_path = Path(self.get_parameter("raceline_schema_path").value)
            self._vehicle_config = load_vehicle_config(vehicle_config_path)
            self._track_schema = load_json_schema(track_schema_path)
            self._raceline_schema = load_json_schema(raceline_schema_path)
            self._available = True
            self._reason = ""
        except Exception as exc:
            self._available = False
            self._reason = str(exc)

    def _handle_status(self, request, response):
        del request
        response.available = self._available
        response.reason = self._reason
        response.supported_objectives = list(SUPPORTED_OBJECTIVES) if self._available else []
        response.default_objective = DEFAULT_OBJECTIVE
        response.vehicle_config_hash = (
            self._vehicle_config.hash if self._vehicle_config is not None else ""
        )
        return response

    def _handle_optimize(self, request, response):
        if not self._available:
            response.successful = False
            response.reason = self._reason or "optimizer unavailable"
            return response
        try:
            raceline_json, segment_json = optimize_track_json(
                request.track_json,
                request.objective or DEFAULT_OBJECTIVE,
                self._vehicle_config,
                self._track_schema,
                self._raceline_schema,
            )
            response.successful = True
            response.reason = ""
            response.raceline_json = raceline_json
            response.segment_overrides_json = segment_json
        except RacelineOptimizationError as exc:
            response.successful = False
            response.reason = str(exc)
        except Exception as exc:
            self.get_logger().error(
                f"unexpected raceline optimization failure: {exc}\n{traceback.format_exc()}"
            )
            response.successful = False
            response.reason = f"unexpected optimizer failure: {exc}"
        return response


def main(args=None) -> None:
    rclpy.init(args=args)
    node = RacelineOptimizerNode()
    try:
        rclpy.spin(node)
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
