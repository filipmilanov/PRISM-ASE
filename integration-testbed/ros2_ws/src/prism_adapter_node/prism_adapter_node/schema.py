from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass

from rcl_interfaces.msg import Parameter as ParameterMsg
from rcl_interfaces.msg import ParameterDescriptor, ParameterType, ParameterValue


NOT_DECLARED_RE = re.compile(r"parameter .* not declared", re.IGNORECASE)
TYPE_LABELS = {
    ParameterType.PARAMETER_NOT_SET: "not_set",
    ParameterType.PARAMETER_BOOL: "bool",
    ParameterType.PARAMETER_INTEGER: "integer",
    ParameterType.PARAMETER_DOUBLE: "double",
    ParameterType.PARAMETER_STRING: "string",
    ParameterType.PARAMETER_BYTE_ARRAY: "byte_array",
    ParameterType.PARAMETER_BOOL_ARRAY: "bool_array",
    ParameterType.PARAMETER_INTEGER_ARRAY: "integer_array",
    ParameterType.PARAMETER_DOUBLE_ARRAY: "double_array",
    ParameterType.PARAMETER_STRING_ARRAY: "string_array",
}


@dataclass(frozen=True)
class SchemaError:
    code: str
    reason: str


@dataclass
class CachedDescriptor:
    descriptor: ParameterDescriptor
    fetched_at: float


def build_reason(code: str, detail: str | None = None) -> str:
    if not detail:
        return code
    return f"{code}: {detail}"


def backend_unavailable_error() -> SchemaError:
    return SchemaError(code="backend_unavailable", reason="backend_unavailable")


def unauthorized_error() -> SchemaError:
    return SchemaError(code="unauthorized", reason="unauthorized")


def unknown_parameter_error(name: str) -> SchemaError:
    return SchemaError(
        code="unknown_parameter",
        reason=build_reason("unknown_parameter", f"{name} is not declared"),
    )


def read_only_error(name: str) -> SchemaError:
    return SchemaError(
        code="read_only",
        reason=build_reason("read_only", f"{name} is read_only"),
    )


def type_mismatch_error(name: str, expected: int, actual: int) -> SchemaError:
    return SchemaError(
        code="type_mismatch",
        reason=build_reason(
            "type_mismatch",
            f"{name} expects {TYPE_LABELS.get(expected, str(expected))}, got "
            f"{TYPE_LABELS.get(actual, str(actual))}",
        ),
    )


def out_of_range_error(name: str, lower: float | int, upper: float | int) -> SchemaError:
    return SchemaError(
        code="out_of_range",
        reason=build_reason("out_of_range", f"{name} must be in [{lower}, {upper}]"),
    )


def default_parameter(name: str) -> ParameterMsg:
    parameter = ParameterMsg()
    parameter.name = name
    parameter.value = ParameterValue(type=ParameterType.PARAMETER_NOT_SET)
    return parameter


def default_descriptor(name: str) -> ParameterDescriptor:
    descriptor = ParameterDescriptor()
    descriptor.name = name
    return descriptor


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


def validate_parameter_against_descriptor(
    parameter: ParameterMsg, descriptor: ParameterDescriptor | None
) -> SchemaError | None:
    if descriptor is None:
        return unknown_parameter_error(parameter.name)

    if descriptor.read_only:
        return read_only_error(parameter.name)

    if parameter.value.type != descriptor.type:
        return type_mismatch_error(parameter.name, descriptor.type, parameter.value.type)

    value = parameter_value_to_python(parameter.value)
    if parameter.value.type == ParameterType.PARAMETER_INTEGER and descriptor.integer_range:
        int_range = descriptor.integer_range[0]
        if value < int_range.from_value or value > int_range.to_value:
            return out_of_range_error(parameter.name, int_range.from_value, int_range.to_value)

    if parameter.value.type == ParameterType.PARAMETER_DOUBLE and descriptor.floating_point_range:
        float_range = descriptor.floating_point_range[0]
        if value < float_range.from_value or value > float_range.to_value:
            return out_of_range_error(parameter.name, float_range.from_value, float_range.to_value)

    return None


