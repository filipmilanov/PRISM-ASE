import { useState } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import {
  pauseSimulation,
  resetSimulation,
  loadTrack,
  loadRandomTrack,
} from '../lib/simControl'

interface Props {
  session: Session | null
  connected: boolean
}

export function SimControlPanel({ session, connected }: Props) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [paused, setPaused] = useState(false)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  // Load track form
  const [trackJson, setTrackJson] = useState('')
  // Load random track form
  const [randLength, setRandLength] = useState('200')
  const [randWidth, setRandWidth] = useState('5')
  const [randSeed, setRandSeed] = useState('42')

  const call = async (fn: () => Promise<{ success: boolean; message: string }>) => {
    if (!session) return
    setBusy(true)
    setResult(null)
    try {
      const r = await fn()
      setResult({ type: r.success ? 'success' : 'error', text: r.message })
    } catch (err) {
      setResult({ type: 'error', text: err instanceof Error ? err.message : 'RPC failed' })
    } finally {
      setBusy(false)
    }
  }

  if (!connected) {
    return (
      <section className="sim-control-panel">
        <h2>Simulation Control</h2>
        <p className="sim-unavailable">Zenoh disconnected — sim control unavailable.</p>
      </section>
    )
  }

  return (
    <section className="sim-control-panel">
      <h2>Simulation Control</h2>

      <div className="sim-control-grid">
        {/* Pause / Resume */}
        <div className="sim-card">
          <h3>Pause / Resume</h3>
          <div className="sim-card-body">
            <button
              className={`sim-btn ${paused ? 'sim-btn-go' : 'sim-btn-warn'}`}
              onClick={() => call(async () => {
                const r = await pauseSimulation(session!, !paused)
                if (r.success) setPaused(!paused)
                return r
              })}
              disabled={busy}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            {paused && <span className="sim-paused-badge">paused</span>}
          </div>
        </div>

        {/* Reset */}
        <div className="sim-card">
          <h3>Reset</h3>
          <div className="sim-card-body">
            {showResetConfirm ? (
              <span className="sim-confirm-wrap">
                <button
                  className="sim-btn sim-btn-danger"
                  onClick={() => {
                    setShowResetConfirm(false)
                    call(() => resetSimulation(session!))
                  }}
                  disabled={busy}
                >
                  Confirm Reset
                </button>
                <button
                  className="sim-btn sim-btn-ghost"
                  onClick={() => setShowResetConfirm(false)}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                className="sim-btn sim-btn-danger"
                onClick={() => setShowResetConfirm(true)}
                disabled={busy}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Load Track */}
        <div className="sim-card sim-card-wide">
          <h3>Load Track</h3>
          <div className="sim-card-body">
            <textarea
              className="sim-textarea"
              rows={4}
              placeholder='Paste track JSON here...'
              value={trackJson}
              onChange={e => setTrackJson(e.target.value)}
              disabled={busy}
            />
            <button
              className="sim-btn sim-btn-primary"
              onClick={() => call(() => loadTrack(session!, trackJson))}
              disabled={busy || !trackJson.trim()}
            >
              Load Track
            </button>
          </div>
        </div>

        {/* Load Random Track */}
        <div className="sim-card sim-card-wide">
          <h3>Load Random Track</h3>
          <div className="sim-card-body sim-random-form">
            <label className="sim-label">
              Length
              <input
                className="sim-input"
                type="number"
                value={randLength}
                onChange={e => setRandLength(e.target.value)}
                disabled={busy}
                min={1}
                step={1}
              />
            </label>
            <label className="sim-label">
              Width
              <input
                className="sim-input"
                type="number"
                value={randWidth}
                onChange={e => setRandWidth(e.target.value)}
                disabled={busy}
                min={0.1}
                step={0.1}
              />
            </label>
            <label className="sim-label">
              Seed
              <input
                className="sim-input"
                type="number"
                value={randSeed}
                onChange={e => setRandSeed(e.target.value)}
                disabled={busy}
                step={1}
              />
            </label>
            <button
              className="sim-btn sim-btn-primary"
              onClick={() => call(() => loadRandomTrack(session!, Number(randLength), Number(randWidth), Number(randSeed)))}
              disabled={busy}
            >
              Generate
            </button>
          </div>
        </div>
      </div>

      {result && (
        <div className={`sim-result ${result.type}`}>
          {result.text}
        </div>
      )}

      {busy && <div className="sim-busy">Calling service...</div>}
    </section>
  )
}
