import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppShell } from "./components/AppShell";
import { ConnectionStatus } from "./components/ConnectionStatus";
import { TelemetryCards } from "./components/TelemetryCards";
import { TopicFreshness } from "./components/TopicFreshness";
import { UrlConfig } from "./components/UrlConfig";
import type { SceneEvent, VisualizationSink } from "./domain/sceneEvents";
import { SceneState, type SceneSnapshot } from "./domain/sceneState";
import { RerunPanel } from "./rerun/RerunPanel";
import type { RerunSinkStatus } from "./rerun/RerunSink";
import { loadBrowserContract } from "./zenoh/browserContract";
import { LiveStream } from "./zenoh/liveStream";
import { rerunEpochMsFromLocation, zenohUrlFromLocation } from "./zenoh/zenohUrl";

export function App() {
  const zenohUrl = useMemo(() => zenohUrlFromLocation(window.location), []);
  const rerunEpochMs = useMemo(() => rerunEpochMsFromLocation(window.location), []);
  const sceneStateRef = useRef(new SceneState());
  const sinkRef = useRef<VisualizationSink | null>(null);
  const pauseBufferRef = useRef<SceneEvent[]>([]);
  const streamPausedRef = useRef(false);
  const resumingRef = useRef(false);
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(() => sceneStateRef.current.getSnapshot());
  const [rerunStatus, setRerunStatus] = useState<RerunSinkStatus>({
    state: "ready",
    message: "Starting Rerun viewer",
  });
  const [streamPaused, setStreamPaused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rerunEpochId, setRerunEpochId] = useState(0);
  const [rerunEpochStartedAtMs, setRerunEpochStartedAtMs] = useState<number | null>(null);
  const [transitionFrame, setTransitionFrame] = useState<string | null>(null);
  const rerunEpochRemainingMs =
    rerunEpochMs !== null && rerunEpochStartedAtMs !== null
      ? Math.max(0, rerunEpochMs - (nowMs - rerunEpochStartedAtMs))
      : null;

  const handleSceneEvent = useCallback((event: SceneEvent) => {
    const { snapshot: nextSnapshot, changed } = sceneStateRef.current.apply(event);
    if (changed) {
      setSnapshot(nextSnapshot);
    }
    if (streamPausedRef.current || resumingRef.current) {
      pauseBufferRef.current.push(event);
      return;
    }
    void sinkRef.current?.handleEvent(event);
  }, []);

  const handleRerunStatus = useCallback((status: RerunSinkStatus) => {
    setRerunStatus(status);
  }, []);

  const handleSinkReady = useCallback((sink: VisualizationSink | null) => {
    sinkRef.current = sink;
    if (sink !== null) {
      setRerunEpochStartedAtMs(Date.now());
      replaySnapshotToSink(sink, sceneStateRef.current.getSnapshot());
      setTransitionFrame(null);
    }
  }, []);

  const rotateRerunEpoch = useCallback(() => {
    setRerunEpochStartedAtMs(null);
    setRerunEpochId((epochId) => epochId + 1);
  }, []);

  const pauseStream = useCallback(() => {
    streamPausedRef.current = true;
    setStreamPaused(true);
  }, []);

  const resumeStream = useCallback(() => {
    if (!streamPausedRef.current || resumingRef.current) {
      return;
    }
    resumingRef.current = true;
    void flushPausedEvents({
      getSink: () => sinkRef.current,
      onComplete: () => {
        resumingRef.current = false;
        streamPausedRef.current = false;
        setStreamPaused(false);
      },
      pausedEventsRef: pauseBufferRef,
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (rerunEpochMs === null || rerunEpochStartedAtMs === null) {
      return;
    }

    const elapsedMs = Date.now() - rerunEpochStartedAtMs;
    const remainingMs = Math.max(0, rerunEpochMs - elapsedMs);
    const timer = window.setTimeout(rotateRerunEpoch, remainingMs);

    return () => window.clearTimeout(timer);
  }, [rerunEpochMs, rerunEpochStartedAtMs, rotateRerunEpoch]);

  useEffect(() => {
    let stream: LiveStream | null = null;
    let cancelled = false;

    async function startStream() {
      try {
        const contract = await loadBrowserContract();
        if (cancelled) {
          return;
        }
        stream = new LiveStream(zenohUrl, contract, {
          onEvent: handleSceneEvent,
          onStatus: (state, message) => {
            handleSceneEvent({ type: "status", state, message, receivedAtMs: Date.now() });
          },
        });
        await stream.start();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        handleSceneEvent({ type: "status", state: "error", message, receivedAtMs: Date.now() });
      }
    }

    void startStream();
    return () => {
      cancelled = true;
      void stream?.stop();
    };
  }, [handleSceneEvent, zenohUrl]);

  return (
    <AppShell
      title="PRISM Rerun Visualization Prototype"
      state={snapshot.connection.state}
      action={
        <button
          className="topbar-button"
          onClick={streamPaused ? resumeStream : pauseStream}
          type="button"
        >
          {streamPaused ? "Resume" : "Pause"}
        </button>
      }
    >
      <main className="workspace">
        <section className="viewer-column">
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
        </section>
        <aside className="sidebar">
          <ConnectionStatus snapshot={snapshot} rerunStatus={rerunStatus} />
          <TelemetryCards snapshot={snapshot} />
          <TopicFreshness snapshot={snapshot} nowMs={nowMs} />
          <UrlConfig
            rerunEpochId={rerunEpochId + 1}
            rerunEpochMs={rerunEpochMs}
            rerunEpochRemainingMs={rerunEpochRemainingMs}
            zenohUrl={zenohUrl}
          />
        </aside>
      </main>
    </AppShell>
  );
}

function replaySnapshotToSink(sink: VisualizationSink, snapshot: SceneSnapshot): void {
  if (snapshot.cones.length > 0) {
    sink.handleEvent({ type: "cones", cones: snapshot.cones, stampNs: null });
  }
  if (snapshot.centerline.length > 0) {
    sink.handleEvent({ type: "centerline", path: snapshot.centerline, stampNs: null });
  }
  if (snapshot.car !== null) {
    sink.handleEvent({ type: "car", car: snapshot.car });
  }
  sink.handleEvent({
    type: "status",
    state: snapshot.connection.state,
    message: snapshot.connection.message,
    receivedAtMs: snapshot.connection.updatedAtMs ?? Date.now(),
  });
}

async function flushPausedEvents({
  getSink,
  onComplete,
  pausedEventsRef,
}: {
  getSink: () => VisualizationSink | null;
  onComplete: () => void;
  pausedEventsRef: { current: SceneEvent[] };
}): Promise<void> {
  try {
    const sink = getSink();
    if (sink === null) {
      return;
    }
    while (pausedEventsRef.current.length > 0) {
      const buffered = pausedEventsRef.current;
      pausedEventsRef.current = [];
      for (const event of buffered) {
        await sink.handleEvent(event);
      }
    }
  } finally {
    onComplete();
  }
}
