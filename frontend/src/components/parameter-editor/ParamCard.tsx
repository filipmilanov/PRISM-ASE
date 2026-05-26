import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { ParameterRowState } from '../../hooks/useParameterForm'
import type { ParameterDescriptor } from '../../lib/adapter-client'
import styles from './ParamCard.module.css'

interface ParamCardProps {
  row: ParameterRowState
  descriptor?: ParameterDescriptor
  serverRaw: string | boolean | undefined
  connected: boolean
  loading: boolean
  isApplying: boolean
  errorText: string | null
  onChange: (val: string) => void
  onReset: () => void
}

export function ParamCard({
  row,
  descriptor,
  serverRaw,
  connected,
  loading,
  isApplying,
  errorText,
  onChange,
  onReset,
}: ParamCardProps) {
  const { t } = useTranslation()
  const field = row.field
  const range = descriptor?.floating_point_range?.[0]
  const isReadOnly = descriptor?.read_only ?? false
  const disabled = !connected || loading || isApplying || isReadOnly

  const min = range?.from_value ?? field.min ?? 0
  const max = range?.to_value ?? field.max ?? 100

  const inputValue = typeof row.raw === 'string' ? row.raw : ''
  const numVal = parseFloat(inputValue)
  const safeVal = isNaN(numVal) ? min : Math.min(max, Math.max(min, numVal))
  const pct = ((safeVal - min) / (max - min)) * 100
  const decimals = (field.step ?? 0.1) < 0.1 ? 2 : 1

  const appliedNum = typeof serverRaw === 'string' ? parseFloat(serverRaw) : NaN
  const hasError = Boolean(errorText)

  const cardClass = [
    styles.card,
    isReadOnly ? styles.cardReadonly : '',
    hasError ? styles.cardError : '',
  ]
    .filter(Boolean)
    .join(' ')

  const sliderStyle = { '--pe-track-pct': `${pct.toFixed(2)}%` } as CSSProperties

  return (
    <div className={cardClass}>
      <div className={styles.headerRow}>
        <div>
          <div className={styles.label}>{field.label}</div>
          <div className={styles.unit}>{field.units || ' '}</div>
        </div>
        {isReadOnly && (
          <div className={styles.readonlyBadge}>{t('parameterEditor.card.readOnly')}</div>
        )}
      </div>

      <div className={styles.valueRow}>
        <div className={styles.bigValue}>{isNaN(numVal) ? '—' : numVal.toFixed(decimals)}</div>
        <div className={styles.appliedColumn}>
          <div className={styles.appliedLabel}>
            {t('parameterEditor.card.applied')}&nbsp;
            <span className={styles.appliedValue}>
              {Number.isFinite(appliedNum) ? appliedNum.toFixed(decimals) : '—'}
            </span>
          </div>
          {range != null && (
            <div className={styles.rangeRow}>
              {range.from_value} – {range.to_value}
            </div>
          )}
        </div>
      </div>

      <input
        type="range"
        className={styles.slider}
        min={min}
        max={max}
        step={field.step ?? 0.1}
        value={safeVal}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={sliderStyle}
        aria-label={field.label}
      />

      <div className={styles.footerRow}>
        <button onClick={onReset} disabled={disabled || !row.dirty} className={styles.resetButton}>
          {t('parameterEditor.card.reset')}
        </button>
        <div className={styles.percent}>{Math.round(pct)}%</div>
      </div>

      {errorText && <div className={styles.errorText}>{errorText}</div>}
    </div>
  )
}
