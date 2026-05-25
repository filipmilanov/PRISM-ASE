import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'

import { ConnectionStatusBadge, type ConnectionStatusType } from '../shared/ConnectionStatusBadge'
import { TelemetryCards } from './TelemetryCards'
import { TopicFreshness } from './TopicFreshness'
import { UrlConfig } from './UrlConfig'
import type { SceneEvent, VisualizationSink } from './domain/sceneEvents'
import { SceneState, type SceneSnapshot } from './domain/sceneState'
import { RerunPanel } from './rerun/RerunPanel'
import type { RerunSinkStatus } from './rerun/RerunSink'
import { loadBrowserContract } from '../../zenoh/browserContract'
import { LiveStream } from '../../zenoh/liveStream'
import { rerunEpochMsFromLocation, zenohUrlFromLocation } from '../../zenoh/zenohUrl'
import '../../styles.css'

export default function TelemetryView() {
  const zenohUrl = useMemo(() => zenohUrlFromLocation(window.location), [])
  const rerunEpochMs = useMemo(() => rerunEpochMsFromLocation(window.location), [])
  const sceneStateRef = useRef(new SceneState())
  const sinkRef = useRef<VisualizationSink | null>(null)
  const pauseBufferRef = useRef<SceneEvent[]>([])
  const streamPausedRef = useRef(false)
  const resumingRef = useRef(false)
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(new SceneState().getSnapshot())
  const [rerunStatus, setRerunStatus] = useState<RerunSinkStatus>({
    state: 'ready',
    message: 'Starting Rerun viewer',
  })
  const [streamPaused, setStreamPaused] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [rerunEpochId, setRerunEpochId] = useState(0)
  const [rerunEpochStartedAtMs, setRerunEpochStartedAtMs] = useState<number | null>(null)
  const [transitionFrame, setTransitionFrame] = useState<string | null>(null)
  const [panelCollapsed, setPanelCollapsed] = useState(false)
  const rerunEpochRemainingMs =
    rerunEpochMs !== null && rerunEpochStartedAtMs !== null
      ? Math.max(0, rerunEpochMs - (nowMs - rerunEpochStartedAtMs))
      : null

  const handleSceneEvent = useCallback((event: SceneEvent) => {
    const { snapshot: nextSnapshot, changed } = sceneStateRef.current.apply(event)
    if (changed) {
      setSnapshot(nextSnapshot)
    }
    if (streamPausedRef.current || resumingRef.current) {
      pauseBufferRef.current.push(event)
      return
    }
    void sinkRef.current?.handleEvent(event)
  }, [])

  const handleRerunStatus = useCallback((status: RerunSinkStatus) => {
    setRerunStatus(status)
  }, [])

  const handleSinkReady = useCallback((sink: VisualizationSink | null) => {
    sinkRef.current = sink
    if (sink !== null) {
      setRerunEpochStartedAtMs(Date.now())
      replaySnapshotToSink(sink, sceneStateRef.current.getSnapshot())
      setTransitionFrame(null)
    }
  }, [])

  const rotateRerunEpoch = useCallback(() => {
    setRerunEpochStartedAtMs(null)
    setRerunEpochId((epochId) => epochId + 1)
  }, [])

  const pauseStream = useCallback(() => {
    streamPausedRef.current = true
    setStreamPaused(true)
  }, [])

  const resumeStream = useCallback(() => {
    if (!streamPausedRef.current || resumingRef.current) {
      return
    }
    resumingRef.current = true
    void flushPausedEvents({
      getSink: () => sinkRef.current,
      onComplete: () => {
        resumingRef.current = false
        streamPausedRef.current = false
        setStreamPaused(false)
      },
      pausedEventsRef: pauseBufferRef,
    })
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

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
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        handleSceneEvent({ type: 'status', state: 'error', message, receivedAtMs: Date.now() })
      }
    }

    void startStream()
    return () => {
      cancelled = true
      void stream?.stop()
    }
  }, [handleSceneEvent, zenohUrl])

  return (
    <Box sx={{ display: 'flex', height: 'calc(100vh - 64px)', gap: 2, position: 'relative' }}>
      <Box sx={{ flex: 1, position: 'relative', minWidth: 0 }}>
        <RerunPanel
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
          width: panelCollapsed ? 0 : 320,
          flexShrink: 0,
          display: panelCollapsed ? 'none' : 'flex',
          flexDirection: 'column',
          gap: 2,
          overflowY: 'auto',
          overflowX: 'hidden',
          transition: 'width 0.3s ease',
          position: 'relative',
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="contained" onClick={streamPaused ? resumeStream : pauseStream}>
            {streamPaused ? 'Resume' : 'Pause'}
          </Button>
        </Box>
        <Paper sx={{ p: 2 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Connection Status
          </Typography>
          <ConnectionStatusBadge
            label="Zenoh"
            status={snapshot.connection.state as ConnectionStatusType}
            message={snapshot.connection.message}
          />
          <ConnectionStatusBadge
            label="Rerun"
            status={rerunStatus.state === 'ready' ? 'ready' : 'error'}
            message={rerunStatus.message}
          />
        </Paper>
        <TelemetryCards snapshot={snapshot} />
        <TopicFreshness snapshot={snapshot} nowMs={nowMs} />
        <UrlConfig
          rerunEpochId={rerunEpochId + 1}
          rerunEpochMs={rerunEpochMs}
          rerunEpochRemainingMs={rerunEpochRemainingMs}
          zenohUrl={zenohUrl}
        />
      </Box>
      <IconButton
        onClick={() => setPanelCollapsed(!panelCollapsed)}
        sx={{
          position: 'absolute',
          right: panelCollapsed ? 8 : 328,
          top: '50%',
          transform: 'translateY(-50%)',
          bgcolor: 'background.paper',
          border: 1,
          borderColor: 'divider',
          transition: 'right 0.3s ease',
          '&:hover': {
            bgcolor: 'action.hover',
          },
          zIndex: 1,
        }}
      >
        {panelCollapsed ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </IconButton>
    </Box>
  )
}

function replaySnapshotToSink(sink: VisualizationSink, snapshot: SceneSnapshot): void {
  if (snapshot.cones.length > 0) {
    sink.handleEvent({ type: 'cones', cones: snapshot.cones, stampNs: null })
  }
  if (snapshot.centerline.length > 0) {
    sink.handleEvent({ type: 'centerline', path: snapshot.centerline, stampNs: null })
  }
  if (snapshot.car !== null) {
    sink.handleEvent({ type: 'car', car: snapshot.car })
  }
  sink.handleEvent({
    type: 'status',
    state: snapshot.connection.state,
    message: snapshot.connection.message,
    receivedAtMs: snapshot.connection.updatedAtMs ?? Date.now(),
  })
}

async function flushPausedEvents({
  getSink,
  onComplete,
  pausedEventsRef,
}: {
  getSink: () => VisualizationSink | null
  onComplete: () => void
  pausedEventsRef: { current: SceneEvent[] }
}): Promise<void> {
  try {
    const sink = getSink()
    if (sink === null) {
      return
    }
    while (pausedEventsRef.current.length > 0) {
      const buffered = pausedEventsRef.current
      pausedEventsRef.current = []
      for (const event of buffered) {
        await sink.handleEvent(event)
      }
    }
  } finally {
    onComplete()
  }
}
