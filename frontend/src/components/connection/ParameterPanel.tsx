import { useState, useCallback, useEffect, useMemo, memo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Box,
  Card,
  CardContent,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Switch,
  Alert,
  CircularProgress,
  Chip,
  Tooltip,
  IconButton,
} from '@mui/material'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import {
  PARAMETER_CATALOG,
  PARAMETER_GROUPS,
  catalogByName,
  validateParam,
  type ParamSpec,
} from '../../lib/parameterService'
import { useParameterState } from '../../context/ParameterStateContext'
import { RELATIVE_TIME_REFRESH_MS } from '../../constants'

const AgeLabel = memo(function AgeLabel({ updatedAt }: { updatedAt: number | null }) {
  const { t } = useTranslation()
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000)

  useEffect(() => {
    const interval = setInterval(() => {
      setNowSec(Date.now() / 1000)
    }, RELATIVE_TIME_REFRESH_MS)
    return () => clearInterval(interval)
  }, [])

  if (updatedAt === null) return <>{t('parameterPanel.nullAge')}</>
  const age = Math.max(0, nowSec - updatedAt)
  if (age < 60) return <>{t('parameterPanel.secondsAgo', { age: age.toFixed(0) })}</>
  if (age < 3600) return <>{t('parameterPanel.minutesAgo', { age: (age / 60).toFixed(0) })}</>
  return <>{t('parameterPanel.hoursAgo', { age: (age / 3600).toFixed(1) })}</>
})

