import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { localizeError, type ParameterRowState } from '../../hooks/useParameterForm'
import type { ParamGroup } from '../../lib/parameterService'
import { AgeLabel } from './AgeLabel'
import styles from './ParamCompactTable.module.css'

interface ParamCompactTableProps {
  groups: ParamGroup[]
  rows: Record<string, ParameterRowState>
  connected: boolean
  busy: boolean
  getServerValue: (name: string) => number | boolean | undefined
  /** Unix seconds the server value was last observed, or null if never. */
  getUpdatedAt: (name: string) => number | null
  onChange: (name: string, val: string | boolean) => void
  onReset: (name: string) => void
}

function formatServer(
  value: number | boolean | undefined,
  onLabel: string,
  offLabel: string,
): string {
  if (value === undefined) return '—'
  if (typeof value === 'boolean') return value ? onLabel : offLabel
  // Numbers are shown at full precision (shortest round-tripping form) so the
  // APPLIED column never masks edits as a rounded value.
  return String(value)
}

export function ParamCompactTable({
  groups,
  rows,
  connected,
  busy,
  getServerValue,
  getUpdatedAt,
  onChange,
  onReset,
}: ParamCompactTableProps) {
  const { t } = useTranslation()
  const onLabel = t('parameterEditor.value.on')
  const offLabel = t('parameterEditor.value.off')
  const disabled = !connected || busy

  return (
    <div className={styles.wrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.th}>{t('parameterPanel.columnParameter')}</th>
            <th className={styles.th}>{t('parameterPanel.columnValue')}</th>
            <th className={styles.th}>{t('parameterPanel.columnType')}</th>
            <th className={styles.th}>{t('parameterEditor.card.applied')}</th>
            <th className={styles.th}>{t('parameterPanel.columnUpdated')}</th>
            <th className={styles.thAction}>
              <span className={styles.srOnly}>{t('parameterEditor.card.reset')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.label}>
              <tr>
                <td className={styles.groupRow} colSpan={6}>
                  {group.label}
                </td>
              </tr>
              {group.params.map((name) => {
                const row = rows[name]
                if (!row) return null
                const spec = row.spec
                const isBool = spec.rosType === 'bool'
                const error = localizeError(row.error ?? row.serverError, t)
                const rowClass = [styles.row, row.dirty ? styles.rowDirty : '']
                  .filter(Boolean)
                  .join(' ')
                const on = row.raw === true

                return (
                  <tr key={name} className={rowClass}>
                    <td className={styles.nameCell}>
                      <span className={styles.name} title={spec.description}>
                        {spec.name}
                      </span>
                    </td>
                    <td className={styles.valueCell}>
                      {isBool ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={spec.name}
                          disabled={disabled}
                          onClick={() => onChange(name, !on)}
                          className={`${styles.boolBtn} ${on ? styles.boolOn : styles.boolOff}`}
                        >
                          {on ? onLabel : offLabel}
                        </button>
                      ) : (
                        <input
                          type="number"
                          className={`${styles.input} ${error ? styles.inputError : ''}`}
                          value={typeof row.raw === 'string' ? row.raw : ''}
                          step={spec.rosType === 'int' ? 1 : 'any'}
                          min={spec.min ?? undefined}
                          max={spec.max ?? undefined}
                          disabled={disabled}
                          title={error ?? undefined}
                          onChange={(e) => onChange(name, e.target.value)}
                          aria-label={spec.name}
                        />
                      )}
                      {error && <div className={styles.errorText}>{error}</div>}
                    </td>
                    <td className={styles.typeCell}>
                      <span className={styles.typeChip}>{spec.rosType}</span>
                    </td>
                    <td className={styles.appliedCell}>
                      {formatServer(getServerValue(name), onLabel, offLabel)}
                    </td>
                    <td className={styles.appliedCell}>
                      <AgeLabel updatedAt={getUpdatedAt(name)} />
                    </td>
                    <td className={styles.actionCell}>
                      {row.dirty && (
                        <button
                          type="button"
                          className={styles.resetBtn}
                          disabled={disabled}
                          onClick={() => onReset(name)}
                          title={t('parameterEditor.card.reset')}
                          aria-label={`${t('parameterEditor.card.reset')} ${spec.name}`}
                        >
                          ⟲
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
