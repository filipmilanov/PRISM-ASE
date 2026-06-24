/* eslint-disable react-refresh/only-export-components */
/**
 * Provider for track, segment, override, and raceline data lifecycle.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@eclipse-zenoh/zenoh-ts'

import type { ConeDatum } from '../components/three-d-visualization/ConeModels'
import type {
  SegmentOverrides,
  SegmentParamOverride,
} from '../components/three-d-visualization/SegmentParamPanel'
import {
  deriveSegments,
  formatSegmentName,
  type SplitBoundary,
  type TrackSegment,
} from '../components/three-d-visualization/trackSegments'
import type { Vec3 } from '../zenoh/types'

import { contractKeyExprs } from '../lib/contractKeyExprs'
import {
  fetchSegmentOverridesJson,
  parseSegmentOverridesJson,
  serializeSegmentOverrides,
  setSegmentOverridesJson,
  subscribeSegmentOverrideEvents,
} from '../lib/segmentOverrideService'
import {
  clearPendingEdits,
  loadPendingEdits,
  savePendingEdits,
} from '../components/three-d-visualization/editorStateStorage'
import { createSubscriptionScope } from '../lib/zenoh-subscription'
import {
  centerlineToClosedRaceline,
  fetchRaceline,
  getRacelineOptimizerStatus,
  optimizeRaceline as optimizeRacelineService,
  setRaceline,
  type RacelineObjective,
  type RacelineOptimizerStatus,
} from '../lib/racelineOptimizerService'

import { useZenohSession } from './useZenohSession'
import {
  OPTIMIZER_STATUS_UNAVAILABLE_POLL_INTERVAL_MS,
  ZENOH_OPTIMIZE_WORKFLOW_TIMEOUT_MS,
  ZENOH_RESET_WORKFLOW_TIMEOUT_MS,
} from '../constants'

// ---------------------------------------------------------------------------
//  Types
// ---------------------------------------------------------------------------

interface TrackDataProviderProps {
  children: ReactNode
  cones: ConeDatum[]
  centerline: Vec3[]
  trackFingerprint: string | null
  loadedTrackJson: string | null
  /** Toggled during service calls so the parent can pause high-frequency subscribers. */
  serviceCallActiveRef?: MutableRefObject<boolean>
  /** Force re-render when serviceCallActiveRef changes. */
  bumpServiceCallTick?: () => void
}

export interface TrackDataContextValue {
  // ---- segment state ----
  splitBoundaries: SplitBoundary[]
  setSplitBoundaries: React.Dispatch<React.SetStateAction<SplitBoundary[]>>
  segmentOverrides: Record<string, SegmentOverrides>
  setSegmentOverrides: React.Dispatch<React.SetStateAction<Record<string, SegmentOverrides>>>
  selectedSegmentIndex: number | null
  setSelectedSegmentIndex: React.Dispatch<React.SetStateAction<number | null>>
  segments: TrackSegment[]
  segmentNames: string[]
  nameMapRef: MutableRefObject<Map<string, string>>
  nameCounterRef: MutableRefObject<number>
  nameVersion: number
  bumpNameVersion: () => void

  // ---- segment lifecycle ----
  segmentOverridesHydrated: boolean
  segmentOverridesDirty: boolean
  segmentOverridesSaving: boolean
  segmentSaveError: string | null
  clearSegmentSaveError: () => void
  hydrateSegmentOverrides: (json: string) => void
  flushSegmentOverrides: () => Promise<void>
  getCurrentSegmentOverrideJson: () => string

  // ---- raceline ----
  raceline: Vec3[]
  visibleRaceline: Vec3[]

  // ---- optimizer workflows ----
  optimizeRaceline: (objective: RacelineObjective) => Promise<void>
  resetRacelineToCenterline: () => Promise<void>

  // ---- optimizer status ----
  optimizerStatusRef: MutableRefObject<RacelineOptimizerStatus | null>
  optimizerBusy: boolean
  optimizerToast: { severity: 'success' | 'error' | 'warning' | 'info'; message: string } | null
  setOptimizerToast: (t: TrackDataContextValue['optimizerToast']) => void
  refreshOptimizerStatus: () => Promise<boolean>

  // ---- track data (computed on demand, not reactive) ----
  getOptimizerTrackJson: () => string | null

  // ---- mode coordination ----
  modeRef: MutableRefObject<'viewer' | 'editor'>
  setMode: (mode: 'viewer' | 'editor') => void
  onBeforeModeToggle: () => Promise<boolean>
  markDirty: () => void

  // ---- editor helpers ----
  handleOverrideChange: (
    segmentName: string,
    paramName: string,
    override: SegmentParamOverride,
  ) => void
  handleRenameSegment: (index: number, name: string) => void
}

const TrackDataCtx = createContext<TrackDataContextValue | null>(null)

export function useTrackData(): TrackDataContextValue {
  const ctx = useContext(TrackDataCtx)
  if (!ctx) throw new Error('useTrackData must be used within TrackDataProvider')
  return ctx
}

// ---------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------

