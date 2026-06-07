import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { WebViewer } from '@rerun-io/web-viewer'

import { RerunSink, type RerunSinkStatus } from './RerunSink'
import { createBrowserRerunEncoder } from './RerunEncoder'
import type { VisualizationSink } from '../domain/sceneEvents'
import { VIEWER_START_TIMEOUT_MS } from '../../../constants'

const RECORDING_NAME = 'prism-recording'

type Props = {
  rotationToken: number
  onSinkReady: (sink: RerunSink | null) => void
  onStatus: (status: RerunSinkStatus) => void
  onTransitionFrame: (dataUrl: string | null) => void
}

export interface RerunPanelHandle {
  createRecordingSink(segmentName: string): Promise<VisualizationSink>
}

export const RerunPanel = forwardRef<RerunPanelHandle, Props>(function RerunPanel(
  { onSinkReady, onStatus, onTransitionFrame, rotationToken },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewerRef = useRef<WebViewer | null>(null)

  useImperativeHandle(
    ref,
    () => ({
      async createRecordingSink(segmentName: string): Promise<VisualizationSink> {
        const viewer = viewerRef.current
        if (viewer === null) {
          throw new Error('Rerun viewer not ready yet')
        }
        const encoder = await createBrowserRerunEncoder(RECORDING_NAME, segmentName)
        const channel = viewer.open_channel(segmentName)
        return new RerunSink(
          channel,
          (status) => {
            if (status.state === 'error') {
              console.error('[RerunSink recording] encoding error:', status.message)
            }
          },
          encoder,
        )
      },
    }),
    [],
  )

  useEffect(() => {
    let cancelled = false

    async function startViewer() {
      if (!containerRef.current) {
        return
      }
      try {
        const blueprintUrl = new URL('/blueprints/layout.rbl', window.location.origin).toString()
        const viewer = new WebViewer()
        viewerRef.current = viewer
        const startPromise = viewer.start(blueprintUrl, containerRef.current, {
          width: '100%',
          height: '100%',
          hide_welcome_screen: true,
          theme: 'dark',
        })
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('Rerun viewer start timed out after 15s')),
            VIEWER_START_TIMEOUT_MS,
          ),
        )
        await Promise.race([startPromise, timeoutPromise])
        if (cancelled || viewerRef.current !== viewer) {
          viewer.stop()
          return
        }
        onSinkReady(null)
        onTransitionFrame(null)
        onStatus({ state: 'ready', message: 'Rerun viewer ready' })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        onTransitionFrame(null)
        onStatus({ state: 'error', message })
        onSinkReady(null)
      }
    }

    void startViewer()

    return () => {
      cancelled = true
      const frame = viewerRef.current?.canvas?.toDataURL() ?? null
      onTransitionFrame(frame)
      onSinkReady(null)
      viewerRef.current?.stop()
      viewerRef.current = null
    }
  }, [onSinkReady, onStatus, onTransitionFrame, rotationToken])

  return (
    <div className="rerun-panel-wrap">
      <div className="rerun-panel" ref={containerRef} />
    </div>
  )
})
