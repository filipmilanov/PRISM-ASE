import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import {
  callService,
  ServiceCallError,
  ZenohQueryTransport,
  type ZenohQueryTransportOptions,
} from './zenoh-client'
import { PARAM_TYPE } from '../constants'

const VELOCITY_PARAMETER = 'velocity_desired'

export type ServiceKeyExpressions = {
  getParameters: string
  setParameters: string
  describeParameters: string
}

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

export type Parameter = {
  name: string
  value: ParameterValue
}

export type SetParametersResult = {
  successful: boolean
  reason: string
}

type FloatingPointRange = {
  from_value: number
  to_value: number
}

export type ParameterDescriptor = {
  name: string
  read_only: boolean
  floating_point_range?: FloatingPointRange[]
}

type GetParametersRequest = {
  names: string[]
}

export type GetParametersResponse = {
  parameters: Parameter[]
  errors: string[]
}

type SetParametersRequest = {
  parameters: Parameter[]
}

export type SetParametersResponse = {
  results: SetParametersResult[]
}

type DescribeParametersRequest = {
  names: string[]
}

export type DescribeParametersResponse = {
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
  private keyExprs: ServiceKeyExpressions

  constructor(
    sessionProvider: () => Session | null,
    keyExprs: ServiceKeyExpressions,
    transportOptions: ZenohQueryTransportOptions = {},
  ) {
    this.sessionProvider = sessionProvider
    this.keyExprs = keyExprs
    this.transportOptions = transportOptions
  }

  async readVelocityControl(): Promise<VelocityControlState> {
    const [describe, current] = await Promise.all([this.describeVelocity(), this.getVelocity()])
    return {
      currentValue: current,
      minValue: describe.minValue,
      maxValue: describe.maxValue,
    }
  }

  async setVelocity(value: number): Promise<SetParametersResult> {
    const response = await this.call<SetParametersRequest, SetParametersResponse>(
      this.keyExprs.setParameters,
      'prism_msgs/SetParameters_Request',
      'prism_msgs/SetParameters_Response',
      {
        parameters: [
          {
            name: VELOCITY_PARAMETER,
            value: {
              type: PARAM_TYPE.DOUBLE,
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
    return result
  }

  private async getVelocity(): Promise<number | null> {
    const response = await this.call<GetParametersRequest, GetParametersResponse>(
      this.keyExprs.getParameters,
      'prism_msgs/GetParameters_Request',
      'prism_msgs/GetParameters_Response',
      {
        names: [VELOCITY_PARAMETER],
      },
    )
    const error = response.errors[0]
    if (error) {
      throw new Error(error)
    }
    const parameter = response.parameters[0]
    if (!parameter || parameter.value.type !== PARAM_TYPE.DOUBLE) {
      return null
    }
    return parameter.value.double_value ?? null
  }

  private async describeVelocity(): Promise<{ minValue: number | null; maxValue: number | null }> {
    const response = await this.call<DescribeParametersRequest, DescribeParametersResponse>(
      this.keyExprs.describeParameters,
      'prism_msgs/DescribeParameters_Request',
      'prism_msgs/DescribeParameters_Response',
      {
        names: [VELOCITY_PARAMETER],
      },
    )
    const errors = response.errors?.filter((error) => error.trim() !== '') ?? []

    if (errors.length > 0) {
      throw new Error(errors.join(', '))
    }
    const range = response.descriptors[0]?.floating_point_range?.[0]
    return {
      minValue: range?.from_value ?? null,
      maxValue: range?.to_value ?? null,
    }
  }

  private async call<Req, Resp>(
    keyExpr: string,
    requestType: string,
    responseType: string,
    request: Req,
  ): Promise<Resp> {
    console.info('[AdapterClient] callService start', {
      keyExpr,
      requestType,
      responseType,
      request,
    })

    const session = this.sessionProvider()
    console.info('[AdapterClient] session exists:', Boolean(session))
    if (!session) {
      throw new Error('Zenoh session is not connected')
    }
    const transport = new ZenohQueryTransport(session, this.transportOptions)
    try {
      const response = await callService(
        transport,
        keyExpr,
        getWriter(requestType),
        getReader(responseType),
        request,
      )

      console.info('[AdapterClient] callService success', {
        keyExpr,
        response,
      })

      if (!response || typeof response !== 'object') {
        throw new Error('Invalid response from adapter')
      }

      return response as Resp
    } catch (error) {
      console.error('[AdapterClient] callService failed', {
        keyExpr,
        error,
      })

      if (error instanceof ServiceCallError) {
        throw new Error(error.message)
      }

      throw error
    }
  }
}
