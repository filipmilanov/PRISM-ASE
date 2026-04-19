from rcl_interfaces.msg import FloatingPointRange, IntegerRange, ParameterDescriptor, ParameterType
from rcl_interfaces.msg import Parameter as ParameterMsg
from rcl_interfaces.msg import ParameterValue

from prism_adapter_node.schema import unknown_parameter_error, validate_parameter_against_descriptor


def _double_parameter(name: str, value: float) -> ParameterMsg:
    return ParameterMsg(
        name=name,
        value=ParameterValue(type=ParameterType.PARAMETER_DOUBLE, double_value=value),
    )


def test_validate_parameter_rejects_unknown_parameter() -> None:
    error = unknown_parameter_error("lookahead")
    assert error.code == "unknown_parameter"
    assert error.reason == "unknown_parameter: lookahead is not declared"


def test_validate_parameter_rejects_type_mismatch() -> None:
    descriptor = ParameterDescriptor(name="lookahead", type=ParameterType.PARAMETER_DOUBLE)
    parameter = ParameterMsg(
        name="lookahead",
        value=ParameterValue(type=ParameterType.PARAMETER_INTEGER, integer_value=1),
    )

    error = validate_parameter_against_descriptor(parameter, descriptor)

    assert error is not None
    assert error.code == "type_mismatch"
    assert error.reason == "type_mismatch: lookahead expects double, got integer"


def test_validate_parameter_rejects_double_range_underflow() -> None:
    descriptor = ParameterDescriptor(
        name="lookahead",
        type=ParameterType.PARAMETER_DOUBLE,
        floating_point_range=[FloatingPointRange(from_value=0.5, to_value=20.0, step=0.0)],
    )

    error = validate_parameter_against_descriptor(_double_parameter("lookahead", 0.1), descriptor)

    assert error is not None
    assert error.code == "out_of_range"
    assert error.reason == "out_of_range: lookahead must be in [0.5, 20.0]"


def test_validate_parameter_rejects_integer_range_overflow() -> None:
    descriptor = ParameterDescriptor(
        name="count",
        type=ParameterType.PARAMETER_INTEGER,
        integer_range=[IntegerRange(from_value=0, to_value=5, step=0)],
    )
    parameter = ParameterMsg(
        name="count",
        value=ParameterValue(type=ParameterType.PARAMETER_INTEGER, integer_value=7),
    )

    error = validate_parameter_against_descriptor(parameter, descriptor)

    assert error is not None
    assert error.code == "out_of_range"
    assert error.reason == "out_of_range: count must be in [0, 5]"
