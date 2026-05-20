import { Box, Chip, Typography } from '@mui/material'

export type ConnectionStatusType = 'connected' | 'connecting' | 'disconnected' | 'error' | 'ready'

interface ConnectionStatusBadgeProps {
  label: string
  status: ConnectionStatusType
  message?: string | null
  details?: string | null
}

export function ConnectionStatusBadge({
  label,
  status,
  message,
  details,
}: ConnectionStatusBadgeProps) {
  const getStatusColor = (): 'default' | 'success' | 'error' | 'warning' => {
    switch (status) {
      case 'connected':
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
        return 'Connected'
      case 'ready':
        return 'Ready'
      case 'connecting':
        return 'Connecting'
      case 'error':
        return 'Error'
      default:
        return 'Disconnected'
    }
  }

  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 0.5, fontWeight: 600 }}>
        {label}
      </Typography>
      <Chip label={getStatusText()} color={getStatusColor()} size="small" sx={{ mb: 1 }} />
      {message && (
        <Typography
          variant="body2"
          sx={{
            color: status === 'error' ? 'error.main' : 'text.secondary',
            mb: details ? 0.5 : 0,
          }}
        >
          {message}
        </Typography>
      )}
      {details && (
        <Typography variant="caption" color="text.secondary">
          {details}
        </Typography>
      )}
    </Box>
  )
}
