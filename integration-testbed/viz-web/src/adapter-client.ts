import { getReader, getWriter } from "../../zenoh-cli/src/cdr.ts";
import type { ProtocolContract } from "../../zenoh-cli/src/contract.ts";
import {
  callService,
  ServiceCallError,
  ZenohQueryTransport,
  type ZenohQueryTransportOptions,
} from "../../zenoh-cli/src/zenoh-client.ts";
import type { Session } from "@eclipse-zenoh/zenoh-ts";

const PARAMETER_DOUBLE = 3;
const VELOCITY_PARAMETER = "velocity_desired";

type ParameterValue = {
  type: number;
  bool_value: boolean;
  integer_value: number;
  double_value?: number;
  string_value: string;
  byte_array_value: number[];
  bool_array_value: boolean[];
  integer_array_value: number[];
  double_array_value: number[];
  string_array_value: string[];
};

type Parameter = {
  name: string;
  value: ParameterValue;
};

type SetParametersResult = {
  successful: boolean;
  reason: string;
};

type FloatingPointRange = {
  from_value: number;
  to_value: number;
};

type ParameterDescriptor = {
  name: string;
  read_only: boolean;
  floating_point_range?: FloatingPointRange[];
};

type GetParametersRequest = {
  auth_token: string;
  names: string[];
};

type GetParametersResponse = {
  parameters: Parameter[];
  errors: string[];
};

type SetParametersRequest = {
  auth_token: string;
  parameters: Parameter[];
};

type SetParametersResponse = {
  results: SetParametersResult[];
};

type DescribeParametersRequest = {
  auth_token: string;
  names: string[];
};

type DescribeParametersResponse = {
  descriptors: ParameterDescriptor[];
  errors: string[];
};

export type VelocityControlState = {
  currentValue: number | null;
  minValue: number | null;
  maxValue: number | null;
};

export class AdapterClient {
  constructor(
    private readonly sessionProvider: () => Session | null,
    private readonly contract: ProtocolContract,
    private readonly transportOptions: ZenohQueryTransportOptions = {},
  ) {}

  async readVelocityControl(authToken: string): Promise<VelocityControlState> {
    const [describe, current] = await Promise.all([
      this.describeVelocity(authToken),
      this.getVelocity(authToken),
    ]);
    return {
      currentValue: current,
      minValue: describe.minValue,
      maxValue: describe.maxValue,
    };
  }

  async setVelocity(authToken: string, value: number): Promise<SetParametersResult> {
    const response = await this.call<SetParametersRequest, SetParametersResponse>(
      "set_parameters",
      "prism_msgs/SetParameters_Request",
      "prism_msgs/SetParameters_Response",
      withAuthToken<SetParametersRequest>(this.contract.auth_token_field, authToken, {
        parameters: [{
          name: VELOCITY_PARAMETER,
          value: {
            type: PARAMETER_DOUBLE,
            bool_value: false,
            integer_value: 0,
            double_value: value,
            string_value: "",
            byte_array_value: [],
            bool_array_value: [],
            integer_array_value: [],
            double_array_value: [],
            string_array_value: [],
          },
        }],
      }),
    );
    const result = response.results[0];
    if (!result) {
      throw new Error("set_parameters returned no result for velocity_desired");
    }
    return result;
  }

  private async getVelocity(authToken: string): Promise<number | null> {
    const response = await this.call<GetParametersRequest, GetParametersResponse>(
      "get_parameters",
      "prism_msgs/GetParameters_Request",
      "prism_msgs/GetParameters_Response",
      withAuthToken<GetParametersRequest>(this.contract.auth_token_field, authToken, {
        names: [VELOCITY_PARAMETER],
      }),
    );
    const error = response.errors[0];
    if (error) {
      throw new Error(error);
    }
    const parameter = response.parameters[0];
    if (!parameter || parameter.value.type !== PARAMETER_DOUBLE) {
      return null;
    }
    return parameter.value.double_value ?? null;
  }

  private async describeVelocity(
    authToken: string,
  ): Promise<{ minValue: number | null; maxValue: number | null }> {
    const response = await this.call<DescribeParametersRequest, DescribeParametersResponse>(
      "describe_parameters",
      "prism_msgs/DescribeParameters_Request",
      "prism_msgs/DescribeParameters_Response",
      withAuthToken<DescribeParametersRequest>(this.contract.auth_token_field, authToken, {
        names: [VELOCITY_PARAMETER],
      }),
    );
    const error = response.errors[0];
    if (error) {
      throw new Error(error);
    }
    const descriptor = response.descriptors[0];
    const range = descriptor?.floating_point_range?.[0];
    return {
      minValue: range?.from_value ?? null,
      maxValue: range?.to_value ?? null,
    };
  }

  private async call<Req, Resp>(
    serviceName: keyof ProtocolContract["zenoh"]["services"],
    requestType: string,
    responseType: string,
    request: Req,
  ): Promise<Resp> {
    const session = this.sessionProvider();
    if (!session) {
      throw new Error("Zenoh session is not connected");
    }
    const keyExpr = this.contract.zenoh.services[serviceName];
    if (!keyExpr) {
      throw new Error(`protocol contract missing zenoh service '${serviceName}'`);
    }
    const transport = new ZenohQueryTransport(session, this.transportOptions);
    try {
      return await callService(
        transport,
        keyExpr,
        getWriter(requestType),
        getReader(responseType),
        request,
      );
    } catch (error) {
      if (error instanceof ServiceCallError) {
        throw new Error(error.message);
      }
      throw error;
    }
  }
}

function withAuthToken<T extends { auth_token: string }>(
  authTokenField: string,
  authToken: string,
  payload: Omit<T, "auth_token">,
): T {
  return {
    ...payload,
    [authTokenField]: authToken,
  } as T;
}
