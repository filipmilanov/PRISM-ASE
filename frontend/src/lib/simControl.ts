/**
 * Zenoh service wrappers for sim_control RPCs (pause / reset).
 * SROS2 authentication is handled at the transport layer.
 */

import type { Sample, Session } from '@eclipse-zenoh/zenoh-ts'
import { ZENOH_TRACK_LOAD_SERVICE_CALL_TIMEOUT_MS } from '../constants'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'
import type { SubscriptionScope } from './zenoh-subscription'

export type SimControlKeyExpressions = {
  pauseSimulation: string
  resetSimulation: string
  loadRandomTrack: string
  loadTrack?: string
  getSafetyStop?: string
  setSafetyStop?: string
  safetyStopState?: string
}

type GetSafetyStopResponse = { successful: boolean; reason: string; engaged: boolean }
type SetSafetyStopRequest = { engage: boolean }
type SetSafetyStopResponse = { successful: boolean; reason: string; engaged: boolean }
type PauseRequest = { pause: boolean }
type PauseResponse = { success: boolean; message: string }
type ResetRequest = Record<string, never>
type ResetResponse = { success: boolean; message: string }
type LoadRandomTrackRequest = { length: number; width: number; seed: number }
type LoadRandomTrackResponse = { success: boolean; message: string; track_json: string }
type LoadTrackRequest = { track_json: string }
type LoadTrackResponse = { success: boolean; message: string }

async function callSimControl<Req, Resp>(
  session: Session,
  keyExpr: string,
  reqType: string,
  respType: string,
  request: Req,
  timeoutMs?: number,
): Promise<Resp> {
  const transport = new ZenohQueryTransport(session, timeoutMs ? { timeoutMs } : {})
  return await callService(transport, keyExpr, getWriter(reqType), getReader(respType), request)
}

export async function pauseSimulation(
  session: Session,
  keyExpr: string,
  pause: boolean,
): Promise<PauseResponse> {
  return callSimControl<PauseRequest, PauseResponse>(
    session,
    keyExpr,
    'sim_control/PauseSimulation_Request',
    'sim_control/PauseSimulation_Response',
    { pause },
  )
}

export async function getSafetyStop(
  session: Session,
  keyExpr: string,
): Promise<GetSafetyStopResponse> {
  return callSimControl<Record<string, never>, GetSafetyStopResponse>(
    session,
    keyExpr,
    'fs_msgs/GetSafetyStop_Request',
    'fs_msgs/GetSafetyStop_Response',
    {},
  )
}

export async function setSafetyStop(
  session: Session,
  keyExpr: string,
  engage: boolean,
): Promise<SetSafetyStopResponse> {
  return callSimControl<SetSafetyStopRequest, SetSafetyStopResponse>(
    session,
    keyExpr,
    'fs_msgs/SetSafetyStop_Request',
    'fs_msgs/SetSafetyStop_Response',
    { engage },
  )
}

export async function resetSimulation(session: Session, keyExpr: string): Promise<ResetResponse> {
  return callSimControl<ResetRequest, ResetResponse>(
    session,
    keyExpr,
    'sim_control/ResetSimulation_Request',
    'sim_control/ResetSimulation_Response',
    {} as ResetRequest,
  )
}

export async function loadRandomTrack(
  session: Session,
  keyExpr: string,
  length: number,
  width: number,
  seed: number,
): Promise<LoadRandomTrackResponse> {
  return callSimControl<LoadRandomTrackRequest, LoadRandomTrackResponse>(
    session,
    keyExpr,
    'sim_control/LoadRandomTrack_Request',
    'sim_control/LoadRandomTrack_Response',
    { length, width, seed },
    ZENOH_TRACK_LOAD_SERVICE_CALL_TIMEOUT_MS,
  )
}

export async function loadTrack(
  session: Session,
  keyExpr: string,
  trackJson: string,
): Promise<LoadTrackResponse> {
  return callSimControl<LoadTrackRequest, LoadTrackResponse>(
    session,
    keyExpr,
    'sim_control/LoadTrack_Request',
    'sim_control/LoadTrack_Response',
    { track_json: trackJson },
    ZENOH_TRACK_LOAD_SERVICE_CALL_TIMEOUT_MS,
  )
}

export type SimStatus = {
  connected: boolean
  paused: boolean | null
}

export type SafetyStopState = {
  engaged: boolean
}

export async function subscribeSimStatus(
  scope: SubscriptionScope,
  keyExpr: string,
  onStatus: (status: SimStatus) => void,
): Promise<void> {
  const wildcardKeyExpr = `${keyExpr}/**`
  const reader = getReader('std_msgs/String')

  await scope.declare('sim-status', wildcardKeyExpr, (sample: Sample) => {
    try {
      const payload = sample.payload().toBytes()
      const msg = reader.readMessage(payload) as { data: string }
      const status = JSON.parse(msg.data) as SimStatus
      onStatus(status)
    } catch {
      // Ignore malformed status messages
    }
  })
}

export async function subscribeSafetyStopState(
  scope: SubscriptionScope,
  keyExpr: string,
  onState: (state: SafetyStopState) => void,
): Promise<void> {
  const wildcardKeyExpr = `${keyExpr}/**`
  const reader = getReader('std_msgs/Bool')

  await scope.declare('safety-stop-state', wildcardKeyExpr, (sample: Sample) => {
    try {
      const payload = sample.payload().toBytes()
      const msg = reader.readMessage(payload) as { data: boolean }
      onState({ engaged: msg.data })
    } catch {
      // Ignore malformed state messages.
    }
  })
}
