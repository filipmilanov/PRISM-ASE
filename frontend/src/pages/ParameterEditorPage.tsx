import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useZenohConnection } from '../hooks/useZenohConnection'
import { useParameterForm } from '../hooks/useParameterForm'
import { AdapterClient, type ParameterDescriptor } from '../lib/adapter-client'
import type { ParameterField } from '../lib/parameter-schema'
import { PURE_PURSUIT_PARAMETERS } from '../lib/parameter-schema'
import { TelemetryPanel } from '../components/parameter-editor/TelemetryPanel'
import { Modal } from '../components/modal/Modal'
import { OverrideList, type OverrideRow } from '../components/override/OverrideList'
import { Toast } from '../components/alert/Toast'
import { Led } from '../components/parameter-editor/Led'
import { ActionButton } from '../components/parameter-editor/ActionButton'
import { ParamCard } from '../components/parameter-editor/ParamCard'
import styles from '../components/parameter-editor/ParameterEditorPage.module.css'

const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

function formatRaw(field: ParameterField, raw: string | boolean | undefined, t: TFunction): string {
  if (raw === undefined || raw === '') return '—'
  if (typeof raw === 'boolean')
    return raw ? t('parameterEditor.value.on') : t('parameterEditor.value.off')
  return field.units ? `${raw} ${field.units}` : String(raw)
}

