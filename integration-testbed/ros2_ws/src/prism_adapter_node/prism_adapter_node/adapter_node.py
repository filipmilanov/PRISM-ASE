from __future__ import annotations

import os
import threading

import rclpy
from nav_msgs.msg import Path as PathMsg
from prism_msgs.msg import CarState, ConeArray
from prism_msgs.srv import DescribeParameters, GetParameters, SetParameters
from rcl_interfaces.msg import Parameter as ParameterMsg
from rcl_interfaces.msg import ParameterType, ParameterValue, SetParametersResult
from rclpy.callback_groups import ReentrantCallbackGroup
from rclpy.executors import MultiThreadedExecutor
from rclpy.parameter import Parameter
from rclpy.parameter_client import AsyncParameterClient
from rclpy.qos import qos_profile_sensor_data

from prism_adapter_node.contract import load_contract
from prism_adapter_node.schema import (
    DescriptorCache,
    default_descriptor,
    default_parameter,
    unauthorized_error,
)


class AdapterNode:
    def __init__(self) -> None:
        self.node = rclpy.create_node("prism_adapter_node")
        self._callback_group = ReentrantCallbackGroup()
        self._contract = load_contract()
        self._api_key = os.environ.get("PRISM_API_KEY", "")
        self._parameter_client = AsyncParameterClient(
            self.node,
            "/pure_pursuit_controller",
            callback_group=self._callback_group,
        )
        self._schema = DescriptorCache(self._parameter_client)
        self._backend_ready = False

        self._latest_cones: ConeArray | None = None
        self._latest_carstate: CarState | None = None
        self._latest_global_path: PathMsg | None = None
        self._seen_topics: set[str] = set()

        topic_names = self._contract["topics"]
        service_names = self._contract["services"]

        self.node.create_subscription(
            ConeArray,
            topic_names["cones"],
            self._cache_cones,
            qos_profile_sensor_data,
            callback_group=self._callback_group,
        )
        self.node.create_subscription(
            CarState,
            topic_names["carstate"],
            self._cache_carstate,
            qos_profile_sensor_data,
            callback_group=self._callback_group,
        )
        self.node.create_subscription(
            PathMsg,
            topic_names["global_path"],
            self._cache_global_path,
            qos_profile_sensor_data,
            callback_group=self._callback_group,
        )

        self.node.create_service(
            GetParameters,
            service_names["get_parameters"],
            self._handle_get_parameters,
            callback_group=self._callback_group,
        )
        self.node.create_service(
            SetParameters,
            service_names["set_parameters"],
            self._handle_set_parameters,
            callback_group=self._callback_group,
        )
        self.node.create_service(
            DescribeParameters,
            service_names["describe_parameters"],
            self._handle_describe_parameters,
            callback_group=self._callback_group,
        )

        self._backend_monitor_timer = self.node.create_timer(
            1.0,
            self._monitor_backend,
            callback_group=self._callback_group,
        )

    def destroy_node(self) -> None:
        if self._backend_monitor_timer is not None:
            self._backend_monitor_timer.cancel()
            self.node.destroy_timer(self._backend_monitor_timer)
            self._backend_monitor_timer = None
        self.node.destroy_node()

    def _cache_cones(self, message: ConeArray) -> None:
        self._latest_cones = message
        self._note_topic_seen(self._contract["topics"]["cones"])

    def _cache_carstate(self, message: CarState) -> None:
        self._latest_carstate = message
        self._note_topic_seen(self._contract["topics"]["carstate"])

    def _cache_global_path(self, message: PathMsg) -> None:
        self._latest_global_path = message
        self._note_topic_seen(self._contract["topics"]["global_path"])

    def _note_topic_seen(self, topic_name: str) -> None:
        if topic_name in self._seen_topics:
            return
        self._seen_topics.add(topic_name)
        self.node.get_logger().info(f"observed first sample on {topic_name}")

    def _monitor_backend(self) -> None:
        healthy_now = self._schema.backend_ready()
        if healthy_now and not self._backend_ready:
            self._schema.refresh_all_on_recovery()
        self._backend_ready = healthy_now

    def _authorized(self, auth_token: str) -> bool:
        if self._api_key == "":
            return True
        return auth_token == self._api_key

    def _handle_get_parameters(self, request, response):
        if not self._authorized(request.auth_token):
            error = unauthorized_error().reason
            response.parameters = [default_parameter(name) for name in request.names]
            response.errors = [error for _ in request.names]
            return response

        descriptors, descriptor_errors = self._schema.describe(list(request.names))
        results: list[ParameterMsg] = []
        errors: list[str] = []
        readable_names: list[str] = []
        readable_indices: list[int] = []

        for index, name in enumerate(request.names):
            if descriptor_errors[index] != "":
                results.append(default_parameter(name))
                errors.append(descriptor_errors[index])
                continue
            results.append(default_parameter(name))
            errors.append("")
            readable_names.append(name)
            readable_indices.append(index)

        if readable_names:
            try:
                backend_response = self._wait_for_response(
                    self._parameter_client.get_parameters(readable_names),
                    timeout_sec=0.5,
                )
            except RuntimeError:
                for index in readable_indices:
                    results[index] = default_parameter(request.names[index])
                    errors[index] = "backend_unavailable"
                return response_with_get(response, results, errors)

            for index, parameter_value in zip(readable_indices, backend_response.values, strict=True):
                results[index] = ParameterMsg(name=request.names[index], value=parameter_value)

        return response_with_get(response, results, errors)

    def _handle_describe_parameters(self, request, response):
        if not self._authorized(request.auth_token):
            error = unauthorized_error().reason
            response.descriptors = [default_descriptor(name) for name in request.names]
            response.errors = [error for _ in request.names]
            return response

        descriptors, errors = self._schema.describe(list(request.names))
        response.descriptors = descriptors
        response.errors = errors
        return response

    def _handle_set_parameters(self, request, response):
        if not self._authorized(request.auth_token):
            response.results = [
                SetParametersResult(successful=False, reason=unauthorized_error().reason)
                for _ in request.parameters
            ]
            return response

        validation_errors = self._schema.validate_parameters(list(request.parameters))
        results: list[SetParametersResult] = []
        for parameter_msg, validation_error in zip(request.parameters, validation_errors, strict=True):
            if validation_error is not None:
                results.append(
                    SetParametersResult(successful=False, reason=validation_error.reason)
                )
                continue

            try:
                backend_response = self._wait_for_response(
                    self._parameter_client.set_parameters(
                        [parameter_from_message(parameter_msg)]
                    ),
                    timeout_sec=0.5,
                )
            except RuntimeError:
                results.append(
                    SetParametersResult(successful=False, reason="backend_unavailable")
                )
                continue

            backend_result = backend_response.results[0]
            self._schema.note_backend_set_result(parameter_msg.name, backend_result.reason)
            results.append(backend_result)

        response.results = results
        return response

    @staticmethod
    def _wait_for_response(future, *, timeout_sec: float):
        completed = threading.Event()
        future.add_done_callback(lambda _: completed.set())
        if not completed.wait(timeout_sec):
            raise RuntimeError("service call timed out")
        exception = future.exception()
        if exception is not None:
            raise RuntimeError(str(exception))
        return future.result()


