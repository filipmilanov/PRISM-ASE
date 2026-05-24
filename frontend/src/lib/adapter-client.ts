import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import {
  callService,
  ServiceCallError,
  ZenohQueryTransport,
  type ZenohQueryTransportOptions,
} from './zenoh-client'

export const PARAMETER_DOUBLE = 3

// Service key expressions - from integration-testbed protocol.json zenoh section
const SERVICE_GET_PARAMETERS =
  '42/prism/adapter/get_parameters/prism_msgs::srv::dds_::GetParameters_/RIHS01_76f7c440a0777c43bb2338c4064215877e85fe0fccfe79f5bca1bc9ff0157f85'
const SERVICE_SET_PARAMETERS =
  '42/prism/adapter/set_parameters/prism_msgs::srv::dds_::SetParameters_/RIHS01_1b223c4b658ab2a59b25529fdf770caf4492761eb6fd92c1645a45dedfa49161'
const SERVICE_DESCRIBE_PARAMETERS =
  '42/prism/adapter/describe_parameters/prism_msgs::srv::dds_::DescribeParameters_/RIHS01_75ecf067effd6bce60eeaa1af126c20e3f6bcdda49a74669e0462692c2c82d60'

export type ParameterValue = {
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
  auth_token: string
  names: string[]
}

export type GetParametersResponse = {
  parameters: Parameter[]
  errors: string[]
}

type SetParametersRequest = {
  auth_token: string
  parameters: Parameter[]
}

export type SetParametersResponse = {
  results: SetParametersResult[]
}

type DescribeParametersRequest = {
  auth_token: string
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

  constructor(
    sessionProvider: () => Session | null,
    transportOptions: ZenohQueryTransportOptions = {},
  ) {
    this.sessionProvider = sessionProvider
    this.transportOptions = transportOptions
  }

  async setParameters(authToken: string, parameters: Parameter[]): Promise<SetParametersResponse> {
    const response = await this.call<SetParametersRequest, SetParametersResponse>(
      SERVICE_SET_PARAMETERS,
      'prism_msgs/SetParameters_Request',
      'prism_msgs/SetParameters_Response',
      {
        auth_token: authToken,
        parameters,
      },
    )
    const failedResults = response.results.filter((r) => !r.successful)

    if (failedResults.length > 0) {
      console.warn('[AdapterClient] setParameters failures', failedResults)

      const reasons = failedResults
        .map((r) => r.reason)
        .filter(Boolean)
        .join(', ')

      throw new Error(reasons || 'set_parameterss failed')
    }
    return response
  }

  async getParameters(authToken: string, names: string[]): Promise<GetParametersResponse> {
    console.info('[AdapterClient] getParameters request', { authToken, names })
    const response = await this.call<GetParametersRequest, GetParametersResponse>(
      SERVICE_GET_PARAMETERS,
      'prism_msgs/GetParameters_Request',
      'prism_msgs/GetParameters_Response',
      {
        auth_token: authToken,
        names,
      },
    )
    console.info('[AdapterClient] getParameters response', response)

    const errors = response.errors?.filter((error) => error.trim() !== '') ?? []

    if (errors.length > 0) {
      throw new Error(errors.join(', '))
    }
    return response
  }

  async describeParameters(
    authToken: string,
    names: string[],
  ): Promise<DescribeParametersResponse> {
    const response = await this.call<DescribeParametersRequest, DescribeParametersResponse>(
      SERVICE_DESCRIBE_PARAMETERS,
      'prism_msgs/DescribeParameters_Request',
      'prism_msgs/DescribeParameters_Response',
      {
        auth_token: authToken,
        names,
      },
    )
    const errors = response.errors?.filter((error) => error.trim() !== '') ?? []

    if (errors.length > 0) {
      throw new Error(errors.join(', '))
    }
    return response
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