function synthesizeTrackJson(
  cones: ConeDatum[],
  centerline: Vec3[],
  trackFingerprint: string | null,
): string | null {
  if (!trackFingerprint || cones.length < 3 || centerline.length < 4) return null
  // Build a track JSON compatible with the backend optimizer.
  // Build a track JSON document from cone arrays and centerline.
  // Cone colors: 0 = blue (left), 1 = yellow (right), 2 = start/finish, 3 = orange
  // Exclude cones with non-finite starting positions (can happen when the CDR schema
  // mismatch between bridge and frontend produces garbage float64 values).
  const validCones = cones.filter(
    (c) => Number.isFinite(c.startingPosition.x) && Number.isFinite(c.startingPosition.y),
  )
  const blueCones = validCones.filter((c) => c.color === 0)
  const yellowCones = validCones.filter((c) => c.color === 1)
  if (blueCones.length === 0 || yellowCones.length === 0) return null

  const closedPath = centerlineToClosedRaceline(centerline)
  const ctr: number[][] = []
  for (const p of closedPath) ctr.push([p.x, p.y])
  const start = ctr[0]
  const end = ctr[ctr.length - 1]
  const dx = ctr[Math.min(1, ctr.length - 1)][0] - ctr[0][0]
  const dy = ctr[Math.min(1, ctr.length - 1)][1] - ctr[0][1]
  const heading = (180.0 / Math.PI) * Math.atan2(dy, dx)
  const headingValid = Number.isFinite(heading) ? heading : 0.0

  return JSON.stringify({
    name: `runtime_track_${trackFingerprint}`,
    x: [
      ...blueCones.map((c) => c.startingPosition.x),
      ...yellowCones.map((c) => c.startingPosition.x),
    ],
    y: [
      ...blueCones.map((c) => c.startingPosition.y),
      ...yellowCones.map((c) => c.startingPosition.y),
    ],
    color: [...new Array(blueCones.length).fill(1), ...new Array(yellowCones.length).fill(2)],
    centerline: ctr,
    start_position: [start[0], start[1]],
    start_orientation: headingValid,
    start_finish_line: [
      [start[0] - 1.0, start[1]],
      [end[0] + 1.0, end[1]],
    ],
  })
}

// ---------------------------------------------------------------------------
//  Provider
// ---------------------------------------------------------------------------

