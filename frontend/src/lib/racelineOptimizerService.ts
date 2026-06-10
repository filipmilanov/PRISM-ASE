import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'
import type { Vec3 } from '../zenoh/types'

export type RacelineObjective = 'shortest_path' | 'mincurv' | 'mintime'

export type RacelineOptimizerStatus = {
  available: boolean
  reason: string
  supportedObjectives: RacelineObjective[]
  defaultObjective: RacelineObjective
  vehicleConfigHash: string
}

export type RacelinePoint = {
  x: number
  y: number
  z: number
}

export type RacelineState = {
  successful: boolean
  reason: string
  frameId: string
  raceline: Vec3[]
  metadataJson: string
}

export type OptimizedRaceline = {
  racelineJson: string
  segmentOverridesJson: string
  points: Vec3[]
}

type Header = {
  stamp: {
    sec: number
    nanosec: number
  }
  frame_id: string
}

type GetStatusResponse = {
  available: boolean
  reason: string
  supported_objectives: string[]
  default_objective: string
  vehicle_config_hash: string
}

type OptimizeResponse = {
  successful: boolean
  reason: string
  raceline_json: string
  segment_overrides_json: string
}

type GetRacelineResponse = {
  successful: boolean
  reason: string
  header: Header
  raceline: RacelinePoint[]
  metadata_json: string
}

type SetRacelineResponse = {
  successful: boolean
  reason: string
}

async function callRacelineService<Req, Resp>(
  session: Session,
  keyExpr: string,
  reqType: string,
  respType: string,
  request: Req,
): Promise<Resp> {
  const transport = new ZenohQueryTransport(session)
  return await callService(transport, keyExpr, getWriter(reqType), getReader(respType), request)
}

export async function getRacelineOptimizerStatus(
  session: Session,
  keyExpr: string,
): Promise<RacelineOptimizerStatus> {
  const response = await callRacelineService<Record<string, never>, GetStatusResponse>(
    session,
    keyExpr,
    'fs_msgs/GetRacelineOptimizerStatus_Request',
    'fs_msgs/GetRacelineOptimizerStatus_Response',
    {},
  )
  const objectives = response.supported_objectives.filter(isRacelineObjective)
  return {
    available: response.available,
    reason: response.reason,
    supportedObjectives: objectives,
    defaultObjective: isRacelineObjective(response.default_objective)
      ? response.default_objective
      : 'mincurv',
    vehicleConfigHash: response.vehicle_config_hash,
  }
}

export async function optimizeRaceline(
  session: Session,
  keyExpr: string,
  trackJson: string,
  objective: RacelineObjective,
): Promise<OptimizedRaceline> {
  const response = await callRacelineService<
    { track_json: string; objective: RacelineObjective },
    OptimizeResponse
  >(session, keyExpr, 'fs_msgs/OptimizeRaceline_Request', 'fs_msgs/OptimizeRaceline_Response', {
    track_json: trackJson,
    objective,
  })
  if (!response.successful) {
    throw new Error(response.reason || 'raceline optimization failed')
  }
  return {
    racelineJson: response.raceline_json,
    segmentOverridesJson: response.segment_overrides_json,
    points: racelineJsonToPoints(response.raceline_json),
  }
}

export async function fetchRaceline(session: Session, keyExpr: string): Promise<RacelineState> {
  const response = await callRacelineService<Record<string, never>, GetRacelineResponse>(
    session,
    keyExpr,
    'fs_msgs/GetRaceline_Request',
    'fs_msgs/GetRaceline_Response',
    {},
  )
  return {
    successful: response.successful,
    reason: response.reason,
    frameId: response.header?.frame_id ?? 'fsds/map',
    raceline: pointsToVec3(response.raceline ?? []),
    metadataJson: response.metadata_json || '{}',
  }
}

export async function setRaceline(
  session: Session,
  keyExpr: string,
  points: Vec3[],
  metadataJson: string,
  frameId = 'fsds/map',
): Promise<SetRacelineResponse> {
  return await callRacelineService<
    { header: Header; raceline: RacelinePoint[]; metadata_json: string },
    SetRacelineResponse
  >(session, keyExpr, 'fs_msgs/SetRaceline_Request', 'fs_msgs/SetRaceline_Response', {
    header: {
      stamp: { sec: 0, nanosec: 0 },
      frame_id: frameId,
    },
    raceline: points.map((point) => ({ x: point.x, y: point.y, z: point.z })),
    metadata_json: metadataJson || '{}',
  })
}

export function racelineJsonToPoints(racelineJson: string): Vec3[] {
  const doc = JSON.parse(racelineJson) as { closed_path?: unknown }
  if (!Array.isArray(doc.closed_path)) {
    throw new Error('optimizer returned raceline without closed_path')
  }
  const points = doc.closed_path.map((raw) => {
    if (!Array.isArray(raw) || raw.length < 2) {
      throw new Error('optimizer returned malformed closed_path point')
    }
    const x = Number(raw[0])
    const y = Number(raw[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('optimizer returned non-finite closed_path point')
    }
    return { x, y, z: 0 }
  })
  if (points.length < 4) {
    throw new Error('optimizer returned too few raceline points')
  }
  return ensureClosed(points)
}

export function centerlineToClosedRaceline(centerline: Vec3[]): Vec3[] {
  return ensureClosed(centerline)
}

function ensureClosed(points: Vec3[]): Vec3[] {
  if (points.length === 0) return []
  const first = points[0]
  const last = points[points.length - 1]
  const closed =
    Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) <= 1e-6
      ? points
      : [...points, { ...first }]
  return closed.map((point) => ({ x: point.x, y: point.y, z: point.z }))
}

function pointsToVec3(points: RacelinePoint[]): Vec3[] {
  return points.map((point) => ({ x: point.x, y: point.y, z: point.z }))
}

function isRacelineObjective(value: string): value is RacelineObjective {
  return value === 'shortest_path' || value === 'mincurv' || value === 'mintime'
}
