/**
 * Zenoh service wrappers for sim_control RPCs (pause / reset).
 * SROS2 authentication is handled at the transport layer.
 */

import type { Sample, Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'

export type SimControlKeyExpressions = {
  pauseSimulation: string
  resetSimulation: string
  loadRandomTrack: string
}

type PauseRequest = { pause: boolean }
type PauseResponse = { success: boolean; message: string }
type ResetRequest = Record<string, never>
type ResetResponse = { success: boolean; message: string }
type LoadRandomTrackRequest = { length: number; width: number; seed: number }
type LoadRandomTrackResponse = { success: boolean; message: string; track_json: string }
type ValidateTrackRequest = { track_json: string }
type ValidateTrackResponse = { success: boolean; message: string }
type LoadTrackRequest = { track_json: string; extra_json: string }
type LoadTrackResponse = { success: boolean; message: string }

async function callSimControl<Req, Resp>(
  session: Session,
  keyExpr: string,
  reqType: string,
  respType: string,
  request: Req,
  timeoutMs?: number,
): Promise<Resp> {
  const transport = new ZenohQueryTransport(session, { timeoutMs })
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
  )
}

export type SimStatus = {
  connected: boolean
  paused: boolean | null
}

export async function subscribeSimStatus(
  session: Session,
  keyExpr: string,
  onStatus: (status: SimStatus) => void,
): Promise<{ unsubscribe: () => Promise<void> }> {
  const wildcardKeyExpr = `${keyExpr}/**`
  const reader = getReader('std_msgs/String')

  const subscriber = await session.declareSubscriber(wildcardKeyExpr, {
    handler: (sample: Sample) => {
      try {
        const payload = sample.payload().toBytes()
        const msg = reader.readMessage(payload) as { data: string }
        const status = JSON.parse(msg.data) as SimStatus
        onStatus(status)
      } catch {
        // Ignore malformed status messages
      }
    },
  })

  return {
    unsubscribe: async () => {
      await subscriber.undeclare()
    },
  }
}

export async function loadTrack2(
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
    60000,
  )
}



export async function loadTrack(
  session: Session,
  keyExpr: string,
  trackJson: string,
  extraJson: string = '',
): Promise<LoadTrackResponse> {
  return callSimControl<LoadTrackRequest, LoadTrackResponse>(
    session,
    keyExpr,
    'sim_control/LoadTrack_Request',
    'sim_control/LoadTrack_Response',
    { track_json: trackJson, extra_json: extraJson },
    60000,
  )
}

export async function validateTrack(
  session: Session,
  keyExpr: string,
  trackJson: string,
): Promise<ValidateTrackResponse> {
  return callSimControl<ValidateTrackRequest, ValidateTrackResponse>(
    session,
    keyExpr,
    'sim_control/ValidateTrack_Request',
    'sim_control/ValidateTrack_Response',
    { track_json: trackJson },
  )
}

