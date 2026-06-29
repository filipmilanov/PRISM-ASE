import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useZenohSession } from '../context/useZenohSession'
import { useParameterState } from '../context/ParameterStateContext'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { useParameterForm } from '../hooks/useParameterForm'
import {
  PARAMETER_CATALOG,
  PARAMETER_GROUPS,
  catalogByName,
  fetchAllParameters,
  setParameters,
  type ParameterServiceKeyExpressions,
} from '../lib/parameterService'
import { Box, Button, Checkbox, CircularProgress, FormControlLabel } from '@mui/material'
import { Modal } from '../components/modal/Modal'
import { ConfigDiffPanel } from '../components/config-diff/ConfigDiffPanel'
import { OverrideList, type OverrideRow } from '../components/override/OverrideList'
import { Toast } from '../components/alert/Toast'
import { Led } from '../components/parameter-editor/Led'
import { ActionButton } from '../components/parameter-editor/ActionButton'
import { ParamCard } from '../components/parameter-editor/ParamCard'
import { CardCarousel } from '../components/parameter-editor/CardCarousel'
import { ParamCompactTable } from '../components/parameter-editor/ParamCompactTable'
import GridViewIcon from '@mui/icons-material/GridView'
import ViewListIcon from '@mui/icons-material/ViewList'
import styles from '../components/parameter-editor/ParameterEditorPage.module.css'

type ViewMode = 'cards' | 'compact'

const VIEW_MODE_STORAGE_KEY = 'parameterEditor.viewMode'

function loadViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'compact'
  const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY)
  return saved === 'cards' || saved === 'compact' ? saved : 'compact'
}

const SKIP_CONFIRM_STORAGE_KEY = 'parameterEditor.skipApplyConfirm'

function loadSkipConfirm(): boolean {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(SKIP_CONFIRM_STORAGE_KEY) === '1'
}

function formatRaw(raw: string | number | boolean | undefined, t: TFunction): string {
  if (raw === undefined || raw === '') return '—'
  if (typeof raw === 'boolean')
    return raw ? t('parameterEditor.value.on') : t('parameterEditor.value.off')
  return String(raw)
}

