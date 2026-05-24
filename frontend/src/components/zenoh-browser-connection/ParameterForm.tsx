import { useState, useEffect, useCallback, useMemo } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import {
  AdapterClient,
  PARAMETER_DOUBLE,
  type Parameter,
  type ParameterDescriptor,
} from '../../lib/adapter-client'
import { purePursuitParameterSchema } from './parameterSchema'
import { PubSubTest } from './PubSubTest'

// ─── Slider thumb styles (can't target pseudo-elements via inline styles) ─────
const SLIDER_CSS = `
  .pp-slider { -webkit-appearance: none; appearance: none; }
  .pp-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 20px; height: 20px; border-radius: 50%;
    background: #e8e8e8; border: 3px solid #c0392b; cursor: pointer;
  }
  .pp-slider::-moz-range-thumb {
    width: 20px; height: 20px; border-radius: 50%;
    background: #e8e8e8; border: 3px solid #c0392b; cursor: pointer; border-style: solid;
  }
  .pp-slider:disabled::-webkit-slider-thumb { background: #2e2e2e; border-color: #444; cursor: default; }
  .pp-slider:disabled::-moz-range-thumb    { background: #2e2e2e; border-color: #444; cursor: default; }
`

interface ParameterFormProps {
  connected: boolean
  routerUrl: string
  session: Session | null
  /** Width of the left navbar in px — panel shifts right by this amount. Default: 240 */
  navbarWidth?: number
}

// ─── LED indicator ────────────────────────────────────────────────────────────
function Led({ on, warn }: { on: boolean; warn?: boolean }) {
  const color = !on ? '#4a1a1a' : warn ? '#f59e0b' : '#22c55e'
  const glow = !on ? 'none' : warn ? '0 0 8px #f59e0b99' : '0 0 8px #22c55e99'
  return (
    <div
      style={{
        width: 10,
        height: 10,
        borderRadius: '50%',
        background: color,
        boxShadow: glow,
        flexShrink: 0,
        transition: 'background .3s, box-shadow .3s',
      }}
    />
  )
}

// ─── Parameter card ───────────────────────────────────────────────────────────
function ParamCard({
  field,
  descriptor,
  inputValue,
  currentValue,
  connected,
  loading,
  isApplying,
  onChange,
  onReset,
}: {
  field: (typeof purePursuitParameterSchema)[number]
  descriptor?: ParameterDescriptor
  inputValue: string
  currentValue: number | null
  connected: boolean
  loading: boolean
  onChange: (val: string) => void
  onReset: () => void
}) {
  const range = descriptor?.floating_point_range?.[0]
  const isReadOnly = descriptor?.read_only ?? false
  const disabled = !connected || loading || isApplying || isReadOnly

  // Bounds always come from the server descriptor; 0/100 are safe pre-fetch fallbacks
  const min = range?.from_value ?? 0
  const max = range?.to_value ?? 100

  const numVal = parseFloat(inputValue)
  const safeVal = isNaN(numVal) ? min : Math.min(max, Math.max(min, numVal))
  const pct = ((safeVal - min) / (max - min)) * 100
  const decimals = (field.step ?? 0.1) < 0.1 ? 2 : 1

  const trackBg = (active: boolean) =>
    `linear-gradient(to right,${active ? '#ff6f00' : '#3a1a1a'} 0%,` +
    `${active ? '#c0392b' : '#3a1a1a'} ${pct.toFixed(2)}%,` +
    `#1e1e28 ${pct.toFixed(2)}%,#1e1e28 100%)`

  return (
    <div
      style={{
        background: '#111114',
        border: `1px solid ${isReadOnly ? '#1c1c22' : '#222230'}`,
        borderRadius: 8,
        padding: '26px 28px',
        opacity: isReadOnly ? 0.55 : 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
      }}
    >
      {/* Label + read-only badge */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 14,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 15,
              letterSpacing: 2,
              color: '#aaa',
              textTransform: 'uppercase',
              fontWeight: 600,
            }}
          >
            {field.label}
          </div>
          {field.unit && (
            <div style={{ fontSize: 14, color: '#666', letterSpacing: 1, marginTop: 4 }}>
              {field.unit}
            </div>
          )}
        </div>
        {isReadOnly && (
          <div
            style={{
              fontSize: 11,
              letterSpacing: 1.5,
              color: '#c07a4a',
              background: '#1e1208',
              border: '1px solid #3a2010',
              borderRadius: 3,
              padding: '4px 10px',
              textTransform: 'uppercase',
            }}
          >
            Read-only
          </div>
        )}
      </div>

      {/* Big value + applied / range metadata */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, marginBottom: 20 }}>
        <div
          style={{
            fontSize: 52,
            fontWeight: 700,
            letterSpacing: -1,
            color: '#ebebeb',
            lineHeight: 1,
            minWidth: 100,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {isNaN(numVal) ? '—' : numVal.toFixed(decimals)}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingBottom: 5 }}>
          <div style={{ fontSize: 16, color: '#777', letterSpacing: 1 }}>
            applied&nbsp;
            <span style={{ color: '#ff6f00', fontWeight: 600 }}>
              {currentValue != null ? currentValue.toFixed(decimals) : '—'}
            </span>
          </div>
          {range != null && (
            <div style={{ fontSize: 14, color: '#555', letterSpacing: 1, marginTop: 2 }}>
              {range.from_value} – {range.to_value}
            </div>
          )}
        </div>
      </div>

      {/* Slider — strictly bounded by descriptor range */}
      <input
        type="range"
        className="pp-slider"
        min={min}
        max={max}
        step={field.step ?? 0.1}
        value={safeVal}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          height: 6,
          outline: 'none',
          cursor: disabled ? 'default' : 'pointer',
          background: trackBg(!disabled),
          marginBottom: 14,
          borderRadius: 3,
        }}
      />

      {/* Reset + percentage */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={onReset}
          disabled={disabled}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            fontFamily: 'inherit',
            fontSize: 14,
            letterSpacing: 1.5,
            textTransform: 'uppercase',
            color: disabled ? '#333' : '#777',
            cursor: disabled ? 'default' : 'pointer',
            transition: 'color .15s',
          }}
        >
          Reset
        </button>
        <div
          style={{
            fontSize: 14,
            color: '#555',
            letterSpacing: 1,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {Math.round(pct)}%
        </div>
      </div>
    </div>
  )
}