export default function ParameterEditorPage() {
  const { t } = useTranslation()
  const connection = useZenohConnection(ZENOH_ROUTER_URL)
  const form = useParameterForm(PURE_PURSUIT_PARAMETERS)

  const [authToken, setAuthToken] = useState('')
  const [descriptors, setDescriptors] = useState<Record<string, ParameterDescriptor>>({})
  const [loading, setLoading] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [successToast, setSuccessToast] = useState<string | null>(null)
  const [errorToast, setErrorToast] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const adapter = useMemo(() => new AdapterClient(() => connection.session), [connection.session])
  const parameterNames = useMemo(() => PURE_PURSUIT_PARAMETERS.map((f) => f.name), [])

  const isConnected = connection.status === 'connected'
  const session = connection.session

  const {
    rows,
    setRaw,
    validateAll,
    loadFromServer,
    applyServerResults,
    resetToServer,
    dirtyNames,
    buildDirtyParameters,
    getServerRaw,
  } = form

  const fetchParameters = useCallback(
    async (showLoading = true) => {
      if (!isConnected) return
      if (showLoading) setLoading(true)
      try {
        const [descResp, curResp] = await Promise.all([
          adapter.describeParameters(authToken, parameterNames),
          adapter.getParameters(authToken, parameterNames),
        ])
        const descriptorMap: Record<string, ParameterDescriptor> = {}
        for (const d of descResp.descriptors) descriptorMap[d.name] = d
        setDescriptors(descriptorMap)
        loadFromServer(curResp.parameters)
        if (showLoading) setSuccessToast(t('parameterEditor.messages.loaded'))
      } catch (err) {
        setErrorToast(
          err instanceof Error ? err.message : t('parameterEditor.messages.fetchFailed'),
        )
      } finally {
        if (showLoading) setLoading(false)
      }
    },
    [isConnected, authToken, adapter, parameterNames, loadFromServer, t],
  )

  const exportParameters = () => {
    const inputValues: Record<string, string | boolean> = {}
    for (const name of parameterNames) {
      const row = rows[name]
      if (row) inputValues[name] = row.raw
    }
    const data = {
      version: 1,
      timestamp: new Date().toISOString(),
      parameters: inputValues,
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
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
        if (!parsed.parameters || typeof parsed.parameters !== 'object') {
          setErrorToast(t('parameterEditor.messages.invalidFile'))
          return
        }
        for (const [name, value] of Object.entries(parsed.parameters)) {
          if (!rows[name]) continue
          if (typeof value === 'string' || typeof value === 'boolean') {
            setRaw(name, value)
          } else if (typeof value === 'number') {
            setRaw(name, String(value))
          }
        }
        setSuccessToast(
          parsed.timestamp
            ? t('parameterEditor.messages.importedWithDate', {
                date: new Date(parsed.timestamp).toLocaleString(),
              })
            : t('parameterEditor.messages.imported'),
        )
      } catch {
        setErrorToast(t('parameterEditor.messages.parseFailed'))
      }
    }
    reader.readAsText(file)
  }

  const overrideRows: OverrideRow[] = useMemo(() => {
    return dirtyNames().map((name) => {
      const r = rows[name]
      return {
        id: name,
        label: r.field.label,
        description: r.field.helperText,
        oldValue: formatRaw(r.field, getServerRaw(name), t),
        newValue: formatRaw(r.field, r.raw, t),
      }
    })
  }, [dirtyNames, rows, getServerRaw, t])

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
    setConfirmOpen(true)
  }

  const handleConfirmOverride = async () => {
    const names = dirtyNames()
    const params = buildDirtyParameters()
    if (params.length === 0) {
      setConfirmOpen(false)
      setErrorToast(t('parameterEditor.status.fixErrors'))
      return
    }
    setIsApplying(true)
    try {
      const resp = await adapter.setParameters(authToken, params)
      applyServerResults(names, resp.results)
      setSuccessToast(t('parameterEditor.status.applySuccess'))
      await fetchParameters(false)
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

  const fetchRef = useRef(fetchParameters)
  useEffect(() => {
    fetchRef.current = fetchParameters
  }, [fetchParameters])

  useEffect(() => {
    if (isConnected) fetchRef.current()
  }, [isConnected])

  const hasDirty = dirtyNames().length > 0
  const busy = loading || isApplying

  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleStripe} />
          <div>
            <h1 className={styles.title}>{t('parameterEditor.title')}</h1>
          </div>
        </div>

        <div className={styles.statusGroup}>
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
          <div className={styles.routerPill}>
            {connection.routerUrl.replace(/^.*?\/\//, '').toUpperCase()}
          </div>
        </div>
      </div>

      <div
        className={styles.body}
        tabIndex={0}
        role="region"
        aria-label={t('parameterEditor.title')}
      >
        <div className={styles.grid}>
          <div className={styles.authTile}>
            <div className={styles.authHeading}>
              <div className={styles.authStripe} />
              <div className={styles.authHeadingLabel}>
                {t('parameterEditor.authToken.heading')}
              </div>
            </div>
            <div className={styles.authDivider} />
            <div className={styles.authTokenLabel}>{t('parameterEditor.authToken.label')}</div>
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder={t('parameterEditor.authToken.placeholder')}
              disabled={!isConnected || busy}
              className={styles.authInput}
              aria-label={t('parameterEditor.authToken.label')}
            />
            <div
              className={`${styles.authStatus} ${authToken ? styles.authStatusSet : styles.authStatusDebug}`}
            >
              {authToken
                ? `● ${t('parameterEditor.authToken.tokenSet')}`
                : `○ ${t('parameterEditor.authToken.debugMode')}`}
            </div>
          </div>

          {PURE_PURSUIT_PARAMETERS.map((field) => {
            const row = rows[field.name]
            if (!row) return null
            const errorText = row.error ? t(row.error, row.errorParams ?? undefined) : null
            const serverErrorText = row.serverError
              ? row.serverError.startsWith('parameterEditor.')
                ? t(row.serverError)
                : row.serverError
              : null
            return (
              <ParamCard
                key={field.name}
                row={row}
                descriptor={descriptors[field.name]}
                serverRaw={getServerRaw(field.name)}
                connected={isConnected}
                loading={loading}
                isApplying={isApplying}
                errorText={errorText ?? serverErrorText}
                onChange={(val) => setRaw(field.name, val)}
                onReset={() => {
                  const cv = getServerRaw(field.name)
                  setRaw(field.name, typeof cv === 'string' ? cv : '')
                }}
              />
            )
          })}
        </div>

        <div className={styles.divider}>
          <div className={styles.dividerLine} />
          <div className={styles.dividerLabel}>{t('parameterEditor.telemetry.sectionLabel')}</div>
          <div className={styles.dividerLine} />
        </div>

        <TelemetryPanel session={session} connected={isConnected} />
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
        onConfirm={handleConfirmOverride}
        confirmLabel={t('parameterEditor.confirm.confirm')}
        cancelLabel={t('parameterEditor.confirm.cancel')}
        confirmColor="warning"
        confirmDisabled={overrideRows.length === 0}
        maxWidth="md"
      >
        <OverrideList rows={overrideRows} />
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
