import { useState, useEffect, useCallback, useMemo } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
} from '@mui/material'
import { AdapterClient } from '../../lib/adapter-client'

const VELOCITY_PARAMETER = 'velocity_desired'

interface ParameterFormProps {
  connected: boolean
  routerUrl: string
  session: Session | null
}

export function ParameterForm({ connected, routerUrl, session }: ParameterFormProps) {
  const [authToken, setAuthToken] = useState('')
  const [velocity, setVelocity] = useState<string>('')
  const [currentValue, setCurrentValue] = useState<number | null>(null)
  const [allowedRange, setAllowedRange] = useState<{ min: number; max: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const adapterClient = useMemo(() => new AdapterClient(() => session), [session])

  const fetchParameter = useCallback(async () => {
    if (!connected || !session) return

    setLoading(true)
    setMessage(null)

    try {
      console.info('[adapter] Fetching velocity parameter...')
      const state = await adapterClient.readVelocityControl(authToken)

      setCurrentValue(state.currentValue)
      if (state.currentValue !== null) {
        setVelocity(state.currentValue.toString())
      }

      if (state.minValue !== null && state.maxValue !== null) {
        setAllowedRange({ min: state.minValue, max: state.maxValue })
      }

      setMessage({ type: 'success', text: 'Parameter loaded successfully' })
      console.info('[adapter] Parameter loaded:', state)
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to fetch parameter'
      console.error('[adapter] Fetch failed:', errorMsg)
      setMessage({ type: 'error', text: errorMsg })
    } finally {
      setLoading(false)
    }
  }, [connected, session, authToken, adapterClient])

  const applyParameter = async () => {
    if (!connected || !session) return

    const velocityValue = parseFloat(velocity)
    if (isNaN(velocityValue)) {
      setMessage({ type: 'error', text: 'Invalid velocity value' })
      return
    }

    if (allowedRange && (velocityValue < allowedRange.min || velocityValue > allowedRange.max)) {
      setMessage({
        type: 'error',
        text: `Velocity must be between ${allowedRange.min} and ${allowedRange.max}`,
      })
      return
    }

    setLoading(true)
    setMessage(null)

    try {
      console.info('[adapter] Setting velocity to', velocityValue)
      const result = await adapterClient.setVelocity(authToken, velocityValue)

      console.info('[adapter] Set result:', result)

      if (result.successful) {
        setCurrentValue(velocityValue)
        setMessage({ type: 'success', text: 'Parameter updated successfully' })
        console.info('[adapter] Parameter updated successfully')
      } else {
        const reason = result.reason || 'Update failed'
        console.error('[adapter] Update rejected:', reason)
        throw new Error(reason)
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to update parameter'
      console.error('[adapter] Update failed:', err)
      setMessage({ type: 'error', text: errorMsg })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (connected) {
      fetchParameter()
    }
  }, [connected, fetchParameter])

  return (
    <Card
      elevation={0}
      sx={{
        bgcolor: 'background.paper',
        borderRadius: 2,
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ mb: 2 }}>
          <Typography
            variant="overline"
            sx={{
              color: 'text.secondary',
              letterSpacing: 1.5,
            }}
          >
            Adapter Service Check
          </Typography>
          <Typography variant="h5" gutterBottom sx={{ color: 'text.primary' }}>
            {VELOCITY_PARAMETER}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            Read and update the mock controller velocity through
            <code
              style={{
                margin: '0 4px',
                padding: '2px 6px',
                backgroundColor: 'rgba(255, 111, 0, 0.1)',
                borderRadius: '4px',
                color: '#FF8C00',
              }}
            >
              /prism/adapter/get_parameters
            </code>{' '}
            and
            <code
              style={{
                margin: '0 4px',
                padding: '2px 6px',
                backgroundColor: 'rgba(255, 111, 0, 0.1)',
                borderRadius: '4px',
                color: '#FF8C00',
              }}
            >
              /prism/adapter/set_parameters
            </code>
            .
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Current Value
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
              {currentValue !== null ? `${currentValue.toFixed(1)} m/s` : '-'}
            </Typography>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Allowed Range
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
              {allowedRange ? `${allowedRange.min} - ${allowedRange.max} m/s` : '-'}
            </Typography>
          </Box>
        </Box>

        {message && (
          <Alert severity={message.type} sx={{ mb: 2 }}>
            {message.text}
          </Alert>
        )}

        <TextField
          fullWidth
          label="Auth Token"
          type="password"
          value={authToken}
          onChange={(e) => setAuthToken(e.target.value)}
          placeholder="Leave blank in debug mode"
          disabled={!connected || loading}
          sx={{ mb: 2 }}
        />

        <TextField
          fullWidth
          label="Desired Velocity (m/s)"
          type="number"
          value={velocity}
          onChange={(e) => setVelocity(e.target.value)}
          placeholder="3.0"
          disabled={!connected || loading}
          slotProps={{
            htmlInput: {
              min: allowedRange?.min ?? 0,
              max: allowedRange?.max ?? 10,
              step: 0.1,
            },
          }}
          sx={{ mb: 2 }}
        />

        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            onClick={fetchParameter}
            disabled={!connected || loading}
            startIcon={loading ? <CircularProgress size={16} /> : null}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            onClick={applyParameter}
            disabled={!connected || loading}
            startIcon={loading ? <CircularProgress size={16} /> : null}
          >
            Apply
          </Button>
        </Box>

        <Box sx={{ mt: 2 }}>
          <Typography variant="caption" color="text.secondary">
            Router URL:
          </Typography>
          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
            {routerUrl}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  )
}