// ─── Footer action buttons ────────────────────────────────────────────────────
function ActionButton({
  onClick,
  disabled,
  variant,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  variant: 'refresh' | 'apply'
  children: React.ReactNode
}) {
  const shared: React.CSSProperties = {
    fontFamily: "'Courier New', monospace",
    fontSize: 14,
    letterSpacing: 2,
    textTransform: 'uppercase',
    borderRadius: 5,
    padding: '13px 24px',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.3 : 1,
    transition: 'opacity .15s',
    border: 'none',
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={
        variant === 'apply'
          ? { ...shared, background: '#ff6f00', color: '#fff', fontWeight: 700, flex: 1 }
          : { ...shared, background: 'transparent', border: '1px solid #2a2a38', color: '#666' }
      }
    >
      {children}
    </button>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export function ParameterForm({
  connected,
  routerUrl,
  session,
  navbarWidth = 240,
}: ParameterFormProps) {
  const [authToken, setAuthToken] = useState('')
  const [inputValues, setInputValues] = useState<Record<string, string>>({})
  const [currentValues, setCurrentValues] = useState<Record<string, number | null>>({})
  const [descriptors, setDescriptors] = useState<Record<string, ParameterDescriptor>>({})
  const [loading, setLoading] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const adapterClient = useMemo(() => new AdapterClient(() => session), [session])
  const parameterNames = useMemo(() => purePursuitParameterSchema.map((f) => f.name), [])

  // Inject slider thumb CSS once on mount
  useEffect(() => {
    const tag = document.createElement('style')
    tag.textContent = SLIDER_CSS
    document.head.appendChild(tag)
    return () => {
      document.head.removeChild(tag)
    }
  }, [])

  // Match page background
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = '#080809'
    return () => {
      document.body.style.background = prev
    }
  }, [])

  const fetchParameters = useCallback(
    async (showLoading = true) => {
      if (!connected || !session) return
      if (showLoading) setLoading(true)
      try {
        const [descResp, curResp] = await Promise.all([
          adapterClient.describeParameters(authToken, parameterNames),
          adapterClient.getParameters(authToken, parameterNames),
        ])

        const descriptorMap: Record<string, ParameterDescriptor> = {}
        for (const d of descResp.descriptors) descriptorMap[d.name] = d

        const currentValueMap: Record<string, number | null> = {}
        const inputValueMap: Record<string, string> = {}
        for (const p of curResp.parameters) {
          const v = p.value.double_value ?? null
          currentValueMap[p.name] = v
          inputValueMap[p.name] = v === null ? '' : String(v)
        }

        setDescriptors(descriptorMap)
        setCurrentValues(currentValueMap)
        setInputValues(inputValueMap)
        setMessage((prev) => {
          // only show "loaded" if there is no more important message
          if (prev?.type === 'success' && prev.text.includes('applied')) {
            return prev
          }
          return { type: 'success', text: 'Parameters loaded' }
        })
      } catch (err) {
        setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Fetch failed' })
      } finally {
        if (showLoading) setLoading(false)
      }
    },
    [connected, session, authToken, adapterClient, parameterNames],
  )

  const exportParameters = () => {
    const data = {
      version: 1,
      timestamp: new Date().toISOString(),
      parameters: inputValues,
    }

    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    })

    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = 'zenoh-parameters.json'
    a.click()

    URL.revokeObjectURL(url)
  }

  const importParameters = (file: File) => {
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string)

        if (!parsed.parameters) {
          setMessage({ type: 'error', text: 'Invalid parameter file' })
          return
        }

        setInputValues((prev) => ({
          ...prev,
          ...parsed.parameters,
        }))

        const timestampText = parsed.timestamp
          ? ` (saved ${new Date(parsed.timestamp).toLocaleString()})`
          : ''

        setMessage({
          type: 'success',
          text: `Parameters imported ${timestampText}`,
        })
      } catch {
        setMessage({ type: 'error', text: 'Failed to parse file' })
      }
    }

    reader.readAsText(file)
  }

  const applyParameters = async () => {
    if (!connected || !session) return
    const parameters: Parameter[] = []

    for (const field of purePursuitParameterSchema) {
      const raw = inputValues[field.name]
      const num = Number(raw)

      if (raw === undefined || raw === '' || Number.isNaN(num)) {
        setMessage({ type: 'error', text: `Invalid value for ${field.label}` })
        return
      }

      const range = descriptors[field.name]?.floating_point_range?.[0]
      if (range && (num < range.from_value || num > range.to_value)) {
        setMessage({
          type: 'error',
          text: `${field.label} must be between ${range.from_value} and ${range.to_value}`,
        })
        return
      }

      parameters.push({
        name: field.name,
        value: {
          type: PARAMETER_DOUBLE,
          bool_value: false,
          integer_value: 0,
          double_value: num,
          string_value: '',
          byte_array_value: [],
          bool_array_value: [],
          integer_array_value: [],
          double_array_value: [],
          string_array_value: [],
        },
      })
    }

    setIsApplying(true)
    try {
      await adapterClient.setParameters(authToken, parameters)
      setMessage({ type: 'success', text: 'Parameters applied successfully' })

      await fetchParameters(false)

      setTimeout(() => {
        setMessage((prev) => {
          // don’t overwrite newer errors or messages
          if (prev?.type === 'success') return null
          return prev
        })
      }, 2000)
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Apply failed' })
    } finally {
      setIsApplying(false)
    }
  }

  useEffect(() => {
    if (connected) fetchParameters()
  }, [connected, fetchParameters])

  const font: React.CSSProperties = { fontFamily: "'Courier New', Courier, monospace" }

  return (
    // Offset left by navbar width so it doesn't sit under the sidebar
    <div
      style={{
        position: 'fixed',
        top: 0,
        bottom: 0,
        left: navbarWidth,
        right: 0,
        background: '#0c0c0e',
        color: '#e0e0e0',
        ...font,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div
        style={{
          background: '#111114',
          borderBottom: '1px solid #1e1a1a',
          padding: '14px 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 4, height: 42, background: '#c0392b', flexShrink: 0 }} />
          <div>
            <div
              style={{ fontSize: 13, letterSpacing: 3, color: '#888', textTransform: 'uppercase' }}
            >
              Autonomous Navigation
            </div>
            <div
              style={{
                fontSize: 24,
                letterSpacing: 2.5,
                color: '#e8e8e8',
                fontWeight: 700,
                textTransform: 'uppercase',
                marginTop: 3,
              }}
            >
              Pure Pursuit Control
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Led on={connected} warn={loading} />
            <span
              style={{ fontSize: 14, letterSpacing: 2, color: '#888', textTransform: 'uppercase' }}
            >
              {loading ? 'Busy' : connected ? 'Live' : 'Offline'}
            </span>
          </div>
          <div
            style={{
              background: '#1a1a1d',
              border: '1px solid #2a2a30',
              borderRadius: 4,
              padding: '6px 14px',
              fontSize: 13,
              letterSpacing: 1.5,
              color: '#888',
            }}
          >
            {routerUrl.replace(/^.*?\/\//, '').toUpperCase()}
          </div>
        </div>
      </div>

      {/* ── Scrollable body ──────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {/* Alert banner */}
        {message && (
          <div
            style={{
              padding: '10px 16px',
              borderRadius: 5,
              fontSize: 15,
              letterSpacing: 1,
              flexShrink: 0,
              background: message.type === 'success' ? '#0a1a0a' : '#1a0a0a',
              border: `1px solid ${message.type === 'success' ? '#1a3a1a' : '#3a1a1a'}`,
              color: message.type === 'success' ? '#4a8a4a' : '#8a4a4a',
            }}
          >
            {message.type === 'success' ? '✓  ' : '✗  '}
            {message.text}
          </div>
        )}

        {/* ── Unified grid: auth tile first, then parameter tiles ─────────── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 14,
          }}
        >
          {/* Auth tile — spans full row */}
          <div
            style={{
              gridColumn: '1 / -1',
              background: '#111114',
              border: '1px solid #2a2a3a',
              borderRadius: 8,
              padding: '16px 24px',
              display: 'flex',
              alignItems: 'center',
              gap: 24,
            }}
          >
            {/* Label */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              <div style={{ width: 3, height: 18, background: '#ff6f00', flexShrink: 0 }} />
              <div
                style={{
                  fontSize: 15,
                  letterSpacing: 2,
                  color: '#aaa',
                  textTransform: 'uppercase',
                  fontWeight: 600,
                }}
              >
                Session Auth
              </div>
            </div>

            {/* Divider */}
            <div style={{ width: 1, height: 28, background: '#2a2a38', flexShrink: 0 }} />

            {/* Token label */}
            <div style={{ fontSize: 14, color: '#666', letterSpacing: 1, flexShrink: 0 }}>
              Auth Token
            </div>

            {/* Input — takes remaining width */}
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="Leave blank in debug mode"
              disabled={!connected || loading || isApplying}
              style={{
                flex: 1,
                background: '#0c0c0e',
                border: '1px solid #2e2e3a',
                borderRadius: 4,
                color: '#ccc',
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: 15,
                padding: '10px 14px',
                outline: 'none',
              }}
            />

            {/* Status pill */}
            <div
              style={{
                flexShrink: 0,
                fontSize: 13,
                letterSpacing: 1,
                color: authToken ? '#ff6f00' : '#444',
              }}
            >
              {authToken ? '● Token set' : '○ Debug mode'}
            </div>
          </div>

          {/* Parameter tiles */}
          {purePursuitParameterSchema.map((field) => (
            <ParamCard
              key={field.name}
              field={field}
              descriptor={descriptors[field.name]}
              inputValue={inputValues[field.name] ?? ''}
              currentValue={currentValues[field.name] ?? null}
              connected={connected}
              loading={loading}
              onChange={(val) => setInputValues((prev) => ({ ...prev, [field.name]: val }))}
              isApplying={isApplying}
              onReset={() => {
                const cv = currentValues[field.name]
                setInputValues((prev) => ({ ...prev, [field.name]: cv == null ? '' : String(cv) }))
              }}
            />
          ))}
        </div>

        {/* ── Divider ─────────────────────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, margin: '8px 0' }}>
          <div style={{ flex: 1, height: 1, background: '#1a1a22' }} />
          <div
            style={{ fontSize: 10, letterSpacing: 3, color: '#333', textTransform: 'uppercase' }}
          >
            Telemetry
          </div>
          <div style={{ flex: 1, height: 1, background: '#1a1a22' }} />
        </div>

        {/* ── Live telemetry ────────────────────────────────────────────────────────────── */}
        <PubSubTest session={session} connected={connected} />
      </div>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <div
        style={{
          padding: '14px 28px',
          borderTop: '1px solid #1a1a1f',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: '#0e0e11',
          flexShrink: 0,
        }}
      >
        <input
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          id="import-file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) importParameters(file)
          }}
        />
        <ActionButton
          variant="refresh"
          onClick={fetchParameters}
          disabled={!connected || loading || isApplying}
        >
          {loading ? '↺  Fetching…' : '↺  Refresh'}
        </ActionButton>
        <ActionButton
          variant="apply"
          onClick={applyParameters}
          disabled={!connected || loading || isApplying}
        >
          {loading ? '⏳  Applying…' : '▶  Apply Parameters'}
        </ActionButton>
        <ActionButton variant="refresh" onClick={exportParameters} disabled={!connected}>
          Export
        </ActionButton>

        <ActionButton
          variant="refresh"
          onClick={() => document.getElementById('import-file')?.click()}
          disabled={!connected}
        >
          Import
        </ActionButton>
        <span style={{ fontSize: 13, letterSpacing: 1, color: '#555', marginLeft: 'auto' }}>
          {routerUrl}
        </span>
      </div>
    </div>
  )
}