def response_with_get(response, parameters: list[ParameterMsg], errors: list[str]):
    response.parameters = parameters
    response.errors = errors
    return response


def parameter_from_message(parameter_msg: ParameterMsg) -> Parameter:
    return Parameter(
        name=parameter_msg.name,
        type_=parameter_type_from_message(parameter_msg.value.type),
        value=parameter_value_to_python(parameter_msg.value),
    )


def parameter_value_to_python(value: ParameterValue):
    if value.type == ParameterType.PARAMETER_BOOL:
        return value.bool_value
    if value.type == ParameterType.PARAMETER_INTEGER:
        return value.integer_value
    if value.type == ParameterType.PARAMETER_DOUBLE:
        return value.double_value
    if value.type == ParameterType.PARAMETER_STRING:
        return value.string_value
    if value.type == ParameterType.PARAMETER_BYTE_ARRAY:
        return list(value.byte_array_value)
    if value.type == ParameterType.PARAMETER_BOOL_ARRAY:
        return list(value.bool_array_value)
    if value.type == ParameterType.PARAMETER_INTEGER_ARRAY:
        return list(value.integer_array_value)
    if value.type == ParameterType.PARAMETER_DOUBLE_ARRAY:
        return list(value.double_array_value)
    if value.type == ParameterType.PARAMETER_STRING_ARRAY:
        return list(value.string_array_value)
    return None


def parameter_type_from_message(parameter_type: int) -> Parameter.Type:
    mapping = {
        ParameterType.PARAMETER_BOOL: Parameter.Type.BOOL,
        ParameterType.PARAMETER_INTEGER: Parameter.Type.INTEGER,
        ParameterType.PARAMETER_DOUBLE: Parameter.Type.DOUBLE,
        ParameterType.PARAMETER_STRING: Parameter.Type.STRING,
        ParameterType.PARAMETER_BYTE_ARRAY: Parameter.Type.BYTE_ARRAY,
        ParameterType.PARAMETER_BOOL_ARRAY: Parameter.Type.BOOL_ARRAY,
        ParameterType.PARAMETER_INTEGER_ARRAY: Parameter.Type.INTEGER_ARRAY,
        ParameterType.PARAMETER_DOUBLE_ARRAY: Parameter.Type.DOUBLE_ARRAY,
        ParameterType.PARAMETER_STRING_ARRAY: Parameter.Type.STRING_ARRAY,
    }
    if parameter_type not in mapping:
        raise ValueError(f"Unsupported parameter type: {parameter_type}")
    return mapping[parameter_type]


def main(args: list[str] | None = None) -> None:
    rclpy.init(args=args)
    adapter = AdapterNode()
    executor = MultiThreadedExecutor(num_threads=4)
    executor.add_node(adapter.node)
    try:
        executor.spin()
    finally:
        executor.shutdown()
        adapter.destroy_node()
        rclpy.shutdown()