export function TrackDataProvider({
  children,
  cones,
  centerline,
  trackFingerprint,
  loadedTrackJson,
  serviceCallActiveRef,
  bumpServiceCallTick,
}: TrackDataProviderProps) {
  const { t } = useTranslation()
  const { session, contract, status, controlSession, controlStatus, controlError } =
    useZenohSession()
  // Service calls use a dedicated control session (separate TCP connection).
  const callSession = controlStatus === 'connected' ? controlSession : null
  // Ref avoids re-running effects on control-session reconnect.
  const callSessionRef = useRef(callSession)
  callSessionRef.current = callSession
  const bumpServiceCallTickRef = useRef(bumpServiceCallTick)
  bumpServiceCallTickRef.current = bumpServiceCallTick

  // ---- key expressions ----------------------------------------------------
  const allKeyExprs = useMemo(() => contractKeyExprs(contract), [contract])
  const parameterKeyExprs = useMemo(() => {
    if (!allKeyExprs) return null
    return {
      getParameters: allKeyExprs.getParameters,
      setParameters: allKeyExprs.setParameters,
      parameterEvents: allKeyExprs.parameterEvents,
    }
  }, [allKeyExprs])
  const racelineKeyExprs = useMemo(() => {
    if (!allKeyExprs) return null
    return {
      getRaceline: allKeyExprs.getRaceline,
      setRaceline: allKeyExprs.setRaceline,
      getOptimizerStatus: allKeyExprs.getRacelineOptimizerStatus,
      optimizeRaceline: allKeyExprs.optimizeRaceline,
    }
  }, [allKeyExprs])

  // ---- segment state -------------------------------------------------------
  const [splitBoundaries, setSplitBoundaries] = useState<SplitBoundary[]>([])
  const [segmentOverrides, setSegmentOverrides] = useState<Record<string, SegmentOverrides>>({})
  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState<number | null>(null)
  const nameMapRef = useRef<Map<string, string>>(new Map())
  const nameCounterRef = useRef(0)
  const [nameVersion, setNameVersion] = useState(0)
  const bumpNameVersion = useCallback(() => setNameVersion((v) => v + 1), [])

  const segments = useMemo(() => deriveSegments(splitBoundaries), [splitBoundaries])

  // ---- segment lifecycle state --------------------------------------------
  const [segmentOverridesHydrated, setSegmentOverridesHydrated] = useState(false)
  const [segmentOverridesDirty, setSegmentOverridesDirty] = useState(false)
  const [segmentOverridesSaving, setSegmentOverridesSaving] = useState(false)
  const [segmentSaveError, setSegmentSaveError] = useState<string | null>(null)
  const [segmentNames, setSegmentNames] = useState<string[]>([])

  // ---- raceline state -----------------------------------------------------
  const [raceline, setActiveRaceline] = useState<Vec3[]>([])
  const visibleRaceline = useMemo(() => {
    return raceline.length >= 2 ? raceline : centerlineToClosedRaceline(centerline)
  }, [raceline, centerline])

  // ---- optimizer state ----------------------------------------------------
  const optimizerStatusRef = useRef<RacelineOptimizerStatus | null>(null)
  const [optimizerBusy, setOptimizerBusy] = useState(false)
  const [optimizerToast, setOptimizerToast] =
    useState<TrackDataContextValue['optimizerToast']>(null)

  // ---- refs ---------------------------------------------------------------
  const lastSentSegmentOverridesJsonRef = useRef<string | null>(null)
  const lastAppliedSegmentOverridesJsonRef = useRef<string | null>(null)
  // Seed from initial fingerprint to avoid false track-change detection on remount.
  const lastSyncedTrackFingerprintRef = useRef<string | null | undefined>(trackFingerprint)
  const lastRacelineTrackFingerprintRef = useRef<string | null | undefined>(trackFingerprint)
  // Hydrate backend overrides once when re-entering an unchanged track.
  const segmentInitialHydrationDoneRef = useRef(false)
  const pendingExternalSegmentResyncRef = useRef(false)

  // Unapplied (dirty) editor edits saved on the previous unmount, re-applied once
  // on mount if they belong to the current track. Loaded exactly once.
  const pendingEditsLoadedRef = useRef(false)
  const pendingEditsRestoreRef = useRef<ReturnType<typeof loadPendingEdits>>(null)
  if (!pendingEditsLoadedRef.current) {
    pendingEditsLoadedRef.current = true
    pendingEditsRestoreRef.current = loadPendingEdits()
  }
  const pendingEditsRestoreDoneRef = useRef(false)
  const segmentOverrideFlushInFlightRef = useRef(false)
  const segmentOverrideLocalWriteGenerationRef = useRef(0)
  const modeRef = useRef<'viewer' | 'editor'>('viewer')
  const setMode = useCallback((m: 'viewer' | 'editor') => {
    modeRef.current = m
  }, [])
  const optimizerStatusRequestIdRef = useRef(0)
  const optimizerStatusPollTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const segmentTrackResetRequestIdRef = useRef(0)
  const racelineTrackResetRequestIdRef = useRef(0)
  const optimizerWorkflowGenerationRef = useRef(0)
  const optimizerWorkflowActiveRef = useRef(false)

  const serviceUnavailableMessage = useCallback(() => {
    return controlError
      ? `${t('threeDVisualization.racelineOptimizerUnavailable')} ${controlError}`
      : t('threeDVisualization.racelineOptimizerUnavailable')
  }, [controlError, t])

  const setServiceCallActive = useCallback(
    (active: boolean) => {
      if (!serviceCallActiveRef) return
      if (serviceCallActiveRef.current === active) return
      serviceCallActiveRef.current = active
      bumpServiceCallTickRef.current?.()
    },
    [serviceCallActiveRef],
  )

  // ---- track data (computed on demand) ------------------------------------
  const conesRef = useRef(cones)
  conesRef.current = cones
  const centerlineRef = useRef(centerline)
  centerlineRef.current = centerline
  const trackFingerprintRef = useRef(trackFingerprint)
  trackFingerprintRef.current = trackFingerprint
  const loadedTrackJsonRef = useRef(loadedTrackJson)
  loadedTrackJsonRef.current = loadedTrackJson

  const getOptimizerTrackJson = useCallback((): string | null => {
    return (
      loadedTrackJsonRef.current ??
      synthesizeTrackJson(conesRef.current, centerlineRef.current, trackFingerprintRef.current)
    )
  }, [])

  // ---- segment name derivation --------------------------------------------
  useEffect(() => {
    const map = nameMapRef.current
    const names = segments.map((seg) => {
      const key = seg.s0.toFixed(9)
      let name = map.get(key)
      if (!name) {
        name = formatSegmentName(++nameCounterRef.current)
        map.set(key, name)
      }
      return name
    })
    setSegmentNames(names)
  }, [segments, nameVersion, nameMapRef, nameCounterRef])

  // ---- hydrate segment overrides from JSON ---------------------------------
  const hydrateSegmentOverrides = useCallback(
    (json: string) => {
      setSegmentOverridesDirty(false)
      const parsed = parseSegmentOverridesJson(json)
      if (parsed.segments.length >= 2) {
        setSplitBoundaries(parsed.segments.map((s) => s.s0).sort((a, b) => a - b))
      } else {
        setSplitBoundaries([])
      }
      setSelectedSegmentIndex(null)
      const nextNameMap = new Map<string, string>()
      let maxCounter = nameCounterRef.current
      for (const segment of parsed.segments) {
        nextNameMap.set(segment.s0.toFixed(9), segment.name)
        const match = /^segment_(\d+)$/.exec(segment.name)
        if (match) maxCounter = Math.max(maxCounter, Number(match[1]))
      }
      if (parsed.segments.length > 0) {
        nameMapRef.current = nextNameMap
        nameCounterRef.current = maxCounter
        bumpNameVersion()
      } else {
        nameMapRef.current = new Map()
        nameCounterRef.current = 0
        bumpNameVersion()
      }
      setSegmentOverrides(parsed.overrides)
      lastAppliedSegmentOverridesJsonRef.current = json
    },
    [
      bumpNameVersion,
      nameCounterRef,
      nameMapRef,
      setSegmentOverrides,
      setSelectedSegmentIndex,
      setSplitBoundaries,
    ],
  )

  // ---- serialise current overrides -----------------------------------------
  const getCurrentSegmentOverrideJson = useCallback(() => {
    return serializeSegmentOverrides(segments, segmentNames, segmentOverrides)
  }, [segments, segmentNames, segmentOverrides])

  // ---- persist unapplied editor edits on unmount/pagehide ------------------
  // Always-current snapshots so the cleanup reads the latest values.
  const segmentOverridesDirtyRef = useRef(segmentOverridesDirty)
  segmentOverridesDirtyRef.current = segmentOverridesDirty
  const getCurrentSegmentOverrideJsonRef = useRef(getCurrentSegmentOverrideJson)
  getCurrentSegmentOverrideJsonRef.current = getCurrentSegmentOverrideJson

  useEffect(() => {
    const save = () => {
      // Only dirty edits are unapplied; a clean state has nothing to preserve and
      // any previously stored pending edits are stale, so drop them.
      if (segmentOverridesDirtyRef.current) {
        savePendingEdits({
          trackFingerprint: trackFingerprintRef.current,
          json: getCurrentSegmentOverrideJsonRef.current(),
        })
      } else {
        clearPendingEdits()
      }
    }
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      // Component unmount (e.g. switching panels): persist any unapplied edits.
      save()
    }
  }, [])

  // ---- flush overrides to backend ------------------------------------------
  const flushSegmentOverrides = useCallback(async () => {
    const serviceSession: Session | null = callSession
    if (!session || status !== 'connected' || !serviceSession || !parameterKeyExprs) return
    setSegmentOverridesSaving(true)
    setSegmentSaveError(null)
    const json = getCurrentSegmentOverrideJson()
    const snapshotGeneration = ++segmentOverrideLocalWriteGenerationRef.current
    const previousJson = lastAppliedSegmentOverridesJsonRef.current
    try {
      segmentOverrideFlushInFlightRef.current = true
      lastSentSegmentOverridesJsonRef.current = json
      const result = await setSegmentOverridesJson(
        serviceSession,
        parameterKeyExprs.setParameters,
        json,
      )
      if (
        segmentOverrideLocalWriteGenerationRef.current !== snapshotGeneration ||
        !result.successful
      ) {
        if (previousJson != null) {
          await setSegmentOverridesJson(
            serviceSession,
            parameterKeyExprs.setParameters,
            previousJson,
          ).catch(() => {})
        }
        setSegmentSaveError(result.reason || t('threeDVisualization.segmentSaveFailed'))
        return
      }
      lastAppliedSegmentOverridesJsonRef.current = json
      lastSentSegmentOverridesJsonRef.current = null
      setSegmentOverridesDirty(false)
    } catch (err) {
      if (segmentOverrideLocalWriteGenerationRef.current === snapshotGeneration) {
        setSegmentSaveError(
          err instanceof Error ? err.message : t('threeDVisualization.segmentSaveFailed'),
        )
      }
    } finally {
      segmentOverrideFlushInFlightRef.current = false
      setSegmentOverridesSaving(false)
    }
  }, [session, status, parameterKeyExprs, getCurrentSegmentOverrideJson, t, callSession])

  // ---- mode toggle ---------------------------------------------------------
  const onBeforeModeToggle = useCallback(async (): Promise<boolean> => {
    if (segmentOverridesDirty && !segmentOverrideFlushInFlightRef.current) {
      await flushSegmentOverrides()
    }
    return true
  }, [segmentOverridesDirty, flushSegmentOverrides])

  // ---- Effect: restore unapplied editor edits on mount ---------------------
  // Runs before the track-change hydration effect below so it can block the
  // one-time backend hydration from overwriting the restored edits.
  useEffect(() => {
    if (pendingEditsRestoreDoneRef.current) return
    const pending = pendingEditsRestoreRef.current
    if (!pending) {
      pendingEditsRestoreDoneRef.current = true
      return
    }
    // Wait until the track is identified so edits are only re-applied to the same
    // track they were made on.
    if (trackFingerprint == null) return
    pendingEditsRestoreDoneRef.current = true
    pendingEditsRestoreRef.current = null
    if (pending.trackFingerprint !== trackFingerprint) return
    // Re-apply as dirty local state; the next mode toggle (or the user) flushes it
    // to the backend. Suppress the one-time backend hydration and a spurious
    // track-change resync so neither clobbers the restored edits.
    segmentInitialHydrationDoneRef.current = true
    lastSyncedTrackFingerprintRef.current = trackFingerprint
    hydrateSegmentOverrides(pending.json)
    // The edits were never applied to the backend, so there's no prior backend
    // state to roll back to on a failed flush.
    lastAppliedSegmentOverridesJsonRef.current = null
    setSegmentOverridesDirty(true)
    setSegmentOverridesHydrated(true)
  }, [trackFingerprint, hydrateSegmentOverrides])

  // ---- Effect: track change → reset overrides ------------------------------
  useEffect(() => {
    const serviceSession: Session | null = callSession
    if (!session || status !== 'connected' || !serviceSession || !parameterKeyExprs) {
      // Retry hydration after control-session reconnect.
      segmentInitialHydrationDoneRef.current = false
      const generation = ++segmentTrackResetRequestIdRef.current
      queueMicrotask(() => {
        if (generation === segmentTrackResetRequestIdRef.current) {
          setSegmentOverridesHydrated(false)
          setSegmentOverridesDirty(false)
        }
      })
      return
    }
    const trackChanged = lastSyncedTrackFingerprintRef.current !== trackFingerprint
    if (segmentOverrideFlushInFlightRef.current) return
    if (modeRef.current === 'editor') {
      if (trackChanged || pendingExternalSegmentResyncRef.current) {
        pendingExternalSegmentResyncRef.current = true
      }
      return
    }
    const shouldResync = pendingExternalSegmentResyncRef.current || trackChanged
    if (!shouldResync) {
      // Re-entering unchanged track: hydrate backend overrides once.
      if (!segmentInitialHydrationDoneRef.current) {
        segmentInitialHydrationDoneRef.current = true
        const hydrateRequestId = ++segmentTrackResetRequestIdRef.current
        const hydrateFingerprint = trackFingerprint
        fetchSegmentOverridesJson(serviceSession, parameterKeyExprs.getParameters)
          .then((json) => {
            if (
              json == null ||
              hydrateRequestId !== segmentTrackResetRequestIdRef.current ||
              hydrateFingerprint !== trackFingerprintRef.current ||
              modeRef.current === 'editor'
            ) {
              return
            }
            hydrateSegmentOverrides(json)
            lastAppliedSegmentOverridesJsonRef.current = json
            lastSyncedTrackFingerprintRef.current = trackFingerprint
            setSegmentOverridesHydrated(true)
          })
          .catch(() => {})
      }
      return
    }
    const requestId = ++segmentTrackResetRequestIdRef.current
    const requestFingerprint = trackFingerprint
    setSegmentOverridesHydrated(false)
    setSegmentOverridesJson(serviceSession, parameterKeyExprs.setParameters, '[]')
      .then(() => {
        if (
          requestId !== segmentTrackResetRequestIdRef.current ||
          requestFingerprint !== trackFingerprintRef.current ||
          modeRef.current === 'editor'
        ) {
          return
        }
        hydrateSegmentOverrides('[]')
        lastSentSegmentOverridesJsonRef.current = '[]'
        lastAppliedSegmentOverridesJsonRef.current = '[]'
        lastSyncedTrackFingerprintRef.current = trackFingerprint
        pendingExternalSegmentResyncRef.current = false
      })
      .catch(() => {
        if (
          requestId !== segmentTrackResetRequestIdRef.current ||
          requestFingerprint !== trackFingerprintRef.current ||
          modeRef.current === 'editor'
        ) {
          return
        }
        hydrateSegmentOverrides('[]')
        lastSyncedTrackFingerprintRef.current = trackFingerprint
        pendingExternalSegmentResyncRef.current = false
      })
      .finally(() => {
        if (requestId === segmentTrackResetRequestIdRef.current) {
          setSegmentOverridesHydrated(true)
        }
      })
    return () => {
      segmentTrackResetRequestIdRef.current += 1
    }
  }, [session, status, parameterKeyExprs, trackFingerprint, hydrateSegmentOverrides, callSession])

  // Subscribe on main session; reads callSessionRef so control-session changes skip this effect.
  useEffect(() => {
    if (!session || status !== 'connected' || !parameterKeyExprs) return
    let cancelled = false
    const scope = createSubscriptionScope(session, 'segment-overrides')
    void subscribeSegmentOverrideEvents(scope, parameterKeyExprs.parameterEvents, (json) => {
      if (cancelled) return
      if (lastSentSegmentOverridesJsonRef.current === json) {
        lastSentSegmentOverridesJsonRef.current = null
        lastAppliedSegmentOverridesJsonRef.current = json
        return
      }
      if (segmentOverrideFlushInFlightRef.current) return
      if (modeRef.current === 'editor') {
        pendingExternalSegmentResyncRef.current = true
        return
      }
      try {
        hydrateSegmentOverrides(json)
        pendingExternalSegmentResyncRef.current = false
      } catch {
        // ignore invalid remote state
      }
      // External override change may carry a new raceline; re-fetch.
      const serviceSession = callSessionRef.current
      if (serviceSession && racelineKeyExprs?.getRaceline) {
        fetchRaceline(serviceSession, racelineKeyExprs.getRaceline)
          .then((state) => {
            if (!cancelled) {
              setActiveRaceline(
                state.successful && state.raceline.length >= 2
                  ? state.raceline
                  : centerlineToClosedRaceline(centerlineRef.current),
              )
            }
          })
          .catch(() => {})
      }
    }).catch(() => {})
    return () => {
      cancelled = true
      scope.deactivate()
    }
  }, [session, status, parameterKeyExprs, racelineKeyExprs, hydrateSegmentOverrides])

  // ---- Effect: optimizer status polling ------------------------------------
  const refreshOptimizerStatus = useCallback(async () => {
    const requestId = ++optimizerStatusRequestIdRef.current
    const serviceSession: Session | null = callSession
    if (
      !session ||
      status !== 'connected' ||
      !serviceSession ||
      !racelineKeyExprs?.getOptimizerStatus
    ) {
      optimizerStatusRef.current = null
      return false
    }
    try {
      const nextStatus = await getRacelineOptimizerStatus(
        serviceSession,
        racelineKeyExprs.getOptimizerStatus,
      )
      if (requestId === optimizerStatusRequestIdRef.current) {
        optimizerStatusRef.current = nextStatus
        return nextStatus.available
      }
      return false
    } catch (error) {
      if (requestId === optimizerStatusRequestIdRef.current) {
        optimizerStatusRef.current = {
          available: false,
          reason: error instanceof Error ? error.message : 'optimizer unavailable',
          supportedObjectives: [],
          defaultObjective: 'mincurv',
          vehicleConfigHash: '',
        }
      }
      return false
    }
  }, [session, status, racelineKeyExprs, callSession])

  useEffect(() => {
    if (
      !session ||
      status !== 'connected' ||
      !callSession ||
      !racelineKeyExprs?.getOptimizerStatus
    ) {
      optimizerStatusRef.current = null
      return
    }
    let cancelled = false
    const poll = () => {
      void refreshOptimizerStatus().then((available) => {
        if (cancelled) return
        if (!available) {
          optimizerStatusPollTimerRef.current = setTimeout(
            poll,
            OPTIMIZER_STATUS_UNAVAILABLE_POLL_INTERVAL_MS,
          )
        } else {
          if (optimizerStatusPollTimerRef.current !== undefined) {
            clearTimeout(optimizerStatusPollTimerRef.current)
            optimizerStatusPollTimerRef.current = undefined
          }
        }
      })
    }
    if (optimizerStatusPollTimerRef.current !== undefined) {
      clearTimeout(optimizerStatusPollTimerRef.current)
      optimizerStatusPollTimerRef.current = undefined
    }
    poll()
    return () => {
      cancelled = true
      optimizerStatusRequestIdRef.current += 1
      if (optimizerStatusPollTimerRef.current !== undefined) {
        clearTimeout(optimizerStatusPollTimerRef.current)
        optimizerStatusPollTimerRef.current = undefined
      }
    }
  }, [session, status, callSession, racelineKeyExprs, refreshOptimizerStatus])

  // ---- Effect: raceline fetch/push on track change -------------------------
  useEffect(() => {
    const serviceSession: Session | null = callSession
    if (!session || status !== 'connected' || !serviceSession || !racelineKeyExprs?.setRaceline) {
      racelineTrackResetRequestIdRef.current += 1
      setActiveRaceline(centerlineToClosedRaceline(centerline))
      // Persist fingerprint ref: a transient control-session drop is not a track change.
      return
    }
    const resetRaceline = centerlineToClosedRaceline(centerline)
    const trackChanged = lastRacelineTrackFingerprintRef.current !== trackFingerprint
    if (trackChanged && resetRaceline.length >= 2) {
      const requestId = ++racelineTrackResetRequestIdRef.current
      lastRacelineTrackFingerprintRef.current = trackFingerprint
      setRaceline(serviceSession, racelineKeyExprs.setRaceline, resetRaceline, '{}').catch(() => {})
      if (requestId === racelineTrackResetRequestIdRef.current) {
        setActiveRaceline(resetRaceline)
      }
      return () => {
        racelineTrackResetRequestIdRef.current += 1
      }
    }
    const getRacelineKey = racelineKeyExprs.getRaceline
    if (!getRacelineKey) {
      setActiveRaceline(resetRaceline)
      return
    }
    let cancelled = false
    fetchRaceline(serviceSession, getRacelineKey)
      .then((state) => {
        if (cancelled) return
        setActiveRaceline(
          state.successful && state.raceline.length >= 2
            ? state.raceline
            : centerlineToClosedRaceline(centerline),
        )
      })
      .catch(() => {
        if (!cancelled) setActiveRaceline(centerlineToClosedRaceline(centerline))
      })
    return () => {
      cancelled = true
    }
  }, [session, status, racelineKeyExprs, trackFingerprint, centerline, callSession])

  // ---- optimizer workflows ------------------------------------------------
  const resetRacelineToCenterline = useCallback(async () => {
    const serviceSession: Session | null = callSession
    if (
      !session ||
      status !== 'connected' ||
      !serviceSession ||
      !racelineKeyExprs?.setRaceline ||
      !parameterKeyExprs?.setParameters ||
      centerline.length < 2
    ) {
      setOptimizerToast({
        severity: 'error',
        message: serviceUnavailableMessage(),
      })
      return
    }
    if (optimizerWorkflowActiveRef.current) return
    const workflowId = ++optimizerWorkflowGenerationRef.current
    const isCurrentWorkflow = () => workflowId === optimizerWorkflowGenerationRef.current
    const resetRaceline = centerlineToClosedRaceline(centerline)
    optimizerWorkflowActiveRef.current = true
    setOptimizerBusy(true)
    setServiceCallActive(true)

    const safetyTimer = setTimeout(() => {
      if (!isCurrentWorkflow()) return
      optimizerWorkflowGenerationRef.current += 1
      optimizerWorkflowActiveRef.current = false
      segmentOverrideFlushInFlightRef.current = false
      setServiceCallActive(false)
      setOptimizerBusy(false)
      setOptimizerToast({
        severity: 'error',
        message: t('threeDVisualization.racelineOptimizationTimedOut'),
      })
    }, ZENOH_RESET_WORKFLOW_TIMEOUT_MS)

    // Snapshot pre-mutation state for rollback.
    const setRacelineKey = racelineKeyExprs.setRaceline
    const setParametersKey = parameterKeyExprs.setParameters
    let previousRaceline: Awaited<ReturnType<typeof fetchRaceline>> | null = null
    let previousSegmentOverrides: string | null = null
    let mutated = false
    const rollback = async () => {
      if (previousRaceline) {
        await setRaceline(
          serviceSession,
          setRacelineKey,
          previousRaceline.raceline,
          previousRaceline.metadataJson,
        ).catch(() => {})
      }
      if (previousSegmentOverrides != null) {
        lastSentSegmentOverridesJsonRef.current = previousSegmentOverrides
        await setSegmentOverridesJson(
          serviceSession,
          setParametersKey,
          previousSegmentOverrides,
        ).catch(() => {})
      }
    }

    try {
      // Fetch rollback snapshot before mutation (serialised to avoid TCP contention).
      previousRaceline = racelineKeyExprs.getRaceline
        ? await fetchRaceline(serviceSession, racelineKeyExprs.getRaceline).catch(() => null)
        : null
      if (!isCurrentWorkflow()) return
      previousSegmentOverrides = await fetchSegmentOverridesJson(
        serviceSession,
        parameterKeyExprs.getParameters,
      ).catch(() => null)
      if (!isCurrentWorkflow()) return

      segmentOverrideFlushInFlightRef.current = true
      segmentOverrideLocalWriteGenerationRef.current += 1

      // Enable rollback before the call; a thrown timeout may still have applied.
      mutated = true
      lastSentSegmentOverridesJsonRef.current = '[]'
      const setRacelineResult = await setRaceline(
        serviceSession,
        racelineKeyExprs.setRaceline,
        resetRaceline,
        '{}',
      )
      if (!isCurrentWorkflow()) return
      if (!setRacelineResult.successful) {
        throw new Error(setRacelineResult.reason || t('threeDVisualization.racelineApplyFailed'))
      }
      const setSegmentsResult = await setSegmentOverridesJson(
        serviceSession,
        parameterKeyExprs.setParameters,
        '[]',
      )
      if (!isCurrentWorkflow()) return
      if (!setSegmentsResult.successful) {
        throw new Error(setSegmentsResult.reason || t('threeDVisualization.segmentSaveFailed'))
      }
      hydrateSegmentOverrides('[]')
      lastAppliedSegmentOverridesJsonRef.current = '[]'
      lastSyncedTrackFingerprintRef.current = trackFingerprint
      pendingExternalSegmentResyncRef.current = false
      setSegmentOverridesHydrated(true)
      setSegmentOverridesDirty(false)
      setSelectedSegmentIndex(null)
      setActiveRaceline(resetRaceline)
      setOptimizerToast({
        severity: 'success',
        message: t('threeDVisualization.racelineResetApplied'),
      })
    } catch (error) {
      if (isCurrentWorkflow()) {
        // Best-effort rollback: calls throw on timeout, not return false.
        if (mutated) await rollback()
        setOptimizerToast({
          severity: 'error',
          message:
            error instanceof Error ? error.message : t('threeDVisualization.racelineResetFailed'),
        })
      }
    } finally {
      clearTimeout(safetyTimer)
      if (isCurrentWorkflow()) {
        optimizerWorkflowActiveRef.current = false
        setServiceCallActive(false)
        segmentOverrideFlushInFlightRef.current = false
        setOptimizerBusy(false)
      }
    }
  }, [
    session,
    status,
    racelineKeyExprs,
    parameterKeyExprs,
    centerline,
    trackFingerprint,
    hydrateSegmentOverrides,
    t,
    callSession,
    serviceUnavailableMessage,
    setServiceCallActive,
  ])

  const optimizeRaceline = useCallback(
    async (objective: RacelineObjective) => {
      const serviceSession: Session | null = callSession
      if (
        !session ||
        status !== 'connected' ||
        !serviceSession ||
        !racelineKeyExprs?.setRaceline ||
        !racelineKeyExprs?.optimizeRaceline ||
        !parameterKeyExprs?.setParameters
      ) {
        setOptimizerToast({
          severity: 'error',
          message: serviceUnavailableMessage(),
        })
        return
      }
      if (optimizerWorkflowActiveRef.current) return
      const trackJson = getOptimizerTrackJson()
      if (!trackJson) {
        setOptimizerToast({
          severity: 'error',
          message: t('threeDVisualization.racelineOptimizerNoTrack'),
        })
        return
      }
      const workflowId = ++optimizerWorkflowGenerationRef.current
      const isCurrentWorkflow = () => workflowId === optimizerWorkflowGenerationRef.current
      optimizerWorkflowActiveRef.current = true
      setOptimizerBusy(true)
      setServiceCallActive(true)

      // UI safety timeout: sized above the worst-case per-call sum; guarantees spinner eventually clears.
      const safetyTimer = setTimeout(() => {
        if (!isCurrentWorkflow()) return
        optimizerWorkflowGenerationRef.current += 1
        optimizerWorkflowActiveRef.current = false
        segmentOverrideFlushInFlightRef.current = false
        setServiceCallActive(false)
        setOptimizerBusy(false)
        setOptimizerToast({
          severity: 'error',
          message: t('threeDVisualization.racelineOptimizationTimedOut'),
        })
      }, ZENOH_OPTIMIZE_WORKFLOW_TIMEOUT_MS)

      // Snapshot pre-mutation state for rollback.
      const setRacelineKey = racelineKeyExprs.setRaceline
      const setParametersKey = parameterKeyExprs.setParameters
      let previousRaceline: Awaited<ReturnType<typeof fetchRaceline>> | null = null
      let previousSegmentOverrides: string | null = null
      let mutated = false
      const rollback = async () => {
        if (previousRaceline) {
          await setRaceline(
            serviceSession,
            setRacelineKey,
            previousRaceline.raceline,
            previousRaceline.metadataJson,
          ).catch(() => {})
        }
        if (previousSegmentOverrides != null) {
          lastSentSegmentOverridesJsonRef.current = previousSegmentOverrides
          await setSegmentOverridesJson(
            serviceSession,
            setParametersKey,
            previousSegmentOverrides,
          ).catch(() => {})
        }
      }

      try {
        // Fetch rollback snapshot before the optimizer (serialised to avoid TCP contention).
        previousRaceline = racelineKeyExprs.getRaceline
          ? await fetchRaceline(serviceSession, racelineKeyExprs.getRaceline).catch(() => null)
          : null
        if (!isCurrentWorkflow()) return
        previousSegmentOverrides = await fetchSegmentOverridesJson(
          serviceSession,
          parameterKeyExprs.getParameters,
        ).catch(() => null)
        if (!isCurrentWorkflow()) return

        segmentOverrideFlushInFlightRef.current = true
        segmentOverrideLocalWriteGenerationRef.current += 1

        const optimized = await optimizeRacelineService(
          serviceSession,
          racelineKeyExprs.optimizeRaceline,
          trackJson,
          objective,
        )
        if (!isCurrentWorkflow()) return
        // Enable rollback before the call; a thrown timeout may still have applied.
        mutated = true
        const setRacelineResult = await setRaceline(
          serviceSession,
          racelineKeyExprs.setRaceline,
          optimized.points,
          optimized.racelineJson,
        )
        if (!isCurrentWorkflow()) return
        if (!setRacelineResult.successful) {
          throw new Error(setRacelineResult.reason || t('threeDVisualization.racelineApplyFailed'))
        }
        lastSentSegmentOverridesJsonRef.current = optimized.segmentOverridesJson
        const setSegmentsResult = await setSegmentOverridesJson(
          serviceSession,
          parameterKeyExprs.setParameters,
          optimized.segmentOverridesJson,
        )
        if (!isCurrentWorkflow()) return
        if (!setSegmentsResult.successful) {
          throw new Error(setSegmentsResult.reason || t('threeDVisualization.segmentSaveFailed'))
        }
        hydrateSegmentOverrides(optimized.segmentOverridesJson)
        lastAppliedSegmentOverridesJsonRef.current = optimized.segmentOverridesJson
        lastSyncedTrackFingerprintRef.current = trackFingerprint
        pendingExternalSegmentResyncRef.current = false
        setSegmentOverridesHydrated(true)
        setSegmentOverridesDirty(false)
        setSelectedSegmentIndex(null)
        setActiveRaceline(optimized.points)
        setOptimizerToast({
          severity: 'success',
          message: t('threeDVisualization.racelineOptimizationApplied'),
        })
      } catch (error) {
        if (isCurrentWorkflow()) {
          // Best-effort rollback: calls throw on timeout, not return false.
          if (mutated) await rollback()
          setOptimizerToast({
            severity: 'error',
            message:
              error instanceof Error
                ? error.message
                : t('threeDVisualization.racelineOptimizationFailed'),
          })
        }
      } finally {
        clearTimeout(safetyTimer)
        if (isCurrentWorkflow()) {
          optimizerWorkflowActiveRef.current = false
          setServiceCallActive(false)
          segmentOverrideFlushInFlightRef.current = false
          setOptimizerBusy(false)
        }
      }
    },
    [
      session,
      status,
      racelineKeyExprs,
      parameterKeyExprs,
      getOptimizerTrackJson,
      trackFingerprint,
      hydrateSegmentOverrides,
      t,
      callSession,
      serviceUnavailableMessage,
      setServiceCallActive,
    ],
  )

  // ---- editor helpers ------------------------------------------------------
  const markDirty = useCallback(() => setSegmentOverridesDirty(true), [])
  const clearSegmentSaveError = useCallback(() => setSegmentSaveError(null), [])

  const handleOverrideChange = useCallback(
    (segmentName: string, paramName: string, override: SegmentParamOverride) => {
      setSegmentOverridesDirty(true)
      setSegmentOverrides((prev) => ({
        ...prev,
        [segmentName]: { ...(prev[segmentName] || {}), [paramName]: override },
      }))
    },
    [setSegmentOverrides],
  )

  const handleRenameSegment = useCallback(
    (index: number, name: string) => {
      const seg = segments[index]
      if (!seg) return
      setSegmentOverridesDirty(true)
      nameMapRef.current.set(seg.s0.toFixed(9), name)
      bumpNameVersion()
    },
    [bumpNameVersion, nameMapRef, segments],
  )

  // -----------------------------------------------------------------------
  //  Context value
  // -----------------------------------------------------------------------

  const ctx = useMemo<TrackDataContextValue>(
    () => ({
      splitBoundaries,
      setSplitBoundaries,
      segmentOverrides,
      setSegmentOverrides,
      selectedSegmentIndex,
      setSelectedSegmentIndex,
      segments,
      segmentNames,
      nameMapRef,
      nameCounterRef,
      nameVersion,
      bumpNameVersion,
      segmentOverridesHydrated,
      segmentOverridesDirty,
      segmentOverridesSaving,
      segmentSaveError,
      clearSegmentSaveError,
      hydrateSegmentOverrides,
      flushSegmentOverrides,
      getCurrentSegmentOverrideJson,
      raceline,
      visibleRaceline,
      optimizeRaceline,
      resetRacelineToCenterline,
      optimizerStatusRef,
      optimizerBusy,
      optimizerToast,
      setOptimizerToast,
      refreshOptimizerStatus,
      getOptimizerTrackJson,
      modeRef,
      setMode,
      markDirty,
      onBeforeModeToggle,
      handleOverrideChange,
      handleRenameSegment,
    }),
    [
      splitBoundaries,
      setMode,
      segmentOverrides,
      selectedSegmentIndex,
      segments,
      segmentNames,
      nameVersion,
      bumpNameVersion,
      segmentOverridesHydrated,
      segmentOverridesDirty,
      segmentOverridesSaving,
      segmentSaveError,
      clearSegmentSaveError,
      hydrateSegmentOverrides,
      flushSegmentOverrides,
      getCurrentSegmentOverrideJson,
      raceline,
      visibleRaceline,
      optimizeRaceline,
      resetRacelineToCenterline,
      optimizerStatusRef,
      optimizerBusy,
      optimizerToast,
      setOptimizerToast,
      refreshOptimizerStatus,
      getOptimizerTrackJson,
      onBeforeModeToggle,
      markDirty,
      handleOverrideChange,
      handleRenameSegment,
    ],
  )

  return <TrackDataCtx.Provider value={ctx}>{children}</TrackDataCtx.Provider>
}
