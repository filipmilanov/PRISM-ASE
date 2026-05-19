import { Box, Chip, Typography } from '@mui/material'
import type { ConnectionStatus } from '../../hooks/useZenohConnection'

interface ConnectionStatusBadgeProps {
  status: ConnectionStatus
  error: string | null
  routerUrl: string
}

export function ConnectionStatusBadge({ status, error, routerUrl }: ConnectionStatusBadgeProps) {
  const getStatusColor = (): 'default' | 'success' | 'error' | 'warning' => {
    switch (status) {
      case 'connected':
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
      case 'connecting':
        return 'Connecting'
      case 'error':
        return 'Error'
      default:
        return 'Disconnected'
    }
  }

  return (
    <Box>
      <Chip label={getStatusText()} color={getStatusColor()} size="small" sx={{ mb: 1 }} />
      {error && (
        <Typography
          variant="body2"
          sx={{
            color: 'error.main',
            fontWeight: 'bold',
            mb: 1,
          }}
        >
          {error}
        </Typography>
      )}
      <Typography variant="body2" color="text.secondary">
        {status === 'connecting' ? 'Preparing browser session...' : `Router: ${routerUrl}`}
      </Typography>
    </Box>
  )
}
