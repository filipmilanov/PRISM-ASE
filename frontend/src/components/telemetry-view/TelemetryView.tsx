import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Sample } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord'
import StopIcon from '@mui/icons-material/Stop'

import { ConnectionStatusBadge, type ConnectionStatusType } from '../shared/ConnectionStatusBadge'
import { LayoutHelp } from './LayoutHelp'
import type { SceneEvent, VisualizationSink } from './domain/sceneEvents'
import { SceneState, type SceneSnapshot } from './domain/sceneState'
import { RerunPanel, type RerunPanelHandle } from './rerun/RerunPanel'
import type { RerunSinkStatus } from './rerun/RerunSink'
import { nextSegmentName } from './rerun/segmentNaming'
import { rerunEpochMsFromLocation } from '../../zenoh/config'
import { useRecordingGuard } from '../../context/RecordingGuardContext'
import { useZenohSession, useSimStatus } from '../../context/useZenohSession'
import { decodeInWorker } from '../../lib/cdr-worker-client'
import {
  normalizeControlCommand,
  normalizeControllerProbe,
  normalizeExtraInfo,
  normalizeOdometry,
  normalizeWheelStates,
} from '../../zenoh/normalize'
import { topicKeyForKeyExpr, wildcardForTopics } from '../../zenoh/liveStream'
import { NANOSECONDS_PER_MILLISECOND, NANOSECONDS_PER_SECOND } from '../../constants'
import '../../styles.css'

