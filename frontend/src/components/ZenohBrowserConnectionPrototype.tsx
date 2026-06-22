import { Container, Typography, Box, Paper, Input } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useMemo, useState, useCallback } from 'react'
import { ConnectionStatusBadge } from './shared/ConnectionStatusBadge'
import { SimControlPanel } from './connection/SimControlPanel'
import { useZenohSession } from '../context/useZenohSession'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import type { SimControlKeyExpressions } from '../lib/simControl'

export function ZenohBrowserConnectionPrototype() {
  const { t } = useTranslation()
  const { status, error, routerUrl, setRouterUrl, controlSession, controlStatus, contract } =
    useZenohSession()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(routerUrl)

  const simControlKeyExprs: SimControlKeyExpressions | null = useMemo(() => {
    const all = contractKeyExprs(contract)
    if (!all) return null
    return {
      pauseSimulation: all.pauseSimulation,
      resetSimulation: all.resetSimulation,
      loadRandomTrack: all.loadRandomTrack,
    }
  }, [contract])

  const startEditing = useCallback(() => {
    setDraft(routerUrl)
    setEditing(true)
  }, [routerUrl])

  const commit = useCallback(() => {
    setEditing(false)
    const trimmed = draft.trim()
    if (trimmed && trimmed !== routerUrl) {
      setRouterUrl(trimmed)
    }
  }, [draft, routerUrl, setRouterUrl])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        commit()
      } else if (e.key === 'Escape') {
        setEditing(false)
        setDraft(routerUrl)
      }
    },
    [commit, routerUrl],
  )

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 3 }}>
      <Container maxWidth="md">
        <Box sx={{ mb: 3 }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
            {t('testbed.overline')}
          </Typography>
          <Typography variant="h3" gutterBottom sx={{ color: 'text.primary', fontWeight: 500 }}>
            {t('connection.heading')}
          </Typography>
          <Typography variant="subtitle1" sx={{ color: 'text.secondary', mb: 2 }}>
            {t('connection.subtitle')}
          </Typography>
        </Box>

        <Paper elevation={0} sx={{ p: 3, mb: 2, bgcolor: 'background.paper', borderRadius: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, flexWrap: 'wrap' }}>
            <Typography variant="h6" sx={{ color: 'text.primary' }}>
              {t('connection.connection')}
            </Typography>
            <ConnectionStatusBadge status={status} message={error} />
          </Box>
          <Box
            sx={{
              mt: 2,
              p: 2,
              bgcolor: 'rgba(66, 66, 66, 0.3)',
              borderRadius: 1,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}
            >
              {t('connection.routerUrl')}
            </Typography>
            {editing ? (
              <Input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={handleKeyDown}
                sx={{
                  color: '#FF8C00',
                  fontFamily: 'monospace',
                  fontSize: '0.875rem',
                  width: '100%',
                  '&::before': { borderBottomColor: '#FF8C00' },
                  '&::after': { borderBottomColor: '#FF8C00' },
                }}
                inputProps={{ 'aria-label': t('connection.routerUrl') }}
              />
            ) : (
              <Typography
                variant="body2"
                onClick={startEditing}
                title={t('connection.clickToEdit')}
                sx={{
                  color: '#FF8C00',
                  fontFamily: 'monospace',
                  wordBreak: 'break-all',
                  cursor: 'pointer',
                  '&:hover': { opacity: 0.8 },
                }}
              >
                {routerUrl}
              </Typography>
            )}
          </Box>
        </Paper>

        {simControlKeyExprs && (
          <Box sx={{ mt: 2 }}>
            <SimControlPanel
              connected={status === 'connected' && controlStatus === 'connected'}
              session={controlSession}
              keyExprs={simControlKeyExprs}
            />
          </Box>
        )}

        <Box
          sx={{
            mt: 3,
            p: 2,
            bgcolor: 'rgba(255, 111, 0, 0.08)',
            borderRadius: 2,
            border: '1px solid',
            borderColor: 'rgba(255, 111, 0, 0.2)',
          }}
        >
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            <Box component="strong" sx={{ color: 'primary.main' }}>
              {t('connection.noteLabel')}
            </Box>{' '}
            {t('connection.noteText')}
          </Typography>
        </Box>
      </Container>
    </Box>
  )
}
