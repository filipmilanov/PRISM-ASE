import { useEffect, useRef } from "react";
import { WebViewer } from "@rerun-io/web-viewer";
import type { LogChannel } from "@rerun-io/web-viewer";

import { RerunSink, type RerunSinkStatus } from "./RerunSink";
import { createBrowserRerunEncoder, type BrowserRerunEncoder } from "./RerunEncoder";
const RECORDING_ID = "prism-viz-rerun";

type Props = {
  rotationToken: number;
  onSinkReady: (sink: RerunSink | null) => void;
  onStatus: (status: RerunSinkStatus) => void;
  onTransitionFrame: (dataUrl: string | null) => void;
};

export function RerunPanel({ onSinkReady, onStatus, onTransitionFrame, rotationToken }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<WebViewer | null>(null);
  const channelRef = useRef<LogChannel | null>(null);
  const sinkRef = useRef<RerunSink | null>(null);
  const encoderRef = useRef<BrowserRerunEncoder | null>(null);
  const installationSeqRef = useRef(0);

  async function ensureEncoder() {
    encoderRef.current ??= await createBrowserRerunEncoder();
    return encoderRef.current;
  }

  useEffect(() => {
    let cancelled = false;

    async function startViewer() {
      if (!containerRef.current) {
        return;
      }
      try {
        const blueprintUrl = new URL("/blueprints/layout.rbl", window.location.origin).toString();
        const viewer = new WebViewer();
        viewerRef.current = viewer;
        await viewer.start(blueprintUrl, containerRef.current, {
          width: "100%",
          height: "100%",
          hide_welcome_screen: true,
          theme: "dark",
        });
        if (cancelled || viewerRef.current !== viewer) {
          viewer.stop();
          return;
        }
        await installRerunSink(viewer);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        onTransitionFrame(null);
        onStatus({ state: "error", message });
        onSinkReady(null);
      }
    }

    async function installRerunSink(viewer: WebViewer) {
      const installationSeq = ++installationSeqRef.current;
      const previousSink = sinkRef.current;
      const encoder = await ensureEncoder();

      const channel = viewer.open_channel("prism-live");
      channelRef.current = channel;
      if (cancelled || installationSeq !== installationSeqRef.current || viewerRef.current !== viewer) {
        channel.close();
        return;
      }

      const sink = new RerunSink(channel, onStatus, encoder);
      sinkRef.current = sink;
      onSinkReady(sink);
      viewer.set_active_recording_id(RECORDING_ID);
      onTransitionFrame(null);
      onStatus({ state: "ready", message: "Rerun viewer started; browser RRD encoder ready" });

      previousSink?.dispose();
    }

    void startViewer();

    return () => {
      cancelled = true;
      const frame = viewerRef.current?.canvas?.toDataURL() ?? null;
      onTransitionFrame(frame);
      onSinkReady(null);
      sinkRef.current?.dispose();
      sinkRef.current = null;
      channelRef.current = null;
      viewerRef.current?.stop();
      viewerRef.current = null;
    };
  }, [onSinkReady, onStatus, onTransitionFrame, rotationToken]);

  return (
    <div className="rerun-panel-wrap">
      <div className="rerun-panel" ref={containerRef} />
    </div>
  );
}
