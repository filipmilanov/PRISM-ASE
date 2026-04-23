import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import {
  callService,
  ServiceCallError,
  ZenohQueryTransport,
  type ZenohQueryTransportOptions,
} from './zenoh-client'

const PARAMETER_DOUBLE = 3
const VELOCITY_PARAMETER = 'velocity_desired'

// Service key expressions - from integration-testbed protocol.json zenoh section
const SERVICE_GET_PARAMETERS =
  '42/prism/adapter/get_parameters/prism_msgs::srv::dds_::GetParameters_/RIHS01_76f7c440a0777c43bb2338c4064215877e85fe0fccfe79f5bca1bc9ff0157f85'
const SERVICE_SET_PARAMETERS =
  '42/prism/adapter/set_parameters/prism_msgs::srv::dds_::SetParameters_/RIHS01_1b223c4b658ab2a59b25529fdf770caf4492761eb6fd92c1645a45dedfa49161'
const SERVICE_DESCRIBE_PARAMETERS =
  '42/prism/adapter/describe_parameters/prism_msgs::srv::dds_::DescribeParameters_/RIHS01_75ecf067effd6bce60eeaa1af126c20e3f6bcdda49a74669e0462692c2c82d60'

type ParameterValue = {
  type: number
  bool_value: boolean
  integer_value: number
  double_value?: number
  string_value: string
  byte_array_value: number[]
  bool_array_value: boolean[]
  integer_array_value: number[]
  double_array_value: number[]
  string_array_value: string[]
}

type Parameter = {
  name: string
  value: ParameterValue
}

type SetParametersResult = {
  successful: boolean
  reason: string
}

type FloatingPointRange = {
  from_value: number
  to_value: number
}

type ParameterDescriptor = {
  name: string
  read_only: boolean
  floating_point_range?: FloatingPointRange[]
}

type GetParametersRequest = {
  auth_token: string
  names: string[]
}

type GetParametersResponse = {
  parameters: Parameter[]
  errors: string[]
}

type SetParametersRequest = {
  auth_token: string
  parameters: Parameter[]
}

type SetParametersResponse = {
  results: SetParametersResult[]
}

type DescribeParametersRequest = {
  auth_token: string
  names: string[]
}

type DescribeParametersResponse = {
  descriptors: ParameterDescriptor[]
  errors: string[]
}

export type VelocityControlState = {
  currentValue: number | null
  minValue: number | null
  maxValue: number | null
}

export class AdapterClient {
  private sessionProvider: () => Session | null
  private transportOptions: ZenohQueryTransportOptions

  constructor(
    sessionProvider: () => Session | null,
    transportOptions: ZenohQueryTransportOptions = {},
  ) {
    this.sessionProvider = sessionProvider
    this.transportOptions = transportOptions
  }

  async readVelocityControl(authToken: string): Promise<VelocityControlState> {
    const [describe, current] = await Promise.all([
      this.describeVelocity(authToken),
      this.getVelocity(authToken),
    ])
    return {
      currentValue: current,
      minValue: describe.minValue,
      maxValue: describe.maxValue,
    }
  }

  async setVelocity(authToken: string, value: number): Promise<SetParametersResult> {
    console.info(`[adapter-client] setVelocity(${value}) → ${VELOCITY_PARAMETER}`)
    const response = await this.call<SetParametersRequest, SetParametersResponse>(
      SERVICE_SET_PARAMETERS,
      'prism_msgs/SetParameters_Request',
      'prism_msgs/SetParameters_Response',
      {
        auth_token: authToken,
        parameters: [
          {
            name: VELOCITY_PARAMETER,
            value: {
              type: PARAMETER_DOUBLE,
              bool_value: false,
              integer_value: 0,
              double_value: value,
              string_value: '',
              byte_array_value: [],
              bool_array_value: [],
              integer_array_value: [],
              double_array_value: [],
              string_array_value: [],
            },
          },
        ],
      },
    )
    const result = response.results[0]
    if (!result) {
      throw new Error('set_parameters returned no result for velocity_desired')
    }
    console.info(
      `[adapter-client] setVelocity result:`,
      `successful=${result.successful}, reason="${result.reason || 'none'}"`,
    )
    return result
  }

  private async getVelocity(authToken: string): Promise<number | null> {
    console.info(`[adapter-client] getVelocity() → ${VELOCITY_PARAMETER}`)
    const response = await this.call<GetParametersRequest, GetParametersResponse>(
      SERVICE_GET_PARAMETERS,
      'prism_msgs/GetParameters_Request',
      'prism_msgs/GetParameters_Response',
      {
        auth_token: authToken,
        names: [VELOCITY_PARAMETER],
      },
    )
    const error = response.errors[0]
    if (error) {
      throw new Error(error)
    }
    const parameter = response.parameters[0]
    if (!parameter || parameter.value.type !== PARAMETER_DOUBLE) {
      return null
    }
    const value = parameter.value.double_value ?? null
    console.info(`[adapter-client] getVelocity result: ${value} m/s`)
    return value
  }

  private async describeVelocity(
    authToken: string,
  ): Promise<{ minValue: number | null; maxValue: number | null }> {
    console.info(`[adapter-client] describeVelocity() → ${VELOCITY_PARAMETER}`)
    const response = await this.call<DescribeParametersRequest, DescribeParametersResponse>(
      SERVICE_DESCRIBE_PARAMETERS,
      'prism_msgs/DescribeParameters_Request',
      'prism_msgs/DescribeParameters_Response',
      {
        auth_token: authToken,
        names: [VELOCITY_PARAMETER],
      },
    )
    const error = response.errors[0]
    if (error) {
      throw new Error(error)
    }
    const descriptor = response.descriptors[0]
    const range = descriptor?.floating_point_range?.[0]
    const minValue = range?.from_value ?? null
    const maxValue = range?.to_value ?? null
    console.info(`[adapter-client] describeVelocity result: range [${minValue}, ${maxValue}]`)
    return {
      minValue,
      maxValue,
    }
  }

  private async call<Req, Resp>(
    keyExpr: string,
    requestType: string,
    responseType: string,
    request: Req,
  ): Promise<Resp> {
    const session = this.sessionProvider()
    if (!session) {
      throw new Error('Zenoh session is not connected')
    }
    const transport = new ZenohQueryTransport(session, this.transportOptions)
    try {
      return await callService(
        transport,
        keyExpr,
        getWriter(requestType),
        getReader(responseType),
        request,
      )
    } catch (error) {
      if (error instanceof ServiceCallError) {
        throw new Error(error.message)
      }
      throw error
    }
  }
}
