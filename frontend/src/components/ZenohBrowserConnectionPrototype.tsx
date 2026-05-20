import { Container, Typography, Box, Paper } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { ConnectionStatusBadge } from './shared/ConnectionStatusBadge'
import { ParameterForm } from './zenoh-browser-connection/ParameterForm'
import { PubSubTest } from './zenoh-browser-connection/PubSubTest'
import { useZenohConnection } from '../hooks/useZenohConnection'

// Default Zenoh router URL - can be configured via environment variable
const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

/**
 * ZenohBrowserConnectionPrototype - FR-08 Zenoh-TS Browser Connection Prototype
 *
 * Browser-based Zenoh connection demonstrating:
 * - Real-time parameter control via Zenoh services
 * - Pub-sub smoke test for CarState messages
 *
 * Related to work item #104
 */
export function ZenohBrowserConnectionPrototype() {
  const { t } = useTranslation()
  const connection = useZenohConnection(ZENOH_ROUTER_URL)

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        py: 3,
      }}
    >
      <Container maxWidth="md">
        <Box sx={{ mb: 3 }}>
          <Typography
            variant="overline"
            sx={{
              color: 'text.secondary',
              letterSpacing: 1.5,
            }}
          >
            {t('testbed.overline')}
          </Typography>
          <Typography
            variant="h3"
            gutterBottom
            sx={{
              color: 'text.primary',
              fontWeight: 500,
            }}
          >
            Zenoh-TS Browser Connection Prototype
          </Typography>
          <Typography
            variant="subtitle1"
            sx={{
              color: 'text.secondary',
              mb: 2,
            }}
          >
            Schema-driven React form for Pure Pursuit primary group parameter control
          </Typography>
        </Box>

        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 2,
            bgcolor: 'background.paper',
            borderRadius: 2,
          }}
        >
          <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
            Connection Status
          </Typography>
          <ConnectionStatusBadge
            label="Zenoh Connection"
            status={connection.status}
            message={connection.error}
            details={
              connection.status === 'connecting'
                ? 'Preparing browser session...'
                : `Router: ${connection.routerUrl}`
            }
          />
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
              Router URL
            </Typography>
            <Typography
              variant="body2"
              sx={{
                color: '#FF8C00',
                fontFamily: 'monospace',
                wordBreak: 'break-all',
              }}
            >
              {connection.routerUrl}
            </Typography>
          </Box>
        </Paper>

        <ParameterForm
          connected={connection.status === 'connected'}
          routerUrl={connection.routerUrl}
          session={connection.session}
        />

        <Box sx={{ mt: 2 }}>
          <PubSubTest connected={connection.status === 'connected'} session={connection.session} />
        </Box>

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
            <strong style={{ color: '#FF6F00' }}>Note:</strong> This is a prototype demonstrating
            the browser-based Zenoh connection architecture. Full CDR serialization and Zenoh-TS
            integration will be implemented in subsequent iterations.
          </Typography>
        </Box>
      </Container>
    </Box>
  )
}
