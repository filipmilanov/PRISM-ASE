import { useState } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader } from '../../lib/cdr'

interface CarState {
  header: {
    stamp: { sec: number; nanosec: number }
    frame_id: string
  }
  pose: {
    position: { x: number; y: number; z: number }
    orientation: { x: number; y: number; z: number; w: number }
  }
  velocity: {
    linear: { x: number; y: number; z: number }
    angular: { x: number; y: number; z: number }
  }
  current_steering_angle: number
}

interface PubSubTestProps {
  session: Session | null
  connected: boolean
}

const FONT = "'Courier New', Courier, monospace"
const MAX_MESSAGES = 500
const SUBSCRIBE_KEY = '42/carstate/**'

// ─── Single live-value tile ───────────────────────────────────────────────────
function LiveTile({
  label,
  value,
  unit,
  active,
}: {
  label: string
  value: string
  unit: string
  active: boolean
}) {
  return (
    <div
      style={{
        background: '#111114',
        border: `1px solid ${active ? '#222230' : '#1c1c22'}`,
        borderRadius: 8,
        padding: '26px 28px',
        display: 'flex',
        flexDirection: 'column',
        opacity: active ? 1 : 0.4,
      }}
    >
      <div
        style={{
          fontSize: 15,
          letterSpacing: 2,
          color: '#aaa',
          textTransform: 'uppercase',
          fontWeight: 600,
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 14, color: '#666', letterSpacing: 1, marginBottom: 20 }}>{unit}</div>
      <div
        style={{
          fontSize: 52,
          fontWeight: 700,
          letterSpacing: -1,
          color: active ? '#ebebeb' : '#444',
          lineHeight: 1,
          fontVariantNumeric: 'tabular-nums',
          fontFamily: FONT,
        }}
      >
        {value}
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export function PubSubTest({ session, connected }: PubSubTestProps) {
  const [messages, setMessages] = useState<CarState[]>([])
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [subscriber, setSubscriber] = useState<{ undeclare: () => Promise<void> } | null>(null)

  const latest = messages[messages.length - 1] ?? null
  const carStateReader = getReader('prism_msgs/CarState')

  const startSubscription = async () => {
    if (!session) {
      setError('No active session')
      return
    }
    try {
      const sub = await session.declareSubscriber(SUBSCRIBE_KEY, {
        handler: (sample) => {
          try {
            const bytes = sample.payload().toBytes()
            const carState = carStateReader.readMessage(bytes) as CarState
            setMessages((prev) => [...prev, carState].slice(-MAX_MESSAGES))
            setError(null)
          } catch (err) {
            setError(`Deserialize error: ${err instanceof Error ? err.message : 'unknown'}`)
          }
        },
      })
      setSubscriber(sub)
      setIsSubscribed(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subscription failed')
    }
  }

  const stopSubscription = async () => {
    try {
      await subscriber?.undeclare()
    } catch (err) {
      console.warn('[PubSubTest] undeclare error', err)
    }
    setSubscriber(null)
    setIsSubscribed(false)
  }

  const clearMessages = () => setMessages([])

  // Formatted live values (—— when no data yet)
  const linVel = latest ? latest.velocity.linear.x.toFixed(2) : '——'
  const steer = latest ? latest.current_steering_angle.toFixed(3) : '——'
  const posX = latest ? latest.pose.position.x.toFixed(2) : '——'
  const posY = latest ? latest.pose.position.y.toFixed(2) : '——'
  const angVel = latest ? latest.velocity.angular.z.toFixed(3) : '——'
  const frameId = latest ? latest.header.frame_id : '——'

  return (
    <div style={{ fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ── Section header ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 3, height: 28, background: '#ff6f00', flexShrink: 0 }} />
          <div>
            <div
              style={{ fontSize: 11, letterSpacing: 3, color: '#666', textTransform: 'uppercase' }}
            >
              Live Telemetry
            </div>
            <div
              style={{
                fontSize: 18,
                letterSpacing: 2,
                color: '#e8e8e8',
                fontWeight: 700,
                textTransform: 'uppercase',
                marginTop: 2,
              }}
            >
              Car State
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Message counter */}
          {messages.length > 0 && (
            <div
              style={{
                background: '#111114',
                border: '1px solid #222230',
                borderRadius: 4,
                padding: '5px 12px',
                fontSize: 13,
                letterSpacing: 1,
                color: '#888',
              }}
            >
              {messages.length.toLocaleString()} msg
            </div>
          )}

          {/* Frame ID chip */}
          {latest && (
            <div
              style={{
                background: '#1a1a1d',
                border: '1px solid #2a2a30',
                borderRadius: 4,
                padding: '5px 12px',
                fontSize: 13,
                letterSpacing: 1.5,
                color: '#888',
              }}
            >
              {frameId.toUpperCase()}
            </div>
          )}

          {/* Subscribe / Unsubscribe buttons */}
          <button
            onClick={startSubscription}
            disabled={!connected || isSubscribed}
            style={{
              fontFamily: FONT,
              fontSize: 14,
              letterSpacing: 2,
              textTransform: 'uppercase',
              borderRadius: 5,
              padding: '9px 18px',
              border: 'none',
              cursor: !connected || isSubscribed ? 'default' : 'pointer',
              opacity: !connected || isSubscribed ? 0.35 : 1,
              background: isSubscribed ? '#1a3a1a' : '#ff6f00',
              color: isSubscribed ? '#4a8a4a' : '#fff',
              fontWeight: 700,
              transition: 'all .15s',
            }}
          >
            {isSubscribed ? '● Subscribed' : '▶ Subscribe'}
          </button>

          <button
            onClick={stopSubscription}
            disabled={!isSubscribed}
            style={{
              fontFamily: FONT,
              fontSize: 14,
              letterSpacing: 2,
              textTransform: 'uppercase',
              borderRadius: 5,
              padding: '9px 18px',
              background: 'transparent',
              border: '1px solid #2a2a38',
              color: '#888',
              cursor: !isSubscribed ? 'default' : 'pointer',
              opacity: !isSubscribed ? 0.3 : 1,
              transition: 'opacity .15s',
            }}
          >
            ■ Stop
          </button>

          <button
            onClick={clearMessages}
            disabled={messages.length === 0}
            style={{
              fontFamily: FONT,
              fontSize: 14,
              letterSpacing: 2,
              textTransform: 'uppercase',
              borderRadius: 5,
              padding: '9px 18px',
              background: 'transparent',
              border: '1px solid #2a2a38',
              color: '#666',
              cursor: messages.length === 0 ? 'default' : 'pointer',
              opacity: messages.length === 0 ? 0.3 : 1,
              transition: 'opacity .15s',
            }}
          >
            Clear
          </button>
        </div>
      </div>

      {/* ── Error banner ───────────────────────────────────────────────────── */}
      {error && (
        <div
          style={{
            padding: '10px 16px',
            borderRadius: 5,
            fontSize: 15,
            letterSpacing: 1,
            background: '#1a0a0a',
            border: '1px solid #3a1a1a',
            color: '#8a4a4a',
          }}
        >
          ✗ {error}
        </div>
      )}

      {/* ── Live telemetry tiles ────────────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: 14,
        }}
      >
        <LiveTile label="Linear Vel." unit="m/s" value={linVel} active={!!latest} />
        <LiveTile label="Steering Angle" unit="rad" value={steer} active={!!latest} />
        <LiveTile label="Position X" unit="m" value={posX} active={!!latest} />
        <LiveTile label="Position Y" unit="m" value={posY} active={!!latest} />
        <LiveTile label="Angular Vel. Z" unit="rad/s" value={angVel} active={!!latest} />
      </div>

      {/* ── Compact message history ─────────────────────────────────────────── */}
      {messages.length > 0 && (
        <div
          style={{
            background: '#0e0e11',
            border: '1px solid #1a1a22',
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          {/* History header */}
          <div
            style={{
              padding: '10px 20px',
              borderBottom: '1px solid #1a1a22',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: '#0c0c0e',
            }}
          >
            <div style={{ width: 2, height: 14, background: '#3a3a50', flexShrink: 0 }} />
            <span
              style={{ fontSize: 13, letterSpacing: 2, color: '#555', textTransform: 'uppercase' }}
            >
              Recent Messages
            </span>
          </div>

          {/* Scrollable rows — most recent first */}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {[...messages].reverse().map((msg, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr',
                  gap: 0,
                  padding: '8px 20px',
                  borderBottom: '1px solid #111118',
                  alignItems: 'center',
                }}
              >
                <div style={{ fontSize: 12, color: '#444', letterSpacing: 1 }}>
                  #{messages.length - idx}&nbsp;&nbsp;
                  <span style={{ color: '#333' }}>{msg.header.frame_id}</span>
                </div>
                <div style={{ fontSize: 13, color: '#777', fontVariantNumeric: 'tabular-nums' }}>
                  {msg.velocity.linear.x.toFixed(2)}&nbsp;
                  <span style={{ fontSize: 11, color: '#444' }}>m/s</span>
                </div>
                <div style={{ fontSize: 13, color: '#777', fontVariantNumeric: 'tabular-nums' }}>
                  {msg.current_steering_angle.toFixed(3)}&nbsp;
                  <span style={{ fontSize: 11, color: '#444' }}>rad</span>
                </div>
                <div style={{ fontSize: 13, color: '#777', fontVariantNumeric: 'tabular-nums' }}>
                  ({msg.pose.position.x.toFixed(1)},&nbsp;{msg.pose.position.y.toFixed(1)})
                </div>
                <div style={{ fontSize: 13, color: '#777', fontVariantNumeric: 'tabular-nums' }}>
                  {msg.velocity.angular.z.toFixed(3)}&nbsp;
                  <span style={{ fontSize: 11, color: '#444' }}>r/s</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Empty state ─────────────────────────────────────────────────────── */}
      {!isSubscribed && messages.length === 0 && (
        <div
          style={{
            padding: '32px 0',
            textAlign: 'center',
            fontSize: 14,
            letterSpacing: 2,
            color: '#333',
            textTransform: 'uppercase',
          }}
        >
          Press Subscribe to begin receiving CarState telemetry
        </div>
      )}
    </div>
  )
}
