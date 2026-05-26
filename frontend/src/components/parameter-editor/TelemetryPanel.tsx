import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader } from '../../lib/cdr'
import { Toast } from '../alert/Toast'
import styles from './TelemetryPanel.module.css'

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

interface TelemetryPanelProps {
  session: Session | null
  connected: boolean
}

const MAX_MESSAGES = 500
const SUBSCRIBE_KEY = '42/carstate/**'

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
    <div className={`${styles.tile} ${active ? '' : styles.tileInactive}`}>
      <div className={styles.tileLabel}>{label}</div>
      <div className={styles.tileUnit}>{unit}</div>
      <div className={`${styles.tileValue} ${active ? '' : styles.tileValueInactive}`}>{value}</div>
    </div>
  )
}

export function TelemetryPanel({ session, connected }: TelemetryPanelProps) {
  const { t } = useTranslation()
  const [messages, setMessages] = useState<CarState[]>([])
  const [totalReceived, setTotalReceived] = useState(0)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [subscriber, setSubscriber] = useState<{ undeclare: () => Promise<void> } | null>(null)

  const latest = messages[messages.length - 1] ?? null
  const carStateReader = getReader('prism_msgs/CarState')

  const startSubscription = async () => {
    if (!session) {
      setError(t('parameterEditor.telemetry.errors.noSession'))
      return
    }
    try {
      const sub = await session.declareSubscriber(SUBSCRIBE_KEY, {
        handler: (sample) => {
          try {
            const bytes = sample.payload().toBytes()
            const carState = carStateReader.readMessage(bytes) as CarState
            setMessages((prev) => [...prev, carState].slice(-MAX_MESSAGES))
            setTotalReceived((n) => n + 1)
            setError(null)
          } catch (err) {
            setError(
              t('parameterEditor.telemetry.errors.deserialize', {
                detail: err instanceof Error ? err.message : 'unknown',
              }),
            )
          }
        },
      })
      setSubscriber(sub)
      setIsSubscribed(true)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('parameterEditor.telemetry.errors.subscribeFailed'),
      )
    }
  }

  const stopSubscription = async () => {
    try {
      await subscriber?.undeclare()
    } catch (err) {
      console.warn('[TelemetryPanel] undeclare error', err)
    }
    setSubscriber(null)
    setIsSubscribed(false)
  }

  const clearMessages = () => {
    setMessages([])
    setTotalReceived(0)
  }

  const linVel = latest ? latest.velocity.linear.x.toFixed(2) : '——'
  const steer = latest ? latest.current_steering_angle.toFixed(3) : '——'
  const posX = latest ? latest.pose.position.x.toFixed(2) : '——'
  const posY = latest ? latest.pose.position.y.toFixed(2) : '——'
  const angVel = latest ? latest.velocity.angular.z.toFixed(3) : '——'
  const frameId = latest ? latest.header.frame_id : '——'

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleStripe} />
          <div>
            <div className={styles.overline}>{t('parameterEditor.telemetry.overline')}</div>
            <div className={styles.title}>{t('parameterEditor.telemetry.title')}</div>
          </div>
        </div>

        <div className={styles.controls}>
          {totalReceived > 0 && (
            <div className={styles.chip}>
              {t('parameterEditor.telemetry.received', { count: totalReceived })}
              {messages.length >= MAX_MESSAGES && (
                <span className={styles.chipMuted}>
                  {' · '}
                  {t('parameterEditor.telemetry.lastShown', { count: MAX_MESSAGES })}
                </span>
              )}
            </div>
          )}

          {latest && <div className={styles.frameChip}>{frameId.toUpperCase()}</div>}

          <button
            onClick={startSubscription}
            disabled={!connected || isSubscribed}
            className={`${styles.subscribeButton} ${isSubscribed ? styles.subscribeButtonActive : ''}`}
          >
            {isSubscribed
              ? `● ${t('parameterEditor.telemetry.subscribed')}`
              : `▶ ${t('parameterEditor.telemetry.subscribe')}`}
          </button>

          <button onClick={stopSubscription} disabled={!isSubscribed} className={styles.button}>
            ■ {t('parameterEditor.telemetry.stop')}
          </button>

          <button
            onClick={clearMessages}
            disabled={messages.length === 0}
            className={styles.button}
          >
            {t('parameterEditor.telemetry.clear')}
          </button>
        </div>
      </div>

      <div className={styles.tileGrid}>
        <LiveTile label="Linear Vel." unit="m/s" value={linVel} active={!!latest} />
        <LiveTile label="Steering Angle" unit="rad" value={steer} active={!!latest} />
        <LiveTile label="Position X" unit="m" value={posX} active={!!latest} />
        <LiveTile label="Position Y" unit="m" value={posY} active={!!latest} />
        <LiveTile label="Angular Vel. Z" unit="rad/s" value={angVel} active={!!latest} />
      </div>

      {messages.length > 0 && (
        <div className={styles.history}>
          <div className={styles.historyHeader}>
            <div className={styles.historyHeaderStripe} />
            <span className={styles.historyHeaderLabel}>
              {t('parameterEditor.telemetry.recentMessages')}
            </span>
          </div>

          <div
            className={styles.historyBody}
            tabIndex={0}
            role="region"
            aria-label={t('parameterEditor.telemetry.recentMessages')}
          >
            {[...messages].reverse().map((msg, idx) => (
              <div key={idx} className={styles.row}>
                <div className={styles.rowIndex}>
                  #{messages.length - idx}&nbsp;&nbsp;
                  <span className={styles.rowFrame}>{msg.header.frame_id}</span>
                </div>
                <div className={styles.rowCell}>
                  {msg.velocity.linear.x.toFixed(2)}&nbsp;
                  <span className={styles.rowUnit}>m/s</span>
                </div>
                <div className={styles.rowCell}>
                  {msg.current_steering_angle.toFixed(3)}&nbsp;
                  <span className={styles.rowUnit}>rad</span>
                </div>
                <div className={styles.rowCell}>
                  ({msg.pose.position.x.toFixed(1)},&nbsp;{msg.pose.position.y.toFixed(1)})
                </div>
                <div className={styles.rowCell}>
                  {msg.velocity.angular.z.toFixed(3)}&nbsp;
                  <span className={styles.rowUnit}>r/s</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isSubscribed && messages.length === 0 && (
        <div className={styles.emptyState}>{t('parameterEditor.telemetry.emptyState')}</div>
      )}

      <Toast
        open={error !== null}
        severity="error"
        message={error ?? ''}
        onClose={() => setError(null)}
      />
    </div>
  )
}
