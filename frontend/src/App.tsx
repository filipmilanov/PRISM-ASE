import { Container, Typography, Box, Paper } from '@mui/material'
import { ConnectionStatusBadge } from './components/ConnectionStatusBadge'
import { ParameterForm } from './components/ParameterForm'
import { useZenohConnection } from './hooks/useZenohConnection'
import './App.css'

// Default Zenoh router URL - can be configured via environment variable
const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

function App() {
  const connection = useZenohConnection(ZENOH_ROUTER_URL)

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="overline" color="text.secondary">
          [MS1] FR-08 PRISM Integration Testbed
        </Typography>
        <Typography variant="h3" gutterBottom>
          Zenoh-TS Browser Connection Prototype
        </Typography>
        <Typography variant="subtitle1" color="text.secondary" sx={{ mb: 2 }}>
          Schema-driven React form for Pure Pursuit primary group parameter control
        </Typography>
      </Box>

      <Paper elevation={2} sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Connection Status
        </Typography>
        <ConnectionStatusBadge
          status={connection.status}
          error={connection.error}
          routerUrl={connection.routerUrl}
        />
      </Paper>

      <ParameterForm
        connected={connection.status === 'connected'}
        routerUrl={connection.routerUrl}
      />

      <Box sx={{ mt: 4, p: 2, bgcolor: 'action.hover', borderRadius: 1 }}>
        <Typography variant="caption" color="text.secondary">
          <strong>Note:</strong> This is a prototype demonstrating the browser-based Zenoh
          connection architecture. Full CDR serialization and Zenoh-TS integration will be
          implemented in subsequent iterations.
        </Typography>
      </Box>
    </Container>
  )
}

export default App
