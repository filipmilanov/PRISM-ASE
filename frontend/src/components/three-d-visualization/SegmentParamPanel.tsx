import { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import { useParameterState } from '../../context/ParameterStateContext'
import { PARAMETER_GROUPS, catalogByName, type ParamSpec } from '../../lib/parameterCatalog'
import { SAFE_SEGMENT_PARAM_SET } from '../../lib/segmentOverrideService'

// Types

export interface SegmentParamOverride {
  enabled: boolean
  value: number | boolean
}

export type SegmentOverrides = Record<string, SegmentParamOverride>

interface SegmentParamPanelProps {
  segmentName: string
  overrides: SegmentOverrides | undefined
  onOverrideChange: (paramName: string, override: SegmentParamOverride) => void
}

// Component

export function SegmentParamPanel({
  segmentName,
  overrides,
  onOverrideChange,
}: SegmentParamPanelProps) {
  const { t } = useTranslation()
  const { paramStates, busy } = useParameterState()
  const specByName = catalogByName()

  return (
    <Paper
      sx={{
        position: 'absolute',
        left: 244,
        top: 12,
        width: 275,
        maxHeight: 'calc(100% - 24px)',
        overflowY: 'auto',
        zIndex: 10,
        bgcolor: 'rgba(30, 30, 30, 0.85)',
        backdropFilter: 'blur(6px)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 1,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          pt: 1.5,
          pb: 0.5,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: 'grey.500',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontSize: '0.7rem',
          }}
        >
          {t('threeDVisualization.segmentParamTuning')}
        </Typography>
        <Typography
          variant="caption"
          sx={{ color: 'grey.600', fontSize: '0.6rem', fontFamily: 'monospace' }}
        >
          {segmentName}
        </Typography>
        {busy && <CircularProgress size={12} sx={{ color: 'grey.500' }} />}
      </Box>

      <Box sx={{ pb: 1 }}>
        {PARAMETER_GROUPS.map((group) => (
          <Box key={group.label} sx={{ mb: 1 }}>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                px: 2,
                py: 0.25,
                color: 'grey.600',
                fontSize: '0.6rem',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              {group.label}
            </Typography>
            {group.params
              .filter((paramName) => SAFE_SEGMENT_PARAM_SET.has(paramName))
              .map((paramName) => {
                const spec = specByName.get(paramName)
                if (!spec) return null
                return (
                  <ParamOverrideRow
                    key={paramName}
                    spec={spec}
                    liveValue={paramStates.get(paramName)?.value}
                    override={overrides?.[paramName]}
                    onChange={(ov) => onOverrideChange(paramName, ov)}
                  />
                )
              })}
          </Box>
        ))}
      </Box>
    </Paper>
  )
}

// Single parameter row

function ParamOverrideRow({
  spec,
  liveValue,
  override,
  onChange,
}: {
  spec: ParamSpec
  liveValue: number | boolean | undefined
  override: SegmentParamOverride | undefined
  onChange: (override: SegmentParamOverride) => void
}) {
  const enabled = override?.enabled ?? false
  const displayValue = enabled ? override!.value : (liveValue ?? spec.default)

  const handleToggle = useCallback(() => {
    if (enabled) {
      onChange({ enabled: false, value: spec.default })
    } else {
      const v = liveValue ?? spec.default
      onChange({
        enabled: true,
        value: typeof v === 'boolean' ? v : Number(v),
      })
    }
  }, [enabled, liveValue, spec.default, onChange])

  return (
    <Tooltip title={spec.description} placement="right" arrow>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          px: 1.5,
          py: 0.25,
          minHeight: 28,
          '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' },
          opacity: enabled ? 1 : 0.7,
        }}
      >
        <Switch
          checked={enabled}
          onChange={handleToggle}
          size="small"
          sx={{
            transform: 'scale(0.7)',
            p: 0,
            mr: -0.5,
          }}
        />
        <Typography
          variant="caption"
          sx={{
            flex: 1,
            fontSize: '0.65rem',
            fontFamily: 'monospace',
            color: enabled ? 'primary.light' : 'grey.400',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {spec.name}
        </Typography>
        {enabled ? (
          spec.rosType === 'bool' ? (
            <Switch
              checked={!!override?.value}
              onChange={(_, v) => onChange({ enabled: true, value: v })}
              size="small"
              sx={{ transform: 'scale(0.6)', p: 0 }}
            />
          ) : (
            <OverrideValueInput
              spec={spec}
              value={override!.value as number}
              onChange={(v) => onChange({ enabled: true, value: v })}
            />
          )
        ) : (
          <Typography
            variant="caption"
            sx={{
              fontSize: '0.6rem',
              fontFamily: 'monospace',
              color: 'grey.600',
              minWidth: 32,
              textAlign: 'right',
            }}
          >
            {typeof displayValue === 'boolean'
              ? displayValue
                ? 'true'
                : 'false'
              : Number(displayValue).toFixed(2)}
          </Typography>
        )}
      </Box>
    </Tooltip>
  )
}

// Inline numeric value editor

function OverrideValueInput({
  spec,
  value,
  onChange,
}: {
  spec: ParamSpec
  value: number
  onChange: (v: number) => void
}) {
  const [editValue, setEditValue] = useState(String(value))
  const [error, setError] = useState<string | null>(null)

  const validate = (raw: string): boolean => {
    const num = Number(raw)
    if (!Number.isFinite(num)) {
      setError('Invalid')
      return false
    }
    if (spec.rosType === 'int' && !Number.isInteger(num)) {
      setError('Integer required')
      return false
    }
    if (spec.min !== null) {
      if (spec.minExclusive ? num <= spec.min : num < spec.min) {
        setError(`${spec.minExclusive ? '>' : '≥'} ${spec.min}`)
        return false
      }
    }
    if (spec.max !== null) {
      if (spec.maxExclusive ? num >= spec.max : num > spec.max) {
        setError(`${spec.maxExclusive ? '<' : '≤'} ${spec.max}`)
        return false
      }
    }
    setError(null)
    return true
  }

  const commit = useCallback(
    (raw: string) => {
      const num = Number(raw)
      if (validate(raw)) {
        onChange(num)
      } else {
        setEditValue(String(value)) // revert
        setError(null)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, onChange, spec],
  )

  return (
    <TextField
      value={editValue}
      onChange={(e) => {
        setEditValue(e.target.value)
        setError(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(editValue)
        if (e.key === 'Escape') {
          setEditValue(String(value))
          setError(null)
        }
      }}
      onBlur={() => commit(editValue)}
      size="small"
      variant="standard"
      error={error !== null}
      helperText={error}
      slotProps={{
        input: { style: { fontSize: '0.6rem', fontFamily: 'monospace', padding: 0 } },
        formHelperText: { style: { fontSize: '0.5rem', margin: 0 } },
      }}
      sx={{ width: 50 }}
    />
  )
}