export default function TelemetryView({ isVisible }: { isVisible: boolean }) {
  const { t } = useTranslation()
  const { isRecordingRef, stopRecordingRef } = useRecordingGuard()
  const {
    session,
    contract: contextContract,
    status: zenohStatus,
    error: zenohError,
    controlStatus,
    controlError,
  } = useZenohSession()
  const simStatus = useSimStatus()
  const rerunEpochMs = useMemo(() => rerunEpochMsFromLocation(window.location), [])
  const sceneStateRef = useRef(new SceneState())
  const rerunPanelRef = useRef<RerunPanelHandle>(null)
  const recordingSinkRef = useRef<VisualizationSink | null>(null)
  const isVisibleRef = useRef(isVisible)
  const pausedRef = useRef(false)
  const [rerunStatus, setRerunStatus] = useState<RerunSinkStatus>({
    state: 'ready',
    message: t('telemetryView.startingRerunViewer'),
  })
  const [isRecording, setIsRecording] = useState(false)
  const [rerunEpochId, setRerunEpochId] = useState(0)
  const [rerunEpochStartedAtMs, setRerunEpochStartedAtMs] = useState<number | null>(null)
  const [transitionFrame, setTransitionFrame] = useState<string | null>(null)

  const connectionState: ConnectionStatusType =
    zenohStatus === 'connected'
      ? 'connected'
      : zenohStatus === 'connecting'
        ? 'connecting'
        : 'error'

  const controlConnectionState: ConnectionStatusType =
    controlStatus === 'connected'
      ? 'connected'
      : controlStatus === 'connecting'
        ? 'connecting'
        : 'error'

  // Buffer recording events in a rAF loop to decouple from subscriber callbacks.
  const recordingBufferRef = useRef<SceneEvent[]>([])
  const recordingFlushScheduledRef = useRef(false)

  const flushRecordingBuffer = useCallback(() => {
    recordingFlushScheduledRef.current = false
    const sink = recordingSinkRef.current
    if (!sink) {
      recordingBufferRef.current.length = 0
      return
    }
    const batch = recordingBufferRef.current.splice(0)
    for (const event of batch) {
      try {
        sink.handleEvent(event)
      } catch {
        /* ignore encoding errors during flush */
      }
    }
  }, [])

  const scheduleRecordingFlush = useCallback(() => {
    if (recordingFlushScheduledRef.current) return
    recordingFlushScheduledRef.current = true
    requestAnimationFrame(() => flushRecordingBuffer())
  }, [flushRecordingBuffer])

  const handleSceneEvent = useCallback(
    (event: SceneEvent) => {
      if (!isVisibleRef.current) {
        return
      }
      sceneStateRef.current.apply(event)
      if (recordingSinkRef.current) {
        recordingBufferRef.current.push(event)
        scheduleRecordingFlush()
      }
    },
    [scheduleRecordingFlush],
  )

  const handleRerunStatus = useCallback((status: RerunSinkStatus) => {
    setRerunStatus(status)
  }, [])

  const handleSinkReady = useCallback(() => {
    setRerunEpochStartedAtMs(Date.now())
    setTransitionFrame(null)
  }, [])

  const stopRecording = useCallback(() => {
    if (!isRecordingRef.current) {
      return
    }
    // Flush pending events before disposing the sink.
    if (recordingBufferRef.current.length > 0) {
      const sink = recordingSinkRef.current
      const batch = recordingBufferRef.current.splice(0)
      for (const event of batch) {
        try {
          sink?.handleEvent(event)
        } catch {
          /* ignore */
        }
      }
    }
    recordingSinkRef.current?.dispose?.()
    recordingSinkRef.current = null
    isRecordingRef.current = false
    setIsRecording(false)
  }, [isRecordingRef])

  useEffect(() => {
    isVisibleRef.current = isVisible
  }, [isVisible])

  useEffect(() => {
    pausedRef.current = simStatus?.paused ?? false
  }, [simStatus?.paused])

  useEffect(() => {
    stopRecordingRef.current = stopRecording
  }, [stopRecording, stopRecordingRef])

  const startRecording = useCallback(async () => {
    if (isRecordingRef.current) {
      return
    }
    const panel = rerunPanelRef.current
    if (panel === null) {
      return // viewer not ready yet
    }
    const segmentName = nextSegmentName()
    try {
      const recordingSink = await panel.createRecordingSink(segmentName)
      replaySnapshotToSink(recordingSink, sceneStateRef.current.getSnapshot())
      recordingSinkRef.current = recordingSink
      isRecordingRef.current = true
      setIsRecording(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Failed to start recording:', message)
    }
  }, [isRecordingRef])

  const rotateRerunEpoch = useCallback(() => {
    stopRecording()
    setRerunEpochStartedAtMs(null)
    setRerunEpochId((epochId) => epochId + 1)
  }, [stopRecording])

  useEffect(() => {
    if (rerunEpochMs === null || rerunEpochStartedAtMs === null) {
      return
    }

    const elapsedMs = Date.now() - rerunEpochStartedAtMs
    const remainingMs = Math.max(0, rerunEpochMs - elapsedMs)
    const timer = window.setTimeout(rotateRerunEpoch, remainingMs)

    return () => window.clearTimeout(timer)
  }, [rerunEpochMs, rerunEpochStartedAtMs, rotateRerunEpoch])

  useEffect(() => {
    const state =
      zenohStatus === 'connected'
        ? 'connected'
        : zenohStatus === 'connecting'
          ? 'connecting'
          : 'error'
    const message =
      state === 'connected'
        ? 'Connected'
        : state === 'connecting'
          ? 'Connecting...'
          : (zenohError ?? 'Disconnected')
    handleSceneEvent({ type: 'status', state, message, receivedAtMs: Date.now() })
  }, [zenohStatus, zenohError, handleSceneEvent])

  // Shared-session subscriptions (wildcard, worker-decoded)
  useEffect(() => {
    if (!isVisible || !session || !contextContract) return

    let cancelled = false

    // Generation counters per topic: drop stale when not recording; lossless when recording.
    const latestGenByTopic = new Map<string, number>()

    const zenohTopics: Record<string, string> = {}
    for (const [rosPath, meta] of Object.entries(contextContract.interfaces.topics)) {
      if (meta.zenohKeyExpr) {
        zenohTopics[rosPath] = meta.zenohKeyExpr
      }
    }
    const wildcardExpr = wildcardForTopics(zenohTopics)

    const topicSchemas: Record<string, string> = {
      '/fsds/testing_only/odom': 'nav_msgs/Odometry',
      '/fsds/control_command': 'fs_msgs/ControlCommand',
      '/fsds/prism/testing_only/extra_info': 'fs_msgs/ExtraInfo',
      '/fsds/testing_only/controller_probe': 'fs_msgs/ControllerProbe',
      '/fsds/wheel_states': 'fs_msgs/WheelStates',
      '/clock': 'rosgraph_msgs/Clock',
    }

    void session
      .declareSubscriber(wildcardExpr, {
        handler: (sample: Sample) => {
          if (cancelled || pausedRef.current) return
          try {
            const keyExpr = sample.keyexpr().toString()
            const rosPath = topicKeyForKeyExpr(zenohTopics, keyExpr)
            const schemaName = rosPath ? topicSchemas[rosPath] : undefined
            if (!rosPath || !schemaName) return

            const bytes = sample.payload().toBytes()
            const buffer = (bytes.buffer as ArrayBuffer).slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            )
            const gen = (latestGenByTopic.get(rosPath) ?? 0) + 1
            latestGenByTopic.set(rosPath, gen)

            void decodeInWorker(schemaName, buffer)
              .then((raw) => {
                if (cancelled) return
                // Drop stale when not recording (newer sample dispatched).
                if (!recordingSinkRef.current && latestGenByTopic.get(rosPath) !== gen) return
                const value = raw as Record<string, unknown>
                let sceneEvent: SceneEvent | null = null
                switch (rosPath) {
                  case '/fsds/testing_only/odom': {
                    const car = normalizeOdometry(value)
                    sceneEvent = { type: 'car', car }
                    break
                  }
                  case '/fsds/control_command': {
                    const cmd = normalizeControlCommand(value)
                    sceneEvent = {
                      type: 'controlCommand',
                      throttle: cmd.throttle,
                      steering: cmd.steering,
                      brake: cmd.brake,
                      stampNs: cmd.stampNs,
                    }
                    break
                  }
                  case '/fsds/prism/testing_only/extra_info': {
                    const info = normalizeExtraInfo(value)
                    sceneEvent = {
                      type: 'extraInfo',
                      dooCounter: info.dooCounter,
                      laps: info.laps,
                      stampNs: null,
                    }
                    break
                  }
                  case '/fsds/testing_only/controller_probe': {
                    const probe = normalizeControllerProbe(value)
                    sceneEvent = { type: 'controllerProbe', probe }
                    break
                  }
                  case '/fsds/wheel_states': {
                    const wheelStates = normalizeWheelStates(value)
                    sceneEvent = { type: 'wheelStates', wheelStates }
                    break
                  }
                  case '/clock': {
                    const msg = value as { clock?: { sec: number; nanosec: number } }
                    const stamp = msg.clock
                    if (
                      stamp &&
                      typeof stamp.sec === 'number' &&
                      typeof stamp.nanosec === 'number'
                    ) {
                      const simTimeSec = stamp.sec + stamp.nanosec / NANOSECONDS_PER_SECOND
                      const stampNs =
                        BigInt(Math.trunc(stamp.sec)) * BigInt(NANOSECONDS_PER_SECOND) +
                        BigInt(Math.trunc(stamp.nanosec))
                      sceneEvent = { type: 'simClock', simTimeSec, stampNs }
                    }
                    break
                  }
                }
                if (sceneEvent) handleSceneEvent(sceneEvent)
              })
              .catch(() => {
                /* skip decode errors */
              })
          } catch {
            /* ignore malformed samples */
          }
        },
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [isVisible, session, contextContract, handleSceneEvent])

  return (
    <Box sx={{ height: 'calc(100vh - var(--prism-app-bar-height))', p: 3 }}>
      <Box sx={{ display: 'flex', height: '100%', gap: 2 }}>
        <Box sx={{ flex: 1, position: 'relative', minWidth: 0, overflow: 'auto' }}>
          {isVisible && (
            <>
              <RerunPanel
                ref={rerunPanelRef}
                rotationToken={rerunEpochId}
                onSinkReady={handleSinkReady}
                onStatus={handleRerunStatus}
                onTransitionFrame={setTransitionFrame}
              />
              {transitionFrame !== null && (
                <div className="rerun-transition-overlay">
                  <img alt="" className="rerun-transition-frame" src={transitionFrame} />
                </div>
              )}
            </>
          )}
        </Box>
        <Box
          sx={{
            width: 280,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            overflowY: 'auto',
          }}
        >
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {t('telemetryView.recordingControl')}
            </Typography>
            <Button
              fullWidth
              variant="contained"
              onClick={isRecording ? stopRecording : startRecording}
              startIcon={isRecording ? <StopIcon /> : <FiberManualRecordIcon />}
              color={isRecording ? 'error' : 'primary'}
            >
              {isRecording ? t('telemetryView.stopRecording') : t('telemetryView.startRecording')}
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              {isRecording
                ? t('telemetryView.recordingDescription')
                : t('telemetryView.notRecordingDescription')}
            </Typography>
          </Paper>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {t('telemetryView.connectionStatus')}
            </Typography>
            <ConnectionStatusBadge
              label={t('telemetryView.zenoh')}
              status={connectionState}
              message={
                connectionState === 'connected'
                  ? 'Connected'
                  : connectionState === 'connecting'
                    ? 'Connecting...'
                    : (zenohError ?? 'Disconnected')
              }
            />
            <ConnectionStatusBadge
              label={t('telemetryView.control')}
              status={controlConnectionState}
              message={
                controlConnectionState === 'connected'
                  ? 'Connected'
                  : controlConnectionState === 'connecting'
                    ? 'Connecting...'
                    : (controlError ?? 'Disconnected')
              }
            />
            <ConnectionStatusBadge
              label={t('telemetryView.rerun')}
              status={rerunStatus.state === 'ready' ? 'ready' : 'error'}
              message={rerunStatus.message}
            />
          </Paper>
          <Paper sx={{ p: 2 }}>
            <Box
              sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
            >
              <Typography variant="h6">{t('telemetryView.layout')}</Typography>
              <LayoutHelp variant="icon" />
            </Box>
            <Typography variant="body2" color="text.secondary">
              {t('telemetryView.customizeLayout')}
            </Typography>
          </Paper>
        </Box>
      </Box>
    </Box>
  )
}

function replaySnapshotToSink(sink: VisualizationSink, snapshot: SceneSnapshot): void {
  const fallbackStampNs = BigInt(Date.now()) * BigInt(NANOSECONDS_PER_MILLISECOND)
  if (snapshot.car !== null) {
    sink.handleEvent({ type: 'car', car: snapshot.car })
  }
  if (snapshot.controlCommand !== null) {
    sink.handleEvent({
      type: 'controlCommand',
      throttle: snapshot.controlCommand.throttle,
      steering: snapshot.controlCommand.steering,
      brake: snapshot.controlCommand.brake,
      stampNs: fallbackStampNs,
    })
  }
  if (snapshot.extraInfo !== null) {
    sink.handleEvent({
      type: 'extraInfo',
      dooCounter: snapshot.extraInfo.dooCounter,
      laps: snapshot.extraInfo.laps,
      stampNs: fallbackStampNs,
    })
  }
  if (snapshot.controllerProbe !== null) {
    sink.handleEvent({
      type: 'controllerProbe',
      probe: { ...snapshot.controllerProbe, stampNs: fallbackStampNs },
    })
  }
  if (snapshot.wheelStates !== null) {
    sink.handleEvent({
      type: 'wheelStates',
      wheelStates: { ...snapshot.wheelStates, stampNs: fallbackStampNs },
    })
  }
  if (snapshot.simTimeSec !== null) {
    sink.handleEvent({
      type: 'simClock',
      simTimeSec: snapshot.simTimeSec,
      stampNs: fallbackStampNs,
    })
  }
  sink.handleEvent({
    type: 'status',
    state: snapshot.connection.state,
    message: snapshot.connection.message,
    receivedAtMs: snapshot.connection.updatedAtMs ?? Date.now(),
  })
}
