import { memo } from 'react'
import { Box, Chip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'

export type ConnectionStatusType =
  | 'connected'
  | 'connecting'
  | 'disconnected'
  | 'error'
  | 'live'
  | 'ready'

interface ConnectionStatusBadgeProps {
  label?: string
  status: ConnectionStatusType
  message?: string | null
}

function deriveErrorReason(message: string): string {
  if (/timeout/i.test(message)) return 'Timeout'
  // Extract first 1-2 meaningful words, stripping common prefixes
  const cleaned = message.replace(/^connection\s+/i, '').replace(/[.!?].*$/, '')
  const words = cleaned.split(/\s+/).slice(0, 2)
  return words.join(' ') || ''
}

export const ConnectionStatusBadge = memo(function ConnectionStatusBadge({
  label,
  status,
  message,
}: ConnectionStatusBadgeProps) {
  const { t } = useTranslation()

  const getStatusColor = (): 'default' | 'success' | 'error' | 'warning' => {
    switch (status) {
      case 'connected':
      case 'live':
      case 'ready':
        return 'success'
      case 'connecting':
        return 'warning'
      case 'error':
        return 'error'
      default:
        return 'default'
    }
  }

  const getStatusText = (): string => {
    switch (status) {
      case 'connected':
        return t('connectionStatus.connected')
      case 'live':
        return t('connectionStatus.live')
      case 'ready':
        return t('connectionStatus.ready')
      case 'connecting':
        return t('connectionStatus.connecting')
      case 'error':
        return message
          ? t('connectionStatus.errorReason', { reason: deriveErrorReason(message) })
          : t('connectionStatus.error')
      default:
        return t('connectionStatus.disconnected')
    }
  }

  return (
    <Box sx={{ mb: label ? 1.5 : 0 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: message && status !== 'error' ? 0.25 : 0,
        }}
      >
        {label && (
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {label}
          </Typography>
        )}
        <Chip
          label={getStatusText()}
          color={getStatusColor()}
          size="small"
          sx={{ fontSize: '0.75rem' }}
        />
      </Box>
      {message && status !== 'error' && (
        <Typography
          variant="caption"
          sx={{
            color: 'text.secondary',
          }}
        >
          {message}
        </Typography>
      )}
    </Box>
  )
})
