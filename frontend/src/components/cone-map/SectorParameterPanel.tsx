import { useState, useMemo, useCallback } from 'react'
import {
  Box,
  Typography,
  TextField,
  Switch,
  Chip,
  Tooltip,
  IconButton,
  Divider,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import {
  PARAMETER_CATALOG,
  PARAMETER_GROUPS,
  catalogByName,
  validateParam,
} from '../../lib/parameterService'
import type { Sector } from './detectSectors'
import type { TrackPoint } from './types'
import { arcLengthM } from './trackUtils'

// ─── Types ────────────────────────────────────────────────────────────────────

export type SectorParamOverrides = Record<number, Record<string, number | boolean>>

const SECTOR_COLORS: Record<string, string> = {
  straight: '#22c55e',
  corner: '#f59e0b',
  hairpin: '#ef4444',
}

// ─── Component ────────────────────────────────────────────────────────────────

interface SectorParameterPanelProps {
  sector: Sector
  track: TrackPoint[]
  globalValues: Map<string, number | boolean>
  overrides: Record<string, number | boolean>
  onOverrideChange: (paramName: string, value: number | boolean | null) => void
  onClose: () => void
  onEdit?: () => void
  isEditing?: boolean
}

export function SectorParameterPanel({
  sector,
  track,
  globalValues,
  overrides,
  onOverrideChange,
  onClose,
  onEdit,
  isEditing,
}: SectorParameterPanelProps) {
  const [editing, setEditing] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const cat = useMemo(() => catalogByName(), [])
  const length = arcLengthM(track, sector.startIndex, sector.endIndex)
  const color = SECTOR_COLORS[sector.type] ?? '#fff'
  const icon = sector.type === 'straight' ? '↑' : sector.type === 'hairpin' ? '↺' : '↻'
  const label = sector.type.charAt(0).toUpperCase() + sector.type.slice(1)

  const currentValues = useMemo(() => {
    const m = new Map<string, number | boolean>()
    for (const spec of PARAMETER_CATALOG) {
      m.set(spec.name, overrides[spec.name] ?? globalValues.get(spec.name) ?? spec.default)
    }
    return m
  }, [overrides, globalValues])

  const startEdit = useCallback(
    (name: string) => {
      const val = currentValues.get(name)
      setEditing(name)
      setEditValue(String(val))
      setError(null)
    },
    [currentValues],
  )

  const cancelEdit = useCallback(() => {
    setEditing(null)
    setEditValue('')
    setError(null)
  }, [])

  const commitEdit = useCallback(() => {
    if (!editing) return
    const spec = cat.get(editing)
    if (!spec) return
    let value: number | boolean
    if (spec.rosType === 'bool') {
      value = editValue === 'true'
    } else {
      value = Number(editValue)
    }
    const err = validateParam(spec, value, currentValues)
    if (err) {
      setError(err)
      return
    }
    onOverrideChange(editing, value)
    setEditing(null)
    setEditValue('')
    setError(null)
  }, [editing, editValue, cat, currentValues, onOverrideChange])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') commitEdit()
      if (e.key === 'Escape') cancelEdit()
    },
    [commitEdit, cancelEdit],
  )

  const toggleBool = useCallback(
    (name: string) => {
      const current = currentValues.get(name) as boolean
      onOverrideChange(name, !current)
    },
    [currentValues, onOverrideChange],
  )

  const resetParam = useCallback(
    (name: string) => {
      onOverrideChange(name, null)
    },
    [onOverrideChange],
  )

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 16,
        left: 16,
        zIndex: 10,
        background: 'rgba(10,12,20,0.95)',
        border: `2px solid ${color}`,
        borderRadius: 12,
        width: 360,
        maxHeight: 'calc(100% - 32px)',
        display: 'flex',
        flexDirection: 'column',
        color: '#fff',
        fontFamily: 'monospace',
        backdropFilter: 'blur(8px)',
        boxShadow: `0 0 20px ${color}44`,
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div style={{ padding: '12px 16px', flexShrink: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <span style={{ fontSize: 18, fontWeight: 700, color }}>
            {icon} Sector {sector.id}
          </span>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#888',
              cursor: 'pointer',
              fontSize: 16,
              padding: 0,
            }}
          >
            ✕
          </button>
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
          <span style={{ color: '#aaa' }}>
            Type: <span style={{ color, fontWeight: 600 }}>{label}</span>
          </span>
          <span style={{ color: '#aaa' }}>
            Length: <span style={{ color: '#fff', fontWeight: 600 }}>{length.toFixed(1)}m</span>
          </span>
        </div>
        <button
          onClick={onEdit}
          style={{
            marginTop: 10,
            width: '100%',
            background: isEditing ? color : 'transparent',
            border: `1px solid ${color}`,
            borderRadius: 6,
            color: isEditing ? '#000' : color,
            cursor: 'pointer',
            padding: '5px 0',
            fontFamily: 'monospace',
            fontWeight: 700,
            fontSize: 12,
          }}
        >
          {isEditing ? '✓ Done' : '✎ Edit boundaries'}
        </button>
      </div>

      <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)' }} />

      {/* Parameter overrides — scrollable */}
      <div style={{ overflowY: 'auto', flex: 1, padding: '8px 0' }}>
        <div
          style={{
            padding: '4px 16px 8px',
            fontSize: 11,
            color: '#888',
            textTransform: 'uppercase',
            letterSpacing: 1,
          }}
        >
          Parameter Overrides
        </div>
        {PARAMETER_GROUPS.map((group) => (
          <Accordion
            key={group.label}
            disableGutters
            elevation={0}
            defaultExpanded
            sx={{
              background: 'transparent',
              '&:before': { display: 'none' },
              '& .MuiAccordionSummary-root': { minHeight: 32, px: 2 },
              '& .MuiAccordionSummary-content': { margin: '4px 0' },
            }}
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon sx={{ fontSize: 16, color: '#888' }} />}>
              <Typography
                sx={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'primary.main',
                  textTransform: 'uppercase',
                  letterSpacing: 0.8,
                }}
              >
                {group.label}
              </Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0, pb: 1 }}>
              {group.params.map((name) => {
                const spec = cat.get(name)
                if (!spec) return null
                const val = currentValues.get(name) ?? spec.default
                const isOverridden = name in overrides
                const isBool = spec.rosType === 'bool'
                const isEditingThis = editing === name

                return (
                  <Box
                    key={name}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      px: 2,
                      py: 0.5,
                      gap: 1,
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.03)' },
                    }}
                  >
                    {/* Name */}
                    <Tooltip title={spec.description} placement="right" arrow>
                      <Typography
                        sx={{
                          fontSize: '0.72rem',
                          fontFamily: 'monospace',
                          color: isOverridden ? color : 'text.secondary',
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {name}
                      </Typography>
                    </Tooltip>

                    {/* Value */}
                    {isBool ? (
                      <Switch
                        checked={val as boolean}
                        onChange={() => toggleBool(name)}
                        size="small"
                        sx={{ transform: 'scale(0.8)' }}
                      />
                    ) : isEditingThis ? (
                      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                        <TextField
                          size="small"
                          type="number"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={handleKeyDown}
                          onBlur={commitEdit}
                          error={!!error}
                          autoFocus
                          slotProps={{
                            htmlInput: {
                              step: spec.rosType === 'int' ? 1 : 'any',
                              style: {
                                fontFamily: 'monospace',
                                fontSize: '0.72rem',
                                padding: '2px 6px',
                              },
                            },
                          }}
                          sx={{
                            width: 90,
                            '& .MuiOutlinedInput-root': {
                              '& fieldset': { borderColor: `${color}66` },
                            },
                          }}
                        />
                        {error && (
                          <Typography
                            variant="caption"
                            sx={{ color: 'error.main', fontSize: '0.6rem' }}
                          >
                            {error}
                          </Typography>
                        )}
                      </Box>
                    ) : (
                      <Typography
                        onClick={() => startEdit(name)}
                        sx={{
                          fontSize: '0.72rem',
                          fontFamily: 'monospace',
                          color: isOverridden ? color : 'text.secondary',
                          cursor: 'pointer',
                          minWidth: 60,
                          textAlign: 'right',
                          '&:hover': { color: color, textDecoration: 'underline' },
                        }}
                      >
                        {typeof val === 'number' ? val : String(val)}
                      </Typography>
                    )}

                    {/* Type chip */}
                    <Chip
                      label={spec.rosType}
                      size="small"
                      sx={{
                        fontSize: '0.6rem',
                        height: 16,
                        bgcolor: 'rgba(255,255,255,0.05)',
                        color: 'text.disabled',
                        minWidth: 36,
                      }}
                    />

                    {/* Reset button */}
                    <IconButton
                      size="small"
                      onClick={() => resetParam(name)}
                      disabled={!isOverridden}
                      sx={{ p: 0.25, opacity: isOverridden ? 1 : 0.2 }}
                      title="Reset to global value"
                    >
                      <RestartAltIcon sx={{ fontSize: 12 }} />
                    </IconButton>
                  </Box>
                )
              })}
            </AccordionDetails>
          </Accordion>
        ))}
      </div>
    </div>
  )
}
