/**
 * Zenoh service wrappers for sim_control RPCs.
 */

import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader, getWriter } from './cdr'
import { callService, ZenohQueryTransport } from './zenoh-client'
import protocol from '../protocol.json'

// ---------------------------------------------------------------------------
// Zenoh key expressions from protocol.json
// ---------------------------------------------------------------------------

const KEY_PAUSE = protocol.zenoh.services['/fsds/prism/pause_simulation']
const KEY_RESET = protocol.zenoh.services['/fsds/prism/reset_simulation']
const KEY_LOAD_TRACK = protocol.zenoh.services['/fsds/prism/load_track']
const KEY_LOAD_RANDOM_TRACK = protocol.zenoh.services['/fsds/prism/load_random_track']

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type SimControlResult = { success: boolean; message: string }

// ---------------------------------------------------------------------------
// Service call helpers
// ---------------------------------------------------------------------------

async function callSimControl<Req, Resp>(
  session: Session,
  keyExpr: string,
  reqType: string,
  respType: string,
  request: Req,
): Promise<Resp> {
  const transport = new ZenohQueryTransport(session)
  return await callService(transport, keyExpr, getWriter(reqType), getReader(respType), request)
}

export async function pauseSimulation(
  session: Session,
  pause: boolean,
): Promise<SimControlResult> {
  const resp = await callSimControl<{ pause: boolean }, SimControlResult>(
    session, KEY_PAUSE,
    'sim_control/PauseSimulation_Request',
    'sim_control/PauseSimulation_Response',
    { pause },
  )
  return { success: resp.success, message: resp.message }
}

export async function resetSimulation(session: Session): Promise<SimControlResult> {
  const resp = await callSimControl<Record<string, never>, SimControlResult>(
    session, KEY_RESET,
    'sim_control/ResetSimulation_Request',
    'sim_control/ResetSimulation_Response',
    {},
  )
  return { success: resp.success, message: resp.message }
}

export async function loadTrack(
  session: Session,
  trackJson: string,
): Promise<SimControlResult> {
  const resp = await callSimControl<{ track_json: string }, SimControlResult>(
    session, KEY_LOAD_TRACK,
    'sim_control/LoadTrack_Request',
    'sim_control/LoadTrack_Response',
    { track_json: trackJson },
  )
  return { success: resp.success, message: resp.message }
}

export async function loadRandomTrack(
  session: Session,
  length: number,
  width: number,
  seed: number,
): Promise<SimControlResult & { track_json: string }> {
  const resp = await callSimControl<
    { length: number; width: number; seed: number },
    SimControlResult & { track_json: string }
  >(
    session, KEY_LOAD_RANDOM_TRACK,
    'sim_control/LoadRandomTrack_Request',
    'sim_control/LoadRandomTrack_Response',
    { length, width, seed },
  )
  return { success: resp.success, message: resp.message, track_json: resp.track_json }
}
