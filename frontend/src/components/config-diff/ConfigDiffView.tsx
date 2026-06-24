import { useMemo, useState } from 'react'
import {
  Chip,
  FormControlLabel,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  configLabel,
  diffConfigs,
  summarizeDiff,
  type ConfigValue,
  type DiffStatus,
  type LoadedConfig,
} from '../../lib/configDiff'
import styles from './ConfigDiffView.module.css'

export interface ConfigDiffViewProps {
  configA: LoadedConfig | null
  configB: LoadedConfig | null
}

function formatValue(value: ConfigValue | undefined, t: TFunction): string {
  if (value === undefined) return '—'
  if (typeof value === 'boolean')
    return value ? t('configDiff.value.on') : t('configDiff.value.off')
  return String(value)
}

const DOT_CLASS: Record<DiffStatus, string> = {
  changed: styles.dotChanged,
  onlyA: styles.dotOnlyA,
  onlyB: styles.dotOnlyB,
  same: styles.dotSame,
}

export function ConfigDiffView({ configA, configB }: ConfigDiffViewProps) {
  const { t } = useTranslation()
  const [onlyDiffs, setOnlyDiffs] = useState(true)

  const rows = useMemo(() => diffConfigs(configA, configB), [configA, configB])
  const summary = useMemo(() => summarizeDiff(rows), [rows])

  if (!configA || !configB) {
    return <div className={styles.placeholder}>{t('configDiff.diff.placeholder')}</div>
  }

  const visibleRows = onlyDiffs ? rows.filter((r) => r.status !== 'same') : rows

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.summary}>
          <Chip
            color="warning"
            variant="outlined"
            size="small"
            label={t('configDiff.summary.changed', { count: summary.changed })}
          />
          {summary.onlyA + summary.onlyB > 0 && (
            <>
              <Chip
                color="error"
                variant="outlined"
                size="small"
                label={t('configDiff.summary.onlyA', { count: summary.onlyA })}
              />
              <Chip
                color="success"
                variant="outlined"
                size="small"
                label={t('configDiff.summary.onlyB', { count: summary.onlyB })}
              />
            </>
          )}
          <Chip
            variant="outlined"
            size="small"
            label={t('configDiff.summary.same', { count: summary.same })}
          />
        </div>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={onlyDiffs}
              onChange={(e) => setOnlyDiffs(e.target.checked)}
            />
          }
          label={<span className={styles.toggleLabel}>{t('configDiff.diff.onlyDifferences')}</span>}
        />
      </div>

      <TableContainer className={styles.tableWrap}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell>{t('configDiff.diff.parameter')}</TableCell>
              <TableCell className={styles.headerValueCell}>{configLabel(configA, t)}</TableCell>
              <TableCell className={styles.headerValueCell}>{configLabel(configB, t)}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibleRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className={styles.empty}>
                  {t('configDiff.diff.noDifferences')}
                </TableCell>
              </TableRow>
            ) : (
              visibleRows.map((row) => {
                const highlight = row.status !== 'same' ? styles.valueHighlight : ''
                return (
                  <TableRow key={row.name} hover>
                    <TableCell>
                      <div className={styles.paramCell}>
                        <span className={`${styles.dot} ${DOT_CLASS[row.status]}`} />
                        <div>
                          <span className={styles.paramName}>{row.name}</span>
                          {row.description && (
                            <span className={styles.paramDescription}>{row.description}</span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell
                      className={`${styles.valueCell} ${highlight} ${row.status === 'onlyB' ? styles.valueMissing : ''}`}
                    >
                      {formatValue(row.valueA, t)}
                    </TableCell>
                    <TableCell
                      className={`${styles.valueCell} ${highlight} ${row.status === 'onlyA' ? styles.valueMissing : ''}`}
                    >
                      {formatValue(row.valueB, t)}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  )
}
