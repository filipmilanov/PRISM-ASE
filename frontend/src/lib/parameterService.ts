/**
 * Parameter service helpers for dv_path_follower tunable parameters.
 * Uses Zenoh RPC (query) to call GetParameters / SetParameters services
 * and subscribes to ParameterEvent messages for live updates.
 */

import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'
import { NANOSECONDS_PER_SECOND } from '../constants'
import {
  PARAM_TYPE,
  PARAMETER_CATALOG,
  PARAMETER_GROUPS,
  catalogByName,
  type ParamSpec,
  type ParamState,
  type ParamGroup,
} from './parameterCatalog'

// Re-export for consumers
export { PARAMETER_CATALOG, PARAMETER_GROUPS, catalogByName, PARAM_TYPE }
export type { ParamSpec, ParamState, ParamGroup }

// ---------------------------------------------------------------------------
// Key expressions type
// ---------------------------------------------------------------------------

export type ParameterServiceKeyExpressions = {
  getParameters: string
  setParameters: string
  parameterEvents: string
}

// ---------------------------------------------------------------------------
// Client-side validation
// ---------------------------------------------------------------------------

export function validateParam(
  spec: ParamSpec,
  value: number | boolean,
  currentValues: Map<string, number | boolean>,
): string | null {
  if (spec.rosType === 'bool') {
    if (typeof value !== 'boolean') return `${spec.name} must be a boolean`
    return null
  }

  const num = Number(value)
  if (isNaN(num)) return `${spec.name} must be a number`

  if (spec.rosType === 'int' && !Number.isInteger(num)) {
    return `${spec.name} must be an integer`
  }

  let lo = spec.min
  let hi = spec.max
  const loEx = spec.minExclusive
  const hiEx = spec.maxExclusive

  // Resolve cross-parameter bounds from current values
  if (spec.minCrossParam) {
    const v = currentValues.get(spec.minCrossParam)
    if (v !== undefined) lo = Number(v)
  }
  if (spec.maxCrossParam) {
    const v = currentValues.get(spec.maxCrossParam)
    if (v !== undefined) hi = Number(v)
  }

  if (lo !== null) {
    if (loEx && num <= lo) return `${spec.name} must be > ${lo}`
    if (!loEx && num < lo) return `${spec.name} must be >= ${lo}`
  }
  if (hi !== null) {
    if (hiEx && num >= hi) return `${spec.name} must be < ${hi}`
    if (!hiEx && num > hi) return `${spec.name} must be <= ${hi}`
  }

  return null
}

// ---------------------------------------------------------------------------
// Zenoh service types (rcl_interfaces)
// ---------------------------------------------------------------------------

