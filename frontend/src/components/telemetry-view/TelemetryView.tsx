import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import { loadBrowserContract } from '../../zenoh/browserContract'
import { LiveStream } from '../../zenoh/liveStream'
import { rerunEpochMsFromLocation } from '../../zenoh/config'
import { useRecordingGuard } from '../../context/RecordingGuardContext'
import { useZenohSession } from '../../context/useZenohSession'
import { NANOSECONDS_PER_MILLISECOND } from '../../constants'
import '../../styles.css'

export default function TelemetryView({ isVisible }: { isVisible: boolean }) {
  const { t } = useTranslation()
  const { isRecordingRef, stopRecordingRef } = useRecordingGuard()
  const { routerUrl } = useZenohSession()
  const zenohUrl = routerUrl
  const rerunEpochMs = useMemo(() => rerunEpochMsFromLocation(window.location), [])
  const sceneStateRef = useRef(new SceneState())
  const rerunPanelRef = useRef<RerunPanelHandle>(null)
  const recordingSinkRef = useRef<VisualizationSink | null>(null)
  const streamRef = useRef<LiveStream | null>(null)
  const isVisibleRef = useRef(isVisible)
  const latestSnapshotRef = useRef<SceneSnapshot>(new SceneState().getSnapshot())
  const frameScheduledRef = useRef(false)
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(new SceneState().getSnapshot())
  const [rerunStatus, setRerunStatus] = useState<RerunSinkStatus>({
    state: 'ready',
    message: t('telemetryView.startingRerunViewer'),
  })
  const [isRecording, setIsRecording] = useState(false)
  const [rerunEpochId, setRerunEpochId] = useState(0)
  const [rerunEpochStartedAtMs, setRerunEpochStartedAtMs] = useState<number | null>(null)
  const [transitionFrame, setTransitionFrame] = useState<string | null>(null)

  const scheduleUpdate = useCallback((nextSnapshot: SceneSnapshot) => {
    latestSnapshotRef.current = nextSnapshot
    if (!frameScheduledRef.current) {
      frameScheduledRef.current = true
      requestAnimationFrame(() => {
        frameScheduledRef.current = false
        setSnapshot(latestSnapshotRef.current)
      })
    }
  }, [])

  const handleSceneEvent = useCallback(
    (event: SceneEvent) => {
      if (!isVisibleRef.current) {
        return
      }
      const { snapshot: nextSnapshot, changed } = sceneStateRef.current.apply(event)
      if (changed) {
        scheduleUpdate(nextSnapshot)
      }
      // Only forward to recording sink when a recording is active
      void recordingSinkRef.current?.handleEvent(event)
    },
    [scheduleUpdate],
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
    recordingSinkRef.current?.dispose?.()
    recordingSinkRef.current = null
    isRecordingRef.current = false
    setIsRecording(false)
  }, [isRecordingRef])

  useEffect(() => {
    isVisibleRef.current = isVisible
  }, [isVisible])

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
    if (!isVisible) {
      void streamRef.current?.stop()
      streamRef.current = null
      return
    }

    let stream: LiveStream | null = null
    let cancelled = false

    async function startStream() {
      try {
        const contract = await loadBrowserContract()
        if (cancelled) {
          return
        }
        stream = new LiveStream(zenohUrl, contract, {
          onEvent: handleSceneEvent,
          onStatus: (state, message) => {
            handleSceneEvent({ type: 'status', state, message, receivedAtMs: Date.now() })
          },
        })
        await stream.start()
        if (cancelled) {
          await stream.stop()
        } else {
          streamRef.current = stream
        }
      } catch (error) {
        if (cancelled) return
        const message = error instanceof Error ? error.message : String(error)
        handleSceneEvent({ type: 'status', state: 'error', message, receivedAtMs: Date.now() })
      }
    }

    void startStream()
    return () => {
      cancelled = true
      void stream?.stop()
      recordingSinkRef.current?.dispose?.()
      recordingSinkRef.current = null
      streamRef.current = null
    }
  }, [handleSceneEvent, isVisible, zenohUrl])

  return (
    <Box sx={{ height: 'calc(100vh - var(--prism-app-bar-height))', p: 3 }}>
      <Box sx={{ display: 'flex', height: '100%', gap: 2 }}>
        <Box sx={{ flex: 1, position: 'relative', minWidth: 0, overflow: 'auto' }}>
          <RerunPanel
            ref={rerunPanelRef}
            rotationToken={rerunEpochId}
            onSinkReady={handleSinkReady}
            onStatus={handleRerunStatus}
            onTransitionFrame={setTransitionFrame}
          />
          {transitionFrame !== null ? (
            <div className="rerun-transition-overlay">
              <img alt="" className="rerun-transition-frame" src={transitionFrame} />
            </div>
          ) : null}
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
              status={snapshot.connection.state as ConnectionStatusType}
              message={snapshot.connection.message}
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