export const ParameterPanel = memo(function ParameterPanel() {
  const { t } = useTranslation()
  const cat = useMemo(() => catalogByName(), [])
  const {
    paramStates,
    busy,
    statusMsg,
    connected,
    session,
    commitEdit,
    refreshParams,
    clearStatus,
  } = useParameterState()

  const [editing, setEditing] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const currentValues = useMemo(() => {
    const m = new Map<string, number | boolean>()
    for (const spec of PARAMETER_CATALOG) {
      const state = paramStates.get(spec.name)
      m.set(spec.name, state?.value ?? spec.default)
    }
    return m
  }, [paramStates])

  const startEdit = useCallback(
    (name: string) => {
      const state = paramStates.get(name)
      const spec = cat.get(name)
      if (!spec) return
      const val = state?.value ?? spec.default
      setEditing(name)
      setEditValue(String(val))
      setError(null)
    },
    [paramStates, cat],
  )

  const cancelEdit = useCallback(() => {
    setEditing(null)
    setEditValue('')
    setError(null)
  }, [])

  const handleCommitEdit = useCallback(async () => {
    if (!editing) return
    const spec = cat.get(editing)
    if (!spec) return

    let value: number | boolean
    if (spec.rosType === 'bool') {
      value = editValue === 'true'
    } else {
      value = Number(editValue)
    }

    const err = validateParam(spec, value, currentValues)
    if (err) {
      setError(err)
      return
    }

    setError(null)
    const commitErr = await commitEdit(editing, spec, value)
    if (commitErr) {
      setError(commitErr)
    } else {
      setEditing(null)
      setEditValue('')
    }
  }, [editing, editValue, cat, currentValues, commitEdit])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') handleCommitEdit()
      if (e.key === 'Escape') cancelEdit()
    },
    [handleCommitEdit, cancelEdit],
  )

  const toggleBool = useCallback(
    async (spec: ParamSpec) => {
      if (!session) return
      const current = (currentValues.get(spec.name) as boolean) ?? (spec.default as boolean)
      const value = !current
      setError(null)
      await commitEdit(spec.name, spec, value)
    },
    [session, currentValues, commitEdit],
  )

  const loadedCount = paramStates.size

  return (
    <Card elevation={0} sx={{ bgcolor: 'background.paper', borderRadius: 2 }}>
      <CardContent sx={{ p: 3 }}>
        {/* Header */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, flexWrap: 'wrap' }}>
          <Typography variant="h6" sx={{ color: 'text.primary' }}>
            {t('parameterPanel.tunableParameters')}
          </Typography>
          <Chip
            label={t('parameterPanel.loadedCount', {
              loaded: loadedCount,
              total: PARAMETER_CATALOG.length,
            })}
            size="small"
            sx={{
              bgcolor:
                loadedCount === PARAMETER_CATALOG.length
                  ? 'rgba(76, 175, 80, 0.15)'
                  : 'rgba(255, 152, 0, 0.15)',
              color: loadedCount === PARAMETER_CATALOG.length ? 'success.light' : 'warning.light',
              fontSize: '0.75rem',
            }}
          />
          {busy && <CircularProgress size={16} sx={{ color: 'primary.main' }} />}
          <Box sx={{ ml: 'auto' }}>
            <IconButton
              size="small"
              onClick={refreshParams}
              disabled={!connected || busy}
              title={t('parameterPanel.refreshAll')}
            >
              <RestartAltIcon fontSize="small" />
            </IconButton>
          </Box>
        </Box>

        {/* Status message */}
        {statusMsg && (
          <Alert severity={statusMsg.type} onClose={clearStatus} sx={{ mb: 2 }}>
            {statusMsg.text}
          </Alert>
        )}

        {/* Disconnected state */}
        {!connected && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t('parameterPanel.disconnected')}
          </Alert>
        )}

        {/* Parameter groups */}
        {PARAMETER_GROUPS.map((group) => (
          <Box key={group.label} sx={{ mb: 3 }}>
            <Typography
              variant="subtitle1"
              sx={{
                color: 'primary.main',
                fontWeight: 600,
                mb: 1,
                px: 0.5,
              }}
            >
              {group.label}
            </Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell
                      sx={{ fontWeight: 600, bgcolor: 'rgba(66,66,66,0.4)', minWidth: 240 }}
                    >
                      {t('parameterPanel.columnParameter')}
                    </TableCell>
                    <TableCell
                      sx={{ fontWeight: 600, bgcolor: 'rgba(66,66,66,0.4)', minWidth: 180 }}
                    >
                      {t('parameterPanel.columnValue')}
                    </TableCell>
                    <TableCell
                      sx={{ fontWeight: 600, bgcolor: 'rgba(66,66,66,0.4)', minWidth: 80 }}
                    >
                      {t('parameterPanel.columnType')}
                    </TableCell>
                    <TableCell
                      sx={{ fontWeight: 600, bgcolor: 'rgba(66,66,66,0.4)', minWidth: 100 }}
                    >
                      {t('parameterPanel.columnUpdated')}
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {group.params.map((name) => {
                    const spec = cat.get(name)
                    if (!spec) return null
                    const state = paramStates.get(spec.name)
                    const val = state?.value ?? spec.default
                    const isEditing = editing === spec.name
                    const isBool = spec.rosType === 'bool'
                    const isDefault = state === undefined

                    return (
                      <TableRow
                        key={spec.name}
                        sx={{
                          '&:hover': { bgcolor: 'rgba(255,255,255,0.03)' },
                          opacity: isDefault ? 0.6 : 1,
                        }}
                      >
                        <TableCell>
                          <Tooltip title={spec.description} placement="right" arrow>
                            <Typography
                              variant="body2"
                              sx={{
                                fontFamily: 'monospace',
                                fontSize: '0.8rem',
                                color: isDefault ? 'text.secondary' : 'text.primary',
                                cursor: 'default',
                              }}
                            >
                              {spec.name}
                            </Typography>
                          </Tooltip>
                        </TableCell>
                        <TableCell>
                          {isBool ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Switch
                                checked={val as boolean}
                                onChange={() => toggleBool(spec)}
                                disabled={!connected || busy}
                                size="small"
                                sx={{
                                  '& .MuiSwitch-switchBase.Mui-checked': {
                                    color: 'primary.main',
                                  },
                                  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                    bgcolor: 'primary.main',
                                    opacity: 0.5,
                                  },
                                }}
                              />
                              <Typography
                                variant="body2"
                                sx={{
                                  fontFamily: 'monospace',
                                  fontSize: '0.8rem',
                                  color: val ? 'success.light' : 'error.light',
                                }}
                              >
                                {String(val)}
                              </Typography>
                            </Box>
                          ) : isEditing ? (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                              <TextField
                                size="small"
                                type="number"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={handleKeyDown}
                                onBlur={handleCommitEdit}
                                error={!!error}
                                autoFocus
                                disabled={busy}
                                slotProps={{
                                  htmlInput: {
                                    step: spec.rosType === 'int' ? 1 : 'any',
                                    style: {
                                      fontFamily: 'monospace',
                                      fontSize: '0.8rem',
                                      padding: '4px 8px',
                                    },
                                  },
                                }}
                                sx={{
                                  width: 140,
                                  '& .MuiOutlinedInput-root': {
                                    '& fieldset': { borderColor: 'rgba(255,111,0,0.3)' },
                                  },
                                }}
                              />
                              {error && (
                                <Typography variant="caption" sx={{ color: 'error.main' }}>
                                  {error}
                                </Typography>
                              )}
                            </Box>
                          ) : (
                            <Typography
                              variant="body2"
                              onClick={() => connected && startEdit(spec.name)}
                              sx={{
                                fontFamily: 'monospace',
                                fontSize: '0.8rem',
                                color: isDefault ? 'text.secondary' : 'primary.light',
                                cursor: connected ? 'pointer' : 'default',
                                '&:hover': connected
                                  ? {
                                      textDecoration: 'underline',
                                      color: 'primary.main',
                                    }
                                  : {},
                                userSelect: 'none',
                              }}
                              title={connected ? t('parameterPanel.clickToEdit') : undefined}
                            >
                              {typeof val === 'number' ? val : String(val)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={spec.rosType}
                            size="small"
                            sx={{
                              fontSize: '0.7rem',
                              height: 20,
                              bgcolor: 'rgba(255,255,255,0.06)',
                              color: 'text.secondary',
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography
                            variant="body2"
                            sx={{
                              fontSize: '0.75rem',
                              color: isDefault ? 'text.disabled' : 'text.secondary',
                              fontFamily: 'monospace',
                            }}
                          >
                            {isDefault ? (
                              t('parameterPanel.default')
                            ) : (
                              <AgeLabel updatedAt={state?.updatedAt ?? null} />
                            )}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        ))}
      </CardContent>
    </Card>
  )
})