type ParameterValue = {
  type: number
  bool_value: boolean
  integer_value: number
  double_value: number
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

type GetParametersRequest = { names: string[] }
type GetParametersResponse = { values: ParameterValue[] }

type SetParametersRequest = { parameters: Parameter[] }
type SetParametersResponse = { results: SetParamResult[] }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function paramTypeFor(spec: ParamSpec): number {
  if (spec.rosType === 'bool') return PARAM_TYPE.BOOL
  if (spec.rosType === 'int') return PARAM_TYPE.INTEGER
  return PARAM_TYPE.DOUBLE
}

function makeParamValue(spec: ParamSpec, value: number | boolean): ParameterValue {
  return {
    type: paramTypeFor(spec),
    bool_value: spec.rosType === 'bool' ? (value as boolean) : false,
    integer_value: spec.rosType === 'int' ? (value as number) : 0,
    double_value: spec.rosType === 'double' ? (value as number) : 0.0,
    string_value: '',
    byte_array_value: [],
    bool_array_value: [],
    integer_array_value: [],
    double_array_value: [],
    string_array_value: [],
  }
}

function extractParamValue(pv: ParameterValue, spec: ParamSpec): number | boolean {
  if (spec.rosType === 'bool') return pv.bool_value
  if (spec.rosType === 'int') return pv.integer_value
  return pv.double_value
}

async function callParamService<Req, Resp>(
  session: Session,
  keyExpr: string,
  reqType: string,
  respType: string,
  request: Req,
): Promise<Resp> {
  const transport = new ZenohQueryTransport(session)
  return await callService(transport, keyExpr, getWriter(reqType), getReader(respType), request)
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function fetchAllParameters(
  session: Session,
  keyExprs: ParameterServiceKeyExpressions,
): Promise<Map<string, ParamState>> {
  const names = PARAMETER_CATALOG.map((p) => p.name)
  const cat = catalogByName()

  const response = await callParamService<GetParametersRequest, GetParametersResponse>(
    session,
    keyExprs.getParameters,
    'rcl_interfaces/GetParameters_Request',
    'rcl_interfaces/GetParameters_Response',
    { names },
  )

  const result = new Map<string, ParamState>()
  const now = Date.now() / 1000
  for (let i = 0; i < names.length; i++) {
    const spec = cat.get(names[i])
    if (!spec || !response.values[i]) continue
    result.set(names[i], {
      value: extractParamValue(response.values[i], spec),
      updatedAt: now,
    })
  }
  return result
}

export type SetParamResult = { successful: boolean; reason: string }

export type ParamEdit = { spec: ParamSpec; value: number | boolean }

export async function setParameter(
  session: Session,
  keyExprs: ParameterServiceKeyExpressions,
  spec: ParamSpec,
  value: number | boolean,
): Promise<SetParamResult> {
  const response = await callParamService<SetParametersRequest, SetParametersResponse>(
    session,
    keyExprs.setParameters,
    'rcl_interfaces/SetParameters_Request',
    'rcl_interfaces/SetParameters_Response',
    {
      parameters: [
        {
          name: spec.name,
          value: makeParamValue(spec, value),
        },
      ],
    },
  )
  const r = response.results[0]
  if (!r) return { successful: false, reason: 'no result returned' }
  return { successful: r.successful, reason: r.reason }
}

export async function setParameters(
  session: Session,
  keyExprs: ParameterServiceKeyExpressions,
  edits: ParamEdit[],
): Promise<SetParamResult[]> {
  const response = await callParamService<SetParametersRequest, SetParametersResponse>(
    session,
    keyExprs.setParameters,
    'rcl_interfaces/SetParameters_Request',
    'rcl_interfaces/SetParameters_Response',
    {
      parameters: edits.map((e) => ({
        name: e.spec.name,
        value: makeParamValue(e.spec, e.value),
      })),
    },
  )
  return response.results.map((r) => ({ successful: r.successful, reason: r.reason }))
}

// ---------------------------------------------------------------------------
// ParameterEvent subscription
// ---------------------------------------------------------------------------

export type ParameterEventHandler = (params: Map<string, ParamState>) => void

export async function subscribeParameterEvents(
  session: Session,
  parameterEventsKeyExpr: string,
  onEvent: ParameterEventHandler,
): Promise<() => void> {
  const cat = catalogByName()
  const reader = getReader('rcl_interfaces/ParameterEvent')

  const sub = await session.declareSubscriber(parameterEventsKeyExpr, {
    handler: (sample) => {
      try {
        const payload = sample.payload().toBytes()
        const event = reader.readMessage(payload) as {
          stamp: { sec: number; nanosec: number }
          node: string
          changed_parameters: Parameter[]
        }
        if (!event.changed_parameters || event.changed_parameters.length === 0) return

        const ts = event.stamp.sec + event.stamp.nanosec / NANOSECONDS_PER_SECOND
        const updates = new Map<string, ParamState>()
        for (const p of event.changed_parameters) {
          const spec = cat.get(p.name)
          if (!spec) continue
          updates.set(p.name, {
            value: extractParamValue(p.value, spec),
            updatedAt: ts,
          })
        }
        if (updates.size > 0) onEvent(updates)
      } catch {
        // Ignore deserialization errors on non-matching events
      }
    },
  })

  return () => {
    sub.undeclare()
  }
}
