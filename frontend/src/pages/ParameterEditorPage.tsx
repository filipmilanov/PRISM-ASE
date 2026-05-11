import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useZenohConnection } from '../hooks/useZenohConnection'
import { useParameterForm } from '../hooks/useParameterForm'
import { AdapterClient } from '../lib/adapter-client'
import type { ParameterField } from '../lib/parameter-schema'
import { VELOCITY_FIELD } from '../lib/parameter-schema'
import { buildParameterFromField } from '../lib/parameter-validation'
import { ConnectionStatusBadge } from '../components/zenoh-browser-connection/ConnectionStatusBadge'
import { Modal } from '../components/modal/Modal'
import { OverrideList, type OverrideRow } from '../components/override/OverrideList'
import { Toast } from '../components/alert/Toast'

const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

const FIELDS = [VELOCITY_FIELD]

function formatRaw(field: ParameterField, raw: string | boolean | undefined): string {
  if (raw === undefined || raw === '') return '—'
  if (typeof raw === 'boolean') return raw ? 'On' : 'Off'
  return field.units ? `${raw} ${field.units}` : raw
}

export default function ParameterEditorPage() {
  const { t } = useTranslation()
  const connection = useZenohConnection(ZENOH_ROUTER_URL)
  const form = useParameterForm(FIELDS)

  const [loading, setLoading] = useState(false)
  const [banner, setBanner] = useState<{
    severity: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)
  const [successToast, setSuccessToast] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const adapter = useMemo(() => new AdapterClient(() => connection.session), [connection.session])

  const isConnected = connection.status === 'connected'
  const row = form.rows[VELOCITY_FIELD.name]

  const errorText = row?.touched && row?.error ? t(row.error, row.errorParams ?? undefined) : null
  const serverErrorText = row?.serverError
    ? row.serverError.startsWith('parameterEditor.')
      ? t(row.serverError)
      : row.serverError
    : null

  const { loadFromServer } = form

  const handleRefresh = useCallback(async () => {
    if (!isConnected) return
    setLoading(true)
    setBanner(null)
    try {
      const state = await adapter.readVelocityControl('')
      if (state.currentValue !== null) {
        loadFromServer([buildParameterFromField(VELOCITY_FIELD, state.currentValue)])
      } else {
        loadFromServer([])
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Refresh failed'
      setBanner({ severity: 'error', text: message })
    } finally {
      setLoading(false)
    }
  }, [adapter, loadFromServer, isConnected])

  const overrideRows: OverrideRow[] = useMemo(() => {
    return form.dirtyNames().map((name) => {
      const r = form.rows[name]
      return {
        id: name,
        label: r.field.label,
        description: r.field.helperText,
        oldValue: formatRaw(r.field, form.getServerRaw(name)),
        newValue: formatRaw(r.field, r.raw),
      }
    })
  }, [form])

  const handleApply = () => {
    if (!isConnected) return
    const { allValid } = form.validateAll()
    if (!allValid) {
      setBanner({ severity: 'error', text: t('parameterEditor.status.fixErrors') })
      return
    }
    const dirty = form.dirtyNames()
    if (dirty.length === 0) {
      setBanner({ severity: 'warning', text: t('parameterEditor.status.noChanges') })
      return
    }
    setBanner(null)
    setConfirmOpen(true)
  }

  const handleConfirmOverride = async () => {
    const params = form.buildDirtyParameters()
    const velocityParam = params.find((p) => p.name === VELOCITY_FIELD.name)
    const value = velocityParam?.value.double_value
    if (value === undefined) {
      setConfirmOpen(false)
      setBanner({ severity: 'error', text: t('parameterEditor.status.fixErrors') })
      return
    }
    setLoading(true)
    try {
      const result = await adapter.setVelocity('', value)
      form.applyServerResults([VELOCITY_FIELD.name], [result])
      if (result.successful) {
        setSuccessToast(t('parameterEditor.status.applySuccess'))
      } else {
        setBanner({ severity: 'error', text: t('parameterEditor.status.applyFailed') })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Apply failed'
      setBanner({ severity: 'error', text: message })
    } finally {
      setLoading(false)
      setConfirmOpen(false)
    }
  }

  const handleRevert = () => {
    form.resetToServer()
    setBanner(null)
  }

  const handleRefreshRef = useRef(handleRefresh)
  useEffect(() => {
    handleRefreshRef.current = handleRefresh
  }, [handleRefresh])

  useEffect(() => {
    if (isConnected) {
      handleRefreshRef.current()
    }
  }, [isConnected])

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 3 }}>
      <Container maxWidth="md">
        <Box sx={{ mb: 3 }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
            {t('parameterEditor.overline')}
          </Typography>
          <Typography variant="h3" gutterBottom sx={{ color: 'text.primary', fontWeight: 500 }}>
            {t('parameterEditor.title')}
          </Typography>
          <Typography variant="subtitle1" sx={{ color: 'text.secondary' }}>
            {t('parameterEditor.subtitle')}
          </Typography>
        </Box>

        <Paper elevation={0} sx={{ p: 3, mb: 2, bgcolor: 'background.paper', borderRadius: 2 }}>
          <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
            {t('parameterEditor.connection.title')}
          </Typography>
          <ConnectionStatusBadge
            status={connection.status}
            error={connection.error}
            routerUrl={connection.routerUrl}
          />
        </Paper>

        <Card elevation={0} sx={{ bgcolor: 'background.paper', borderRadius: 2 }}>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
              {VELOCITY_FIELD.group}
            </Typography>
            <Typography variant="h5" gutterBottom sx={{ color: 'text.primary' }}>
              {VELOCITY_FIELD.label}
              {VELOCITY_FIELD.units ? ` (${VELOCITY_FIELD.units})` : ''}
            </Typography>
            {VELOCITY_FIELD.helperText && (
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
                {VELOCITY_FIELD.helperText}
              </Typography>
            )}

            {banner && (
              <Alert severity={banner.severity} sx={{ mb: 2 }}>
                {banner.text}
              </Alert>
            )}

            <TextField
              fullWidth
              label={VELOCITY_FIELD.label}
              type="number"
              value={typeof row?.raw === 'string' ? row.raw : ''}
              onChange={(e) => form.setRaw(VELOCITY_FIELD.name, e.target.value)}
              onBlur={() => form.markTouched(VELOCITY_FIELD.name)}
              disabled={!isConnected || loading}
              error={Boolean(errorText)}
              helperText={errorText ?? serverErrorText ?? ' '}
              slotProps={{
                htmlInput: {
                  min: VELOCITY_FIELD.min,
                  max: VELOCITY_FIELD.max,
                  step: VELOCITY_FIELD.step,
                  inputMode: 'decimal',
                },
              }}
              sx={{ mb: 2 }}
            />

            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                onClick={handleRefresh}
                disabled={!isConnected || loading}
                startIcon={loading ? <CircularProgress size={16} /> : null}
              >
                {t('parameterEditor.actions.refresh')}
              </Button>
              <Button
                variant="outlined"
                onClick={handleRevert}
                disabled={!isConnected || loading || form.dirtyNames().length === 0}
              >
                {t('parameterEditor.actions.revert')}
              </Button>
              <Button
                variant="contained"
                onClick={handleApply}
                disabled={!isConnected || loading}
                startIcon={loading ? <CircularProgress size={16} /> : null}
              >
                {t('parameterEditor.actions.apply')}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Container>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('parameterEditor.confirm.title')}
        subtitle={t('parameterEditor.confirm.subtitle')}
        disableBackdropClose={loading}
        loading={loading}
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
    </Box>
  )
}
