// Zenoh Protocol Types based on integration-testbed

export interface ProtocolContract {
  auth_token_field: string
  services: {
    get_parameters: string
    set_parameters: string
    describe_parameters: string
  }
  zenoh: {
    services: {
      get_parameters: string
      set_parameters: string
      describe_parameters: string
    }
  }
}

export interface ParameterValue {
  type: number
  bool_value?: boolean
  integer_value?: number
  double_value?: number
  string_value?: string
  byte_array_value?: number[]
  bool_array_value?: boolean[]
  integer_array_value?: number[]
  double_array_value?: number[]
  string_array_value?: string[]
}

export interface Parameter {
  name: string
  value: ParameterValue
}

export interface FloatingPointRange {
  from_value: number
  to_value: number
}

export interface ParameterDescriptor {
  name: string
  read_only: boolean
  floating_point_range?: FloatingPointRange[]
}

export interface GetParametersRequest {
  auth_token: string
  names: string[]
}

export interface GetParametersResponse {
  values: ParameterValue[]
}

export interface SetParametersRequest {
  auth_token: string
  parameters: Parameter[]
}

export interface SetParametersResult {
  successful: boolean
  reason: string
}

export interface SetParametersResponse {
  results: SetParametersResult[]
}

export interface DescribeParametersRequest {
  auth_token: string
  names: string[]
}

export interface DescribeParametersResponse {
  descriptors: ParameterDescriptor[]
}

export const PARAMETER_TYPE = {
  BOOL: 1,
  INTEGER: 2,
  DOUBLE: 3,
  STRING: 4,
  BYTE_ARRAY: 5,
  BOOL_ARRAY: 6,
  INTEGER_ARRAY: 7,
  DOUBLE_ARRAY: 8,
  STRING_ARRAY: 9,
} as const

export const VELOCITY_PARAMETER = 'velocity_desired'
