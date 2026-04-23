import { useState, useEffect, useCallback } from 'react'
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
import type {
  ParameterDescriptor,
  GetParametersResponse,
  SetParametersResponse,
} from '../types/zenoh'
import { PARAMETER_TYPE, VELOCITY_PARAMETER } from '../types/zenoh'

interface ParameterFormProps {
  connected: boolean
  routerUrl: string
}

export function ParameterForm({ connected, routerUrl }: ParameterFormProps) {
  const [authToken, setAuthToken] = useState('')
  const [velocity, setVelocity] = useState<string>('')
  const [currentValue, setCurrentValue] = useState<number | null>(null)
  const [allowedRange, setAllowedRange] = useState<{ min: number; max: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Fetch current parameter value and descriptor
  const fetchParameter = useCallback(async () => {
    if (!connected) return

    setLoading(true)
    setMessage(null)

    try {
      // Prototype: In production, this would call Zenoh services
      // using @eclipse-zenoh/zenoh-ts and CDR serialization
      // For now, we simulate the service call

      await new Promise((resolve) => setTimeout(resolve, 500))

      // Simulated response from get_parameters service
      const mockGetResponse: GetParametersResponse = {
        values: [
          {
            type: PARAMETER_TYPE.DOUBLE,
            double_value: 3.0,
          },
        ],
      }

      // Simulated response from describe_parameters service
      const mockDescriptor: ParameterDescriptor = {
        name: VELOCITY_PARAMETER,
        read_only: false,
        floating_point_range: [
          {
            from_value: 0.0,
            to_value: 10.0,
          },
        ],
      }

      if (mockGetResponse.values[0]?.double_value !== undefined) {
        setCurrentValue(mockGetResponse.values[0].double_value)
        setVelocity(mockGetResponse.values[0].double_value.toString())
      }

      if (mockDescriptor.floating_point_range && mockDescriptor.floating_point_range.length > 0) {
        const range = mockDescriptor.floating_point_range[0]
        setAllowedRange({ min: range.from_value, max: range.to_value })
      }

      setMessage({ type: 'success', text: 'Parameter loaded successfully' })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch parameter',
      })
    } finally {
      setLoading(false)
    }
  }, [connected])

  // Apply new parameter value
  const applyParameter = async () => {
    if (!connected) return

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
      // Prototype: In production, this would call set_parameters service
      await new Promise((resolve) => setTimeout(resolve, 500))

      // Simulated response from set_parameters service
      const mockSetResponse: SetParametersResponse = {
        results: [
          {
            successful: true,
            reason: '',
          },
        ],
      }

      if (mockSetResponse.results[0]?.successful) {
        setCurrentValue(velocityValue)
        setMessage({ type: 'success', text: 'Parameter updated successfully' })
      } else {
        throw new Error(mockSetResponse.results[0]?.reason || 'Update failed')
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update parameter',
      })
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
