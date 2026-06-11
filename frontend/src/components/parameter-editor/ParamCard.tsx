import { useTranslation } from 'react-i18next'
import { localizeError, type ParameterRowState } from '../../hooks/useParameterForm'
import { AgeLabel } from './AgeLabel'
import styles from './ParamCard.module.css'

interface ParamCardProps {
  row: ParameterRowState
  serverValue: number | boolean | undefined
  connected: boolean
  loading: boolean
  isApplying: boolean
  errorText: string | null
  /** Unix seconds the server value was last observed, or null if never. */
  updatedAt: number | null
  onChange: (val: string | boolean) => void
  onReset: () => void
}

function formatNumber(value: number, decimals: number): string {
  return value.toFixed(decimals)
}

export function ParamCard({
  row,
  serverValue,
  connected,
  loading,
  isApplying,
  errorText,
  updatedAt,
  onChange,
  onReset,
}: ParamCardProps) {
  const { t } = useTranslation()
  const spec = row.spec
  const disabled = !connected || loading || isApplying
  const hasError = Boolean(errorText)
  const errorMessage = localizeError(errorText, t)
  const isBool = spec.rosType === 'bool'
  const decimals = spec.rosType === 'int' ? 0 : 2

  const cardClass = [
    styles.card,
    hasError ? styles.cardError : '',
    row.dirty && !hasError ? styles.cardDirty : '',
  ]
    .filter(Boolean)
    .join(' ')

  // ---- Boolean parameter -------------------------------------------------
  if (isBool) {
    const on = row.raw === true
    const appliedOn = typeof serverValue === 'boolean' ? serverValue : undefined
    return (
      <div className={cardClass}>
        <div className={styles.headerRow}>
          <div>
            <div className={styles.label}>{spec.name}</div>
            <div className={styles.unit}>{spec.description || ' '}</div>
          </div>
        </div>

        <div className={styles.valueRow}>
          <div className={styles.bigValue}>
            {on ? t('parameterEditor.value.on') : t('parameterEditor.value.off')}
          </div>
          <div className={styles.appliedColumn}>
            <div className={styles.appliedLabel}>
              {t('parameterEditor.card.applied')}&nbsp;
              <span className={styles.appliedValue}>
                {appliedOn === undefined
                  ? '—'
                  : appliedOn
                    ? t('parameterEditor.value.on')
                    : t('parameterEditor.value.off')}
              </span>
            </div>
            <div className={styles.rangeRow}>&nbsp;</div>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={spec.name}
          disabled={disabled}
          onClick={() => onChange(!on)}
          className={`${styles.toggle} ${on ? styles.toggleOn : styles.toggleOff}`}
        >
          <span className={styles.toggleKnob} />
        </button>

        <div className={styles.footerRow}>
          <span className={styles.unit}>
            {t('parameterPanel.columnUpdated')} <AgeLabel updatedAt={updatedAt} />
          </span>
          <button
            type="button"
            onClick={onReset}
            disabled={disabled || !row.dirty}
            className={styles.resetButton}
          >
            {t('parameterEditor.card.reset')}
          </button>
        </div>

        {errorMessage && <div className={styles.errorText}>{errorMessage}</div>}
      </div>
    )
  }

  // ---- Numeric parameter -------------------------------------------------
  const inputValue = typeof row.raw === 'string' ? row.raw : ''
  const numVal = parseFloat(inputValue)
  const appliedNum = typeof serverValue === 'number' ? serverValue : NaN
  const hasBounds = spec.min !== null && spec.max !== null
  const step = spec.rosType === 'int' ? 1 : 'any'

  return (
    <div className={cardClass}>
      <div className={styles.headerRow}>
        <div>
          <div className={styles.label}>{spec.name}</div>
          <div className={styles.unit}>{spec.description || ' '}</div>
        </div>
      </div>

      <div className={styles.valueRow}>
        <div className={styles.bigValue}>
          {Number.isNaN(numVal) ? '—' : formatNumber(numVal, decimals)}
        </div>
        <div className={styles.appliedColumn}>
          <div className={styles.appliedLabel}>
            {t('parameterEditor.card.applied')}&nbsp;
            <span className={styles.appliedValue}>
              {Number.isFinite(appliedNum) ? formatNumber(appliedNum, decimals) : '—'}
            </span>
          </div>
          <div className={styles.rangeRow}>{hasBounds ? `${spec.min} – ${spec.max}` : ' '}</div>
        </div>
      </div>

      <input
        type="number"
        className={styles.numberInput}
        value={inputValue}
        step={step}
        min={spec.min ?? undefined}
        max={spec.max ?? undefined}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={spec.name}
      />

      <div className={styles.footerRow}>
        <span className={styles.unit}>
          {t('parameterPanel.columnUpdated')} <AgeLabel updatedAt={updatedAt} />
        </span>
        <button
          type="button"
          onClick={onReset}
          disabled={disabled || !row.dirty}
          className={styles.resetButton}
        >
          {t('parameterEditor.card.reset')}
        </button>
      </div>

      {errorMessage && <div className={styles.errorText}>{errorMessage}</div>}
    </div>
  )
}
