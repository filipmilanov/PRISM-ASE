import Ajv from 'ajv'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'
import type { SegmentOverrides } from '../components/three-d-visualization/SegmentParamPanel'
import type { TrackSegment } from '../components/three-d-visualization/trackSegments'
import segmentOverrideSchema from '../../../ros2-dv-stack/schemas/segment-overrides.schema.json'

const SEGMENT_OVERRIDES_PARAM = 'segment_overrides_json'

export const SAFE_SEGMENT_PARAM_NAMES = [
  'target_speed_mps',
  'ld_velocity_ratio',
  'ld_lateral_error_ratio',
  'ld_curvature_ratio',
  'throttle_kp',
  'throttle_ki',
  'brake_kp',
  'brake_ki',
  'max_throttle',
  'max_brake',
  'max_steer_rad',
] as const

export const SAFE_SEGMENT_PARAM_SET = new Set<string>(SAFE_SEGMENT_PARAM_NAMES)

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
type SetParametersResponse = { results: { successful: boolean; reason: string }[] }

export type SegmentOverrideDocumentSegment = {
  s0: number
  s1: number
  name: string
  parameters: Record<string, number>
}

export type ParsedSegmentOverrides = {
  segments: SegmentOverrideDocumentSegment[]
  overrides: Record<string, SegmentOverrides>
}

const ajv = new Ajv({ allErrors: true, jsonPointers: true })
const validateSegmentOverrideSchema = ajv.compile(segmentOverrideSchema)

function formatSchemaErrors(): string {
  return (validateSegmentOverrideSchema.errors ?? [])
    .map((error) => {
      const path = error.dataPath || 'segment_overrides_json'
      return `${path} ${error.message ?? 'is invalid'}`
    })
    .join('; ')
}

export function validateSegmentOverrideDocument(value: unknown): SegmentOverrideDocumentSegment[] {
  if (!validateSegmentOverrideSchema(value)) {
    throw new Error(`segment_overrides_json does not match schema: ${formatSchemaErrors()}`)
  }

  const valueAsSegments = value as SegmentOverrideDocumentSegment[]
  const segments: SegmentOverrideDocumentSegment[] = []
  const names = new Set<string>()

  for (const segment of valueAsSegments) {
    const { s0, s1, name, parameters } = segment
    if (names.has(name)) {
      throw new Error(`duplicate segment name: ${name}`)
    }
    names.add(name)

    segments.push({ s0, s1, name, parameters })
  }

  return segments
}

function stringParamValue(value: string): ParameterValue {
  return {
    type: 4,
    bool_value: false,
    integer_value: 0,
    double_value: 0,
    string_value: value,
    byte_array_value: [],
    bool_array_value: [],
    integer_array_value: [],
    double_array_value: [],
    string_array_value: [],
  }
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

export function serializeSegmentOverrides(
  segments: TrackSegment[],
  segmentNames: string[],
  segmentOverrides: Record<string, SegmentOverrides>,
): string {
  const doc: SegmentOverrideDocumentSegment[] = []
  let hasEnabledOverride = false

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]
    const name = segmentNames[i] ?? `segment_${i}`
    const overrides = segmentOverrides[name]

    const parameters: Record<string, number> = {}
    if (overrides) {
      for (const paramName of SAFE_SEGMENT_PARAM_NAMES) {
        const override = overrides[paramName]
        if (!override?.enabled || typeof override.value !== 'number') continue
        if (!Number.isFinite(override.value)) continue
        parameters[paramName] = override.value
        hasEnabledOverride = true
      }
    }
    doc.push({ s0: segment.s0, s1: segment.s1, name, parameters })
  }

  if (!hasEnabledOverride && doc.length <= 1) return '[]'
  validateSegmentOverrideDocument(doc)
  return JSON.stringify(doc)
}

export function parseSegmentOverridesJson(json: string): ParsedSegmentOverrides {
  const value = JSON.parse(json) as unknown
  const segments = validateSegmentOverrideDocument(value)
  const overrides: Record<string, SegmentOverrides> = {}

  for (const segment of segments) {
    const segmentOverrides: SegmentOverrides = {}
    for (const paramName of Object.keys(segment.parameters).sort()) {
      const paramValue = segment.parameters[paramName]
      segmentOverrides[paramName] = { enabled: true, value: paramValue }
    }

    overrides[segment.name] = segmentOverrides
  }

  return { segments, overrides }
}

export async function fetchSegmentOverridesJson(
  session: Session,
  getParametersKeyExpr: string,
): Promise<string> {
  const response = await callParamService<GetParametersRequest, GetParametersResponse>(
    session,
    getParametersKeyExpr,
    'rcl_interfaces/GetParameters_Request',
    'rcl_interfaces/GetParameters_Response',
    { names: [SEGMENT_OVERRIDES_PARAM] },
  )
  return response.values[0]?.string_value ?? '[]'
}

export async function setSegmentOverridesJson(
  session: Session,
  setParametersKeyExpr: string,
  json: string,
): Promise<{ successful: boolean; reason: string }> {
  validateSegmentOverrideDocument(JSON.parse(json) as unknown)
  const response = await callParamService<SetParametersRequest, SetParametersResponse>(
    session,
    setParametersKeyExpr,
    'rcl_interfaces/SetParameters_Request',
    'rcl_interfaces/SetParameters_Response',
    {
      parameters: [
        {
          name: SEGMENT_OVERRIDES_PARAM,
          value: stringParamValue(json),
        },
      ],
    },
  )
  const result = response.results[0]
  return result ?? { successful: false, reason: 'no result returned' }
}

export async function subscribeSegmentOverrideEvents(
  session: Session,
  parameterEventsKeyExpr: string,
  onJson: (json: string) => void,
): Promise<() => void> {
  const reader = getReader('rcl_interfaces/ParameterEvent')

  const sub = await session.declareSubscriber(parameterEventsKeyExpr, {
    handler: (sample) => {
      try {
        const payload = sample.payload().toBytes()
        const event = reader.readMessage(payload) as {
          node?: string
          new_parameters?: Parameter[]
          changed_parameters?: Parameter[]
        }
        if (event.node && event.node !== '/dv_path_follower') return
        const params = [...(event.new_parameters ?? []), ...(event.changed_parameters ?? [])]
        const param = params.find((p) => p.name === SEGMENT_OVERRIDES_PARAM)
        if (!param) return
        onJson(param.value.string_value)
      } catch {
        // Ignore non-matching or malformed parameter events.
      }
    },
  })

  return () => {
    sub.undeclare()
  }
}