class DescriptorCache:
    def __init__(
        self,
        parameter_client,
        *,
        ttl_seconds: float = 60.0,
        fetch_timeout_sec: float = 0.5,
        clock=time.monotonic,
    ) -> None:
        self._parameter_client = parameter_client
        self._ttl_seconds = ttl_seconds
        self._fetch_timeout_sec = fetch_timeout_sec
        self._clock = clock
        self._cache: dict[str, CachedDescriptor] = {}

    def describe(self, names: list[str]) -> tuple[list[ParameterDescriptor], list[str]]:
        descriptors: list[ParameterDescriptor] = []
        errors: list[str] = []
        for name in names:
            descriptor, error = self._get_descriptor(name)
            descriptors.append(descriptor if descriptor is not None else default_descriptor(name))
            errors.append("" if error is None else error.reason)
        return descriptors, errors

    def validate_parameters(self, parameters: list[ParameterMsg]) -> list[SchemaError | None]:
        results: list[SchemaError | None] = []
        for parameter in parameters:
            descriptor, error = self._get_descriptor(parameter.name)
            if error is not None:
                results.append(error)
                continue
            results.append(validate_parameter_against_descriptor(parameter, descriptor))
        return results

    def refresh_name(self, name: str) -> None:
        self._cache.pop(name, None)
        self._fetch_descriptor(name)

    def refresh_all_on_recovery(self) -> None:
        names = list(self._cache.keys())
        self._cache.clear()
        for name in names:
            self._fetch_descriptor(name)

    def note_backend_set_result(self, name: str, reason: str) -> None:
        if NOT_DECLARED_RE.search(reason):
            self.refresh_name(name)

    def backend_ready(self) -> bool:
        if not self._parameter_client.wait_for_services(timeout_sec=self._fetch_timeout_sec):
            return False
        try:
            response = self._wait_for_response(
                self._parameter_client.describe_parameters(["lookahead"]),
                self._fetch_timeout_sec,
            )
        except RuntimeError:
            return False
        return len(response.descriptors) == 1

    def _get_descriptor(self, name: str) -> tuple[ParameterDescriptor | None, SchemaError | None]:
        cached = self._cache.get(name)
        if cached is not None and self._clock() - cached.fetched_at < self._ttl_seconds:
            return cached.descriptor, None
        return self._fetch_descriptor(name)

    def _fetch_descriptor(self, name: str) -> tuple[ParameterDescriptor | None, SchemaError | None]:
        if not self._parameter_client.wait_for_services(timeout_sec=self._fetch_timeout_sec):
            return None, backend_unavailable_error()

        try:
            response = self._wait_for_response(
                self._parameter_client.describe_parameters([name]),
                self._fetch_timeout_sec,
            )
        except RuntimeError as exc:
            if NOT_DECLARED_RE.search(str(exc)):
                self._cache.pop(name, None)
                return None, unknown_parameter_error(name)
            return None, backend_unavailable_error()

        if len(response.descriptors) != 1:
            self._cache.pop(name, None)
            return None, unknown_parameter_error(name)

        descriptor = response.descriptors[0]
        if descriptor.name == "" and descriptor.type == ParameterType.PARAMETER_NOT_SET:
            self._cache.pop(name, None)
            return None, unknown_parameter_error(name)

        if descriptor.name == "":
            descriptor.name = name

        self._cache[name] = CachedDescriptor(descriptor=descriptor, fetched_at=self._clock())
        return descriptor, None

    @staticmethod
    def _wait_for_response(future, timeout_sec: float):
        completed = threading.Event()
        future.add_done_callback(lambda _: completed.set())
        if not completed.wait(timeout_sec):
            raise RuntimeError("descriptor request timed out")
        exception = future.exception()
        if exception is not None:
            raise RuntimeError(str(exception))
        return future.result()
