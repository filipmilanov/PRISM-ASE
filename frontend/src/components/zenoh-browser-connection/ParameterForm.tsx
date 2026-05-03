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
import {
  AdapterClient,
  PARAMETER_DOUBLE,
  type Parameter,
  type ParameterDescriptor,
} from '../../lib/adapter-client'
import { purePursuitParameterSchema } from './parameterSchema'
import { Slider } from '@mui/material'

interface ParameterFormProps {
  connected: boolean
  routerUrl: string
  session: Session | null
}

export function ParameterForm({ connected, routerUrl, session }: ParameterFormProps) {
  const [authToken, setAuthToken] = useState('')
  const [inputValues, setInputValues] = useState<Record<string, string>>({})
  const [currentValues, setCurrentValues] = useState<Record<string, number | null>>({})
  const [descriptors, setDescriptors] = useState<Record<string, ParameterDescriptor>>({})
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const adapterClient = useMemo(() => new AdapterClient(() => session), [session])

  const parameterNames = useMemo(() => purePursuitParameterSchema.map((field) => field.name), [])

  const fetchParameters = useCallback(async () => {
    console.info('[ParameterForm] Refresh clicked', {
      connected,
      hasSession: Boolean(session),
      authToken,
      parameterNames,
    })
    if (!connected || !session) {
      console.warn('[ParameterForm] Not fetching: not connected or no session')
      return
    }

    setLoading(true)
    setMessage(null)

    try {
      console.info('[ParameterForm] Calling describe/get...')
      const [descriptionResponse, currentResponse] = await Promise.all([
        adapterClient.describeParameters(authToken, parameterNames),
        adapterClient.getParameters(authToken, parameterNames),
      ])

      console.info('[ParameterForm] describe response:', descriptionResponse)
      console.info('[ParameterForm] get response:', currentResponse)

      const descriptorMap: Record<string, ParameterDescriptor> = {}
      for (const descriptor of descriptionResponse.descriptors) {
        descriptorMap[descriptor.name] = descriptor
      }

      const currentValueMap: Record<string, number | null> = {}
      const inputValueMap: Record<string, string> = {}

      for (const parameter of currentResponse.parameters) {
        const value = parameter.value.double_value ?? null
        currentValueMap[parameter.name] = value
        inputValueMap[parameter.name] = value === null ? '' : String(value)
      }

      setDescriptors(descriptorMap)
      setCurrentValues(currentValueMap)
      setInputValues(inputValueMap)
      setMessage({ type: 'success', text: 'Parameters loaded successfully' })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch parameters',
      })
    } finally {
      console.info('[ParameterForm] Fetch finished')
      setLoading(false)
    }
  }, [connected, session, authToken, adapterClient, parameterNames])

  const applyParameters = async () => {
    if (!connected || !session) return

    const parameters: Parameter[] = []

    for (const field of purePursuitParameterSchema) {
      const rawValue = inputValues[field.name]
      const numericValue = Number(rawValue)

      if (rawValue === undefined || rawValue === '' || Number.isNaN(numericValue)) {
        setMessage({
          type: 'error',
          text: `Invalid value for ${field.label}`,
        })
        return
      }

      const range = descriptors[field.name]?.floating_point_range?.[0]
      if (range && (numericValue < range.from_value || numericValue > range.to_value)) {
        setMessage({
          type: 'error',
          text: `${field.label} must be between ${range.from_value} and ${range.to_value}`,
        })
        return
      }

      parameters.push({
        name: field.name,
        value: {
          type: PARAMETER_DOUBLE,
          bool_value: false,
          integer_value: 0,
          double_value: numericValue,
          string_value: '',
          byte_array_value: [],
          bool_array_value: [],
          integer_array_value: [],
          double_array_value: [],
          string_array_value: [],
        },
      })
    }

    setLoading(true)
    setMessage(null)

    try {
      await adapterClient.setParameters(authToken, parameters)
      setMessage({ type: 'success', text: 'Parameters updated successfully' })
      await fetchParameters()
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update parameters',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (connected) {
      fetchParameters()
    }
  }, [connected, fetchParameters])

  return (
    <Card elevation={0} sx={{ bgcolor: 'background.paper', borderRadius: 2 }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ mb: 2 }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
            Parameter Viewing & Editing Panel
          </Typography>

          <Typography variant="h5" gutterBottom sx={{ color: 'text.primary' }}>
            Pure Pursuit Parameters
          </Typography>

          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            Schema-driven form for viewing and editing adapter parameters.
          </Typography>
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

        {purePursuitParameterSchema.map((field) => {
          const descriptor = descriptors[field.name]
          const range = descriptor?.floating_point_range?.[0]
          const currentValue = currentValues[field.name]

          return (
            <Box key={field.name} sx={{ mb: 2 }}>
              <TextField
                fullWidth
                label={`${field.label}${field.unit ? ` (${field.unit})` : ''}`}
                type="number"
                value={inputValues[field.name] ?? ''}
                onChange={(e) =>
                  setInputValues((prev) => ({
                    ...prev,
                    [field.name]: e.target.value,
                  }))
                }
                disabled={!connected || loading || descriptor?.read_only}
                slotProps={{
                  htmlInput: {
                    min: range?.from_value,
                    max: range?.to_value,
                    step: field.step ?? 0.1,
                  },
                }}
              />
              <Slider
                value={Number(inputValues[field.name] ?? 0)}
                min={range?.from_value}
                max={range?.to_value}
                step={field.step ?? 0.1}
                onChange={(_, value) =>
                  setInputValues((prev) => ({
                    ...prev,
                    [field.name]: String(value),
                  }))
                }
                disabled={!connected || loading || descriptor?.read_only}
              />
              <Button
                onClick={() =>
                  setInputValues((prev) => ({
                    ...prev,
                    [field.name]: currentValue === null ? '' : String(currentValue),
                  }))
                }
              >
                Reset
              </Button>

              <Typography variant="caption" color="text.secondary">
                Current value:{' '}
                {currentValue !== undefined && currentValue !== null
                  ? `${currentValue}${field.unit ? ` ${field.unit}` : ''}`
                  : '-'}
                {range ? ` | Range: ${range.from_value} - ${range.to_value}` : ''}
                {descriptor?.read_only ? ' | Read-only' : ''}
              </Typography>
            </Box>
          )
        })}

        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            onClick={fetchParameters}
            disabled={!connected || loading}
            startIcon={loading ? <CircularProgress size={16} /> : null}
          >
            Refresh
          </Button>

          <Button
            variant="contained"
            onClick={applyParameters}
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