export function ParameterTuningPage() {
  const { t } = useTranslation()
  const { status, session, contract } = useZenohSession()
  // Live per-parameter freshness ("updated Xs ago") is tracked by the shared
  // ParameterStateContext, which subscribes to parameter events. We read it for
  // display only; all editing/staging stays in the local form below.
  const { paramStates } = useParameterState()

  const keyExprs = useMemo<ParameterServiceKeyExpressions | null>(() => {
    const all = contractKeyExprs(contract)
    if (!all) return null
    return {
      getParameters: all.getParameters,
      setParameters: all.setParameters,
      parameterEvents: all.parameterEvents,
    }
  }, [contract])

  const form = useParameterForm(PARAMETER_CATALOG)
  const cat = useMemo(() => catalogByName(), [])

  const [loading, setLoading] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [successToast, setSuccessToast] = useState<string | null>(null)
  const [errorToast, setErrorToast] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode)
  const [skipConfirm, setSkipConfirm] = useState(loadSkipConfirm)
  const [dontAskAgain, setDontAskAgain] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const isConnected = status === 'connected'

  const {
    rows,
    setRaw,
    validateAll,
    loadFromServer,
    applyServerResults,
    resetToServer,
    dirtyNames,
    buildDirtyEdits,
    getServerValue,
    validateCandidates,
  } = form

  const getUpdatedAt = useCallback(
    (name: string): number | null => paramStates.get(name)?.updatedAt ?? null,
    [paramStates],
  )

  const fetchParameters = useCallback(
    async (showLoading = true) => {
      if (!session || !keyExprs) return
      if (showLoading) setLoading(true)
      try {
        const states = await fetchAllParameters(session, keyExprs)
        loadFromServer(states)
      } catch (err) {
        setErrorToast(
          err instanceof Error ? err.message : t('parameterEditor.messages.fetchFailed'),
        )
      } finally {
        if (showLoading) setLoading(false)
      }
    },
    [session, keyExprs, loadFromServer, t],
  )

  const exportParameters = () => {
    const inputValues: Record<string, string | boolean> = {}
    for (const spec of PARAMETER_CATALOG) {
      const row = rows[spec.name]
      if (row) inputValues[spec.name] = row.raw
    }
    const data = {
      // version: 1, // unused — import does not read it
      timestamp: new Date().toISOString(),
      parameters: inputValues,
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'parameters.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const importParameters = (file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string)
        if (!parsed.parameters || typeof parsed.parameters !== 'object') {
          setErrorToast(t('parameterEditor.messages.invalidFile'))
          return
        }
        // Collect the importable values first, then validate the whole set
        // before committing anything — the import is all-or-nothing.
        const candidates: Record<string, string | boolean> = {}
        for (const [name, value] of Object.entries(parsed.parameters)) {
          const spec = cat.get(name)
          if (!spec || !rows[name]) continue
          if (spec.rosType === 'bool') {
            candidates[name] = Boolean(value)
          } else if (typeof value === 'string' || typeof value === 'number') {
            candidates[name] = String(value)
          }
        }

        const invalid = validateCandidates(candidates)
        if (invalid.length > 0) {
          setErrorToast(
            t('parameterEditor.messages.importValidationFailed', { count: invalid.length }),
          )
          return
        }

        for (const [name, raw] of Object.entries(candidates)) setRaw(name, raw)
        setSuccessToast(t('parameterEditor.messages.imported'))
      } catch {
        setErrorToast(t('parameterEditor.messages.parseFailed'))
      }
    }
    reader.readAsText(file)
  }

  const overrideRows: OverrideRow[] = useMemo(() => {
    return dirtyNames().map((name) => {
      const r = rows[name]
      const server = getServerValue(name)
      return {
        id: name,
        label: r.spec.name,
        description: r.spec.description,
        oldValue: formatRaw(server, t),
        newValue: formatRaw(r.raw, t),
      }
    })
  }, [dirtyNames, rows, getServerValue, t])

  const handleApply = () => {
    if (!isConnected) return
    const { allValid } = validateAll()
    if (!allValid) {
      setErrorToast(t('parameterEditor.status.fixErrors'))
      return
    }
    if (dirtyNames().length === 0) {
      setErrorToast(t('parameterEditor.status.noChanges'))
      return
    }
    // Skip the confirmation dialog if the user opted out of it previously.
    if (skipConfirm) {
      void handleConfirmOverride()
      return
    }
    setDontAskAgain(false)
    setConfirmOpen(true)
  }

  const handleConfirmOverride = async () => {
    if (!session || !keyExprs) return
    const names = dirtyNames()
    const edits = buildDirtyEdits()
    if (edits.length === 0) {
      setConfirmOpen(false)
      setErrorToast(t('parameterEditor.status.fixErrors'))
      return
    }
    if (dontAskAgain) {
      setSkipConfirm(true)
      try {
        window.localStorage.setItem(SKIP_CONFIRM_STORAGE_KEY, '1')
      } catch {
        // Ignore storage failures; the choice still applies for this session.
      }
    }
    setIsApplying(true)
    try {
      const results = await setParameters(session, keyExprs, edits)
      applyServerResults(names, results)
      const rejected = results.filter((r) => !r.successful).length
      if (rejected === 0) {
        setSuccessToast(t('parameterEditor.status.applySuccess'))
        // Re-sync from the server only when everything applied; a refetch here
        // would rebuild the rows and wipe the per-field rejection messages.
        await fetchParameters(false)
      } else if (rejected < results.length) {
        setErrorToast(t('parameterEditor.status.applyPartial'))
      } else {
        setErrorToast(t('parameterEditor.status.applyFailed'))
      }
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : t('parameterEditor.messages.applyError'))
    } finally {
      setIsApplying(false)
      setConfirmOpen(false)
    }
  }

  const handleRevert = () => {
    resetToServer()
  }

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
    } catch {
      // Ignore storage failures (e.g. private mode); the in-memory choice still applies.
    }
  }

  const resetRow = (name: string) => {
    const row = rows[name]
    if (!row) return
    const sv = getServerValue(name) ?? row.spec.default
    setRaw(name, typeof sv === 'boolean' ? sv : String(sv))
  }

  const fetchRef = useRef(fetchParameters)
  useEffect(() => {
    fetchRef.current = fetchParameters
  }, [fetchParameters])

  useEffect(() => {
    if (isConnected && keyExprs) fetchRef.current(false)
  }, [isConnected, keyExprs])

  const hasDirty = dirtyNames().length > 0
  const busy = loading || isApplying

  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div>
            <h1 className={styles.title}>{t('parameterEditor.title')}</h1>
          </div>
        </div>

        <div className={styles.statusGroup}>
          <div
            className={styles.viewToggle}
            role="group"
            aria-label={t('parameterEditor.view.label')}
          >
            <button
              type="button"
              className={`${styles.viewToggleButton} ${viewMode === 'compact' ? styles.viewToggleButtonActive : ''}`}
              onClick={() => changeViewMode('compact')}
              aria-pressed={viewMode === 'compact'}
              aria-label={t('parameterEditor.view.compact')}
              title={t('parameterEditor.view.compact')}
            >
              <ViewListIcon fontSize="small" />
            </button>
            <button
              type="button"
              className={`${styles.viewToggleButton} ${viewMode === 'cards' ? styles.viewToggleButtonActive : ''}`}
              onClick={() => changeViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              aria-label={t('parameterEditor.view.cards')}
              title={t('parameterEditor.view.cards')}
            >
              <GridViewIcon fontSize="small" />
            </button>
          </div>
          <div className={styles.statusBadge}>
            <Led on={isConnected} warn={loading} />
            <span className={styles.statusText}>
              {loading
                ? t('parameterEditor.connection.busy')
                : isConnected
                  ? t('parameterEditor.connection.live')
                  : t('parameterEditor.connection.offline')}
            </span>
          </div>
        </div>
      </div>

      <div
        className={styles.body}
        tabIndex={0}
        role="region"
        aria-label={t('parameterEditor.title')}
      >
        {viewMode === 'compact' ? (
          <ParamCompactTable
            groups={PARAMETER_GROUPS}
            rows={rows}
            connected={isConnected}
            busy={busy}
            getServerValue={getServerValue}
            getUpdatedAt={getUpdatedAt}
            onChange={setRaw}
            onReset={resetRow}
          />
        ) : (
          PARAMETER_GROUPS.map((group) => (
            <div key={group.label}>
              <div className={styles.divider}>
                <div className={styles.dividerLine} />
                <div className={styles.dividerLabel}>{group.label}</div>
                <div className={styles.dividerLine} />
              </div>
              <CardCarousel
                prevLabel={t('parameterEditor.carousel.prev')}
                nextLabel={t('parameterEditor.carousel.next')}
              >
                {group.params.map((name) => {
                  const row = rows[name]
                  if (!row) return null
                  const errorText = row.error ?? row.serverError
                  return (
                    <ParamCard
                      key={name}
                      row={row}
                      serverValue={getServerValue(name)}
                      connected={isConnected}
                      loading={loading}
                      isApplying={isApplying}
                      errorText={errorText}
                      updatedAt={getUpdatedAt(name)}
                      onChange={(val) => setRaw(name, val)}
                      onReset={() => resetRow(name)}
                    />
                  )
                })}
              </CardCarousel>
            </div>
          ))
        )}
      </div>

      <div className={styles.footer}>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className={styles.hiddenFileInput}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) importParameters(file)
            e.target.value = ''
          }}
        />
        <div className={styles.footerGroup}>
          <ActionButton
            variant="refresh"
            onClick={() => fetchParameters()}
            disabled={!isConnected || busy}
          >
            {loading
              ? `↺  ${t('parameterEditor.actions.refreshing')}`
              : `↺  ${t('parameterEditor.actions.refresh')}`}
          </ActionButton>
          <ActionButton
            variant="refresh"
            onClick={handleRevert}
            disabled={!isConnected || busy || !hasDirty}
          >
            ⟲ {t('parameterEditor.actions.revert')}
          </ActionButton>
        </div>
        <ActionButton
          variant="apply"
          onClick={handleApply}
          disabled={!isConnected || busy || !hasDirty}
        >
          {isApplying
            ? `⏳  ${t('parameterEditor.actions.applying')}`
            : `▶  ${t('parameterEditor.actions.apply')}`}
        </ActionButton>
        <div className={styles.footerGroup}>
          <ActionButton variant="refresh" onClick={() => setCompareOpen(true)}>
            ⇄ {t('parameterEditor.actions.compare')}
          </ActionButton>
          <ActionButton variant="refresh" onClick={exportParameters} disabled={!isConnected}>
            ↓ {t('parameterEditor.actions.export')}
          </ActionButton>
          <ActionButton
            variant="refresh"
            onClick={() => fileInputRef.current?.click()}
            disabled={!isConnected}
          >
            ↑ {t('parameterEditor.actions.import')}
          </ActionButton>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('parameterEditor.confirm.title')}
        subtitle={t('parameterEditor.confirm.subtitle')}
        disableBackdropClose={isApplying}
        loading={isApplying}
        maxWidth="md"
        actions={
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              gap: 2,
            }}
          >
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={dontAskAgain}
                  onChange={(e) => setDontAskAgain(e.target.checked)}
                  disabled={isApplying}
                />
              }
              label={t('parameterEditor.confirm.dontAskAgain')}
              slotProps={{ typography: { variant: 'body2', color: 'text.secondary' } }}
            />
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                onClick={() => setConfirmOpen(false)}
                disabled={isApplying}
                variant="outlined"
              >
                {t('parameterEditor.confirm.cancel')}
              </Button>
              <Button
                onClick={handleConfirmOverride}
                disabled={isApplying || overrideRows.length === 0}
                variant="contained"
                color="warning"
                startIcon={isApplying ? <CircularProgress size={16} color="inherit" /> : null}
              >
                {t('parameterEditor.confirm.confirm')}
              </Button>
            </Box>
          </Box>
        }
      >
        <OverrideList rows={overrideRows} />
      </Modal>

      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title={t('configDiff.title')}
        subtitle={t('configDiff.subtitle')}
        maxWidth="lg"
        hideConfirm
        hideCancel
      >
        <ConfigDiffPanel />
      </Modal>

      <Toast
        open={successToast !== null}
        severity="success"
        message={successToast ?? ''}
        onClose={() => setSuccessToast(null)}
      />

      <Toast
        open={errorToast !== null}
        severity="error"
        message={errorToast ?? ''}
        onClose={() => setErrorToast(null)}
      />
    </div>
  )
}
