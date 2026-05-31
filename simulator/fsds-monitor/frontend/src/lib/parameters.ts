/**
 * Parameter catalog and Zenoh service helpers for dv_path_follower tunable parameters.
 */

import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import {
  callService,
  ZenohQueryTransport,
} from './zenoh-client'
import protocol from '../protocol.json'

// ---------------------------------------------------------------------------
// Zenoh key expressions from protocol.json
// ---------------------------------------------------------------------------

const KEY_GET_PARAMETERS = protocol.zenoh.services['/dv_path_follower/get_parameters']
const KEY_SET_PARAMETERS = protocol.zenoh.services['/dv_path_follower/set_parameters']

// Wildcard subscription for /parameter_events — works without exact hash
const KEY_PARAMETER_EVENTS = `${protocol.rosDomainId}/parameter_events/**`

// ---------------------------------------------------------------------------
// Parameter type constants (rcl_interfaces/msg/ParameterValue.type)
// ---------------------------------------------------------------------------

export const PARAM_TYPE = {
  BOOL: 1,
  INTEGER: 2,
  DOUBLE: 3,
  STRING: 4,
} as const

// ---------------------------------------------------------------------------
// Parameter catalog
// ---------------------------------------------------------------------------

export interface ParamSpec {
  name: string
  rosType: 'double' | 'bool' | 'int'
  default: number | boolean
  min: number | null
  max: number | null
  minExclusive: boolean
  maxExclusive: boolean
  /** Cross-parameter: this param's max must be <= the value of maxCrossParam */
  maxCrossParam?: string
  /** Cross-parameter: this param's min must be >= the value of minCrossParam */
  minCrossParam?: string
  description: string
}

export interface ParamState {
  value: number | boolean
  updatedAt: number | null  // epoch seconds
}

export const PARAMETER_CATALOG: ParamSpec[] = [
  { name: 'target_speed_mps', rosType: 'double', default: 3.0, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Target vehicle speed (m/s)' },
  { name: 'ld_velocity_ratio', rosType: 'double', default: 2.4, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Lookahead gain for velocity' },
  { name: 'ld_lateral_error_ratio', rosType: 'double', default: 3.6, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Lookahead gain for lateral error' },
  { name: 'ld_curvature_ratio', rosType: 'double', default: 120.0, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Lookahead gain for curvature' },
  { name: 'long_ld_lateral_error_threshold', rosType: 'double', default: 0.5, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Threshold for long lookahead' },
  { name: 'min_lookahead_distance', rosType: 'double', default: 4.35, min: 0, max: null, minExclusive: false, maxExclusive: false, maxCrossParam: 'max_lookahead_distance', description: 'Minimum lookahead (m)' },
  { name: 'max_lookahead_distance', rosType: 'double', default: 15.0, min: null, max: null, minExclusive: false, maxExclusive: false, minCrossParam: 'min_lookahead_distance', description: 'Maximum lookahead (m)' },
  { name: 'converged_steer_rad', rosType: 'double', default: 0.1, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Steering convergence threshold (rad)' },
  { name: 'prediction_ds', rosType: 'double', default: 0.3, min: 0, max: null, minExclusive: true, maxExclusive: false, description: 'Step size for trajectory prediction (m)' },
  { name: 'prediction_distance_length', rosType: 'double', default: 21.0, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'How far ahead to predict (m)' },
  { name: 'curvature_calculation_distance', rosType: 'double', default: 4.0, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Distance for curvature estimation (m)' },
  { name: 'enable_path_smoothing', rosType: 'bool', default: false, min: null, max: null, minExclusive: false, maxExclusive: false, description: 'Toggle moving-average path filter' },
  { name: 'path_filter_moving_ave_num', rosType: 'int', default: 25, min: 1, max: null, minExclusive: false, maxExclusive: false, description: 'Window size for path smoothing' },
  { name: 'control_rate_hz', rosType: 'double', default: 50.0, min: 0, max: null, minExclusive: true, maxExclusive: false, description: 'Control loop frequency (Hz)' },
  { name: 'max_steer_rad', rosType: 'double', default: 0.6, min: 0, max: null, minExclusive: true, maxExclusive: false, description: 'Max steering angle (rad)' },
  { name: 'max_steer_rate_rad_per_s', rosType: 'double', default: 3.0, min: 0, max: 10.0, minExclusive: true, maxExclusive: false, description: 'Slew rate limit (rad/s)' },
  { name: 'max_throttle', rosType: 'double', default: 0.35, min: 0, max: 1.0, minExclusive: false, maxExclusive: false, description: 'Max throttle command' },
  { name: 'max_brake', rosType: 'double', default: 1.0, min: 0, max: 1.0, minExclusive: false, maxExclusive: false, description: 'Max brake command' },
  { name: 'throttle_kp', rosType: 'double', default: 0.30, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Throttle PI proportional gain' },
  { name: 'throttle_ki', rosType: 'double', default: 0.10, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Throttle PI integral gain' },
  { name: 'brake_kp', rosType: 'double', default: 0.50, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Brake PI proportional gain' },
  { name: 'brake_ki', rosType: 'double', default: 0.10, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Brake PI integral gain' },
  { name: 'i_max', rosType: 'double', default: 1.0, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Integral windup limit' },
  { name: 'brake_deadband', rosType: 'double', default: 0.20, min: 0, max: null, minExclusive: false, maxExclusive: false, description: 'Brake deadband' },
  { name: 'odom_timeout_sec', rosType: 'double', default: 0.5, min: 0, max: null, minExclusive: true, maxExclusive: false, description: 'Odom timeout before safe-stop (s)' },
]

export function catalogByName(): Map<string, ParamSpec> {
  const m = new Map<string, ParamSpec>()
  for (const p of PARAMETER_CATALOG) m.set(p.name, p)
  return m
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
