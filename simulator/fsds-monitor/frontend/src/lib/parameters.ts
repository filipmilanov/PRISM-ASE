/**
 * Parameter catalog and Zenoh service helpers for dv_path_follower tunable parameters.
 */

import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import {
  callService,
  ZenohQueryTransport,
} from './zenoh-client'
import protocol from '@protocol'
import {
  PARAM_TYPE,
  PARAMETER_CATALOG,
  catalogByName,
  type ParamSpec,
  type ParamState,
} from '@shared/parameterCatalog'

// Re-export for consumers that still import from this module
export { PARAMETER_CATALOG, catalogByName, PARAM_TYPE }
export type { ParamSpec, ParamState }

// ---------------------------------------------------------------------------
// Zenoh key expressions from protocol.json
// ---------------------------------------------------------------------------

const KEY_GET_PARAMETERS = protocol.zenoh.services['/dv_path_follower/get_parameters']
const KEY_SET_PARAMETERS = protocol.zenoh.services['/dv_path_follower/set_parameters']

// Wildcard subscription for /parameter_events — works without exact hash
const KEY_PARAMETER_EVENTS = `${protocol.rosDomainId}/parameter_events/**`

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
// Zenoh service types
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

type SetParametersRequest = { parameters: Parameter[] }
type SetParametersResponse = { results: { successful: boolean; reason: string }[] }

type GetParametersRequest = { names: string[] }
type GetParametersResponse = { values: ParameterValue[] }

// ---------------------------------------------------------------------------
// Service helpers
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

export async function fetchAllParameters(
  session: Session,
): Promise<Map<string, ParamState>> {
  const names = PARAMETER_CATALOG.map(p => p.name)
  const cat = catalogByName()

  const response = await callParamService<GetParametersRequest, GetParametersResponse>(
    session,
    KEY_GET_PARAMETERS,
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

export async function setParameter(
  session: Session,
  spec: ParamSpec,
  value: number | boolean,
): Promise<{ successful: boolean; reason: string }> {
  const response = await callParamService<SetParametersRequest, SetParametersResponse>(
    session,
    KEY_SET_PARAMETERS,
    'rcl_interfaces/SetParameters_Request',
    'rcl_interfaces/SetParameters_Response',
    {
      parameters: [{
        name: spec.name,
        value: makeParamValue(spec, value),
      }],
    },
  )
  const r = response.results[0]
  if (!r) return { successful: false, reason: 'no result returned' }
  return { successful: r.successful, reason: r.reason }
}

// ---------------------------------------------------------------------------
// ParameterEvent subscription
// ---------------------------------------------------------------------------

export type ParameterEventHandler = (params: Map<string, ParamState>) => void

export async function subscribeParameterEvents(
  session: Session,
  onEvent: ParameterEventHandler,
): Promise<() => void> {
  const cat = catalogByName()
  const reader = getReader('rcl_interfaces/ParameterEvent')

  const sub = await session.declareSubscriber(KEY_PARAMETER_EVENTS, {
    handler: (sample) => {
      try {
        const payload = sample.payload().toBytes()
        const event = reader.readMessage(payload) as {
          stamp: { sec: number; nanosec: number }
          node: string
          changed_parameters: Parameter[]
        }
        if (!event.changed_parameters || event.changed_parameters.length === 0) return

        const ts = event.stamp.sec + event.stamp.nanosec / 1e9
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

  return () => { sub.undeclare() }
}
