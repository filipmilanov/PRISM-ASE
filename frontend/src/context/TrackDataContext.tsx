/* eslint-disable react-refresh/only-export-components */
/**
 * Provider for track, segment, override, and raceline data lifecycle.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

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
  centerlineToClosedRaceline,
  fetchRaceline,
  getRacelineOptimizerStatus,
  optimizeRaceline as optimizeRacelineService,
  setRaceline,
  type RacelineObjective,
  type RacelineOptimizerStatus,
  type RacelineState,
} from '../lib/racelineOptimizerService'

import { useZenohSession } from './useZenohSession'
import { OPTIMIZER_STATUS_UNAVAILABLE_POLL_INTERVAL_MS } from '../constants'

// ---------------------------------------------------------------------------
//  Types
// ---------------------------------------------------------------------------

interface TrackDataProviderProps {
  children: ReactNode
  cones: ConeDatum[]
  centerline: Vec3[]
  trackFingerprint: string | null
  loadedTrackJson: string | null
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
}: TrackDataProviderProps) {
  const { t } = useTranslation()
  const { session, contract, status } = useZenohSession()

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
  const lastSyncedTrackFingerprintRef = useRef<string | null | undefined>(undefined)
  const lastRacelineTrackFingerprintRef = useRef<string | null | undefined>(undefined)
  const pendingExternalSegmentResyncRef = useRef(false)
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

  // ---- flush overrides to backend ------------------------------------------
  const flushSegmentOverrides = useCallback(async () => {
    if (!session || status !== 'connected' || !parameterKeyExprs) return
    setSegmentOverridesSaving(true)
    setSegmentSaveError(null)
    const json = getCurrentSegmentOverrideJson()
    const snapshotGeneration = ++segmentOverrideLocalWriteGenerationRef.current
    const previousJson = lastAppliedSegmentOverridesJsonRef.current
    try {
      segmentOverrideFlushInFlightRef.current = true
      lastSentSegmentOverridesJsonRef.current = json
      const result = await setSegmentOverridesJson(session, parameterKeyExprs.setParameters, json)
      if (
        segmentOverrideLocalWriteGenerationRef.current !== snapshotGeneration ||
        !result.successful
      ) {
        if (previousJson != null) {
          await setSegmentOverridesJson(
            session,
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
  }, [session, status, parameterKeyExprs, getCurrentSegmentOverrideJson, t])

  // ---- mode toggle ---------------------------------------------------------
  const onBeforeModeToggle = useCallback(async (): Promise<boolean> => {
    if (segmentOverridesDirty && !segmentOverrideFlushInFlightRef.current) {
      await flushSegmentOverrides()
    }
    return true
  }, [segmentOverridesDirty, flushSegmentOverrides])

  // ---- Effect: track change → reset overrides ------------------------------
  useEffect(() => {
    if (!session || status !== 'connected' || !parameterKeyExprs) {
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
    if (!shouldResync) return
    const requestId = ++segmentTrackResetRequestIdRef.current
    const requestFingerprint = trackFingerprint
    setSegmentOverridesHydrated(false)
    setSegmentOverridesJson(session, parameterKeyExprs.setParameters, '[]')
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
  }, [session, status, parameterKeyExprs, trackFingerprint, hydrateSegmentOverrides])

  // ---- Effect: parameter events subscription -------------------------------
  useEffect(() => {
    if (!session || status !== 'connected' || !parameterKeyExprs) return
    let cancelled = false
    let unsubscribe: (() => void) | null = null
    subscribeSegmentOverrideEvents(session, parameterKeyExprs.parameterEvents, (json) => {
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
      if (racelineKeyExprs?.getRaceline) {
        fetchRaceline(session, racelineKeyExprs.getRaceline)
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
    })
      .then((fn) => {
        if (!cancelled) unsubscribe = fn
        else fn()
      })
      .catch(() => {})
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [session, status, parameterKeyExprs, racelineKeyExprs, hydrateSegmentOverrides])

  // ---- Effect: optimizer status polling ------------------------------------
  const refreshOptimizerStatus = useCallback(async () => {
    const requestId = ++optimizerStatusRequestIdRef.current
    if (!session || status !== 'connected' || !racelineKeyExprs?.getOptimizerStatus) {
      optimizerStatusRef.current = null
      return false
    }
    try {
      const nextStatus = await getRacelineOptimizerStatus(
        session,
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
  }, [session, status, racelineKeyExprs])

  useEffect(() => {
    if (!session || status !== 'connected' || !racelineKeyExprs?.getOptimizerStatus) {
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
  }, [session, status, racelineKeyExprs, refreshOptimizerStatus])

  // ---- Effect: raceline fetch/push on track change -------------------------
  useEffect(() => {
    if (!session || status !== 'connected' || !racelineKeyExprs?.setRaceline) {
      racelineTrackResetRequestIdRef.current += 1
      setActiveRaceline(centerlineToClosedRaceline(centerline))
      lastRacelineTrackFingerprintRef.current = undefined
      return
    }
    const resetRaceline = centerlineToClosedRaceline(centerline)
    const trackChanged = lastRacelineTrackFingerprintRef.current !== trackFingerprint
    if (trackChanged && resetRaceline.length >= 2) {
      const requestId = ++racelineTrackResetRequestIdRef.current
      lastRacelineTrackFingerprintRef.current = trackFingerprint
      setRaceline(session, racelineKeyExprs.setRaceline, resetRaceline, '{}').catch(() => {})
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
    fetchRaceline(session, getRacelineKey)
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
  }, [session, status, racelineKeyExprs, trackFingerprint, centerline])

  // ---- optimizer workflows ------------------------------------------------
  const resetRacelineToCenterline = useCallback(async () => {
    if (
      !session ||
      status !== 'connected' ||
      !racelineKeyExprs?.setRaceline ||
      !parameterKeyExprs?.setParameters ||
      centerline.length < 2
    ) {
      setOptimizerToast({
        severity: 'error',
        message: t('threeDVisualization.racelineOptimizerUnavailable'),
      })
      return
    }
    const resetRaceline = centerlineToClosedRaceline(centerline)
    setOptimizerBusy(true)
    const previousRacelinePromise = racelineKeyExprs.getRaceline
      ? fetchRaceline(session, racelineKeyExprs.getRaceline).catch(() => null)
      : Promise.resolve<RacelineState | null>(null)
    const previousSegmentOverridesPromise = fetchSegmentOverridesJson(
      session,
      parameterKeyExprs.getParameters,
    ).catch(() => null)
    segmentOverrideFlushInFlightRef.current = true
    segmentOverrideLocalWriteGenerationRef.current += 1
    try {
      lastSentSegmentOverridesJsonRef.current = '[]'
      const setRacelineResult = await setRaceline(
        session,
        racelineKeyExprs.setRaceline,
        resetRaceline,
        '{}',
      )
      if (!setRacelineResult.successful) {
        throw new Error(setRacelineResult.reason || t('threeDVisualization.racelineApplyFailed'))
      }
      const setSegmentsResult = await setSegmentOverridesJson(
        session,
        parameterKeyExprs.setParameters,
        '[]',
      )
      if (!setSegmentsResult.successful) {
        const previousRaceline = await previousRacelinePromise
        if (previousRaceline) {
          await setRaceline(
            session,
            racelineKeyExprs.setRaceline,
            previousRaceline.raceline,
            previousRaceline.metadataJson,
          ).catch(() => {})
        }
        const previousSegmentOverrides = await previousSegmentOverridesPromise
        if (previousSegmentOverrides) {
          lastSentSegmentOverridesJsonRef.current = previousSegmentOverrides
          await setSegmentOverridesJson(
            session,
            parameterKeyExprs.setParameters,
            previousSegmentOverrides,
          ).catch(() => {})
        }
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
      const previousRaceline = await previousRacelinePromise
      if (previousRaceline) {
        await setRaceline(
          session,
          racelineKeyExprs.setRaceline,
          previousRaceline.raceline,
          previousRaceline.metadataJson,
        ).catch(() => {})
      }
      const previousSegmentOverrides = await previousSegmentOverridesPromise
      if (previousSegmentOverrides) {
        await setSegmentOverridesJson(
          session,
          parameterKeyExprs.setParameters,
          previousSegmentOverrides,
        ).catch(() => {})
      }
      setOptimizerToast({
        severity: 'error',
        message:
          error instanceof Error ? error.message : t('threeDVisualization.racelineResetFailed'),
      })
    } finally {
      segmentOverrideFlushInFlightRef.current = false
      setOptimizerBusy(false)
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
  ])

  const optimizeRaceline = useCallback(
    async (objective: RacelineObjective) => {
      if (
        !session ||
        status !== 'connected' ||
        !racelineKeyExprs?.setRaceline ||
        !racelineKeyExprs?.optimizeRaceline ||
        !parameterKeyExprs?.setParameters
      ) {
        setOptimizerToast({
          severity: 'error',
          message: t('threeDVisualization.racelineOptimizerUnavailable'),
        })
        return
      }
      const trackJson = getOptimizerTrackJson()
      if (!trackJson) {
        setOptimizerToast({ severity: 'error', message: t('threeDVisualization.noTrackAvailable') })
        return
      }
      setOptimizerBusy(true)
      const previousRacelinePromise = racelineKeyExprs.getRaceline
        ? fetchRaceline(session, racelineKeyExprs.getRaceline).catch(() => null)
        : Promise.resolve<RacelineState | null>(null)
      const previousSegmentOverridesPromise = fetchSegmentOverridesJson(
        session,
        parameterKeyExprs.getParameters,
      ).catch(() => null)
      segmentOverrideFlushInFlightRef.current = true
      segmentOverrideLocalWriteGenerationRef.current += 1
      try {
        const optimized = await optimizeRacelineService(
          session,
          racelineKeyExprs.optimizeRaceline,
          trackJson,
          objective,
        )
        const setRacelineResult = await setRaceline(
          session,
          racelineKeyExprs.setRaceline,
          optimized.points,
          optimized.racelineJson,
        )
        if (!setRacelineResult.successful) {
          throw new Error(setRacelineResult.reason || t('threeDVisualization.racelineApplyFailed'))
        }
        lastSentSegmentOverridesJsonRef.current = optimized.segmentOverridesJson
        const setSegmentsResult = await setSegmentOverridesJson(
          session,
          parameterKeyExprs.setParameters,
          optimized.segmentOverridesJson,
        )
        if (!setSegmentsResult.successful) {
          const previousRaceline = await previousRacelinePromise
          if (previousRaceline) {
            await setRaceline(
              session,
              racelineKeyExprs.setRaceline,
              previousRaceline.raceline,
              previousRaceline.metadataJson,
            ).catch(() => {})
          }
          const previousSegmentOverrides = await previousSegmentOverridesPromise
          if (previousSegmentOverrides) {
            lastSentSegmentOverridesJsonRef.current = previousSegmentOverrides
            await setSegmentOverridesJson(
              session,
              parameterKeyExprs.setParameters,
              previousSegmentOverrides,
            ).catch(() => {})
          }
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
        const previousRaceline = await previousRacelinePromise
        if (previousRaceline) {
          await setRaceline(
            session,
            racelineKeyExprs.setRaceline,
            previousRaceline.raceline,
            previousRaceline.metadataJson,
          ).catch(() => {})
        }
        const previousSegmentOverrides = await previousSegmentOverridesPromise
        if (previousSegmentOverrides) {
          await setSegmentOverridesJson(
            session,
            parameterKeyExprs.setParameters,
            previousSegmentOverrides,
          ).catch(() => {})
        }
        setOptimizerToast({
          severity: 'error',
          message:
            error instanceof Error
              ? error.message
              : t('threeDVisualization.racelineOptimizationFailed'),
        })
      } finally {
        segmentOverrideFlushInFlightRef.current = false
        setOptimizerBusy(false)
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
