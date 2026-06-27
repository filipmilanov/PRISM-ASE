import { useState, memo } from 'react'
import { useTranslation } from 'react-i18next'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import { overlayPanelSx } from './hudStyles'

export interface TelemetrySnapshot {
  /** Ground speed (m/s): hypot of ENU linear x,y */
  speedMps: number
  /** ENU yaw in degrees: 0 = East, 90 = North */
  yawDeg: number
  /** Yaw rate in degrees/s */
  yawRateDegPerS: number
  /** ENU position X (m) */
  posX: number
  /** ENU position Y (m) */
  posY: number
  /** Control command steering, normalised –1…+1 (null until first message) */
  steeringNorm: number | null
  /** Throttle command 0…1 */
  throttle: number | null
  /** Brake command 0…1 */
  brake: number | null
}

/** Max steering angle used by CarModel — keep in sync with MAX_STEER_RAD there. */
const MAX_STEER_DEG = 30

interface TelemetryHUDProps {
  telemetry: TelemetrySnapshot | null
}

/** Formats a number to a fixed number of decimals, returning "—" when null. */
function fmt(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined) return '—'
  return value.toFixed(decimals)
}

const Row = memo(function Row({ label, value }: { label: string; value: string }) {
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        px: 2,
        py: 0.15,
      }}
    >
      <Typography
        variant="caption"
        sx={{ color: 'grey.500', fontSize: '0.6rem', fontFamily: 'monospace', lineHeight: 1.3 }}
      >
        {label}
      </Typography>
      <Typography
        variant="caption"
        sx={{
          color: 'grey.300',
          fontSize: '0.65rem',
          fontFamily: 'monospace',
          lineHeight: 1.3,
          ml: 1,
          flexShrink: 0,
        }}
      >
        {value}
      </Typography>
    </Box>
  )
})

export const TelemetryHUD = memo(function TelemetryHUD({ telemetry }: TelemetryHUDProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)

  return (
    <Paper
      elevation={0}
      sx={{
        ...overlayPanelSx,
        position: 'absolute',
        left: 'calc(var(--prism-segment-list-panel-width) + var(--prism-overlay-panel-gap) * 2)',
        width: 'var(--prism-segment-list-panel-width)',
        maxHeight: 'calc(100% - var(--prism-overlay-panel-top) - var(--prism-overlay-panel-gap))',
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 2,
          pt: 1.5,
          pb: 1,
          gap: 1,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: 'grey.500',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontSize: '0.7rem',
            flex: 1,
          }}
        >
          {t('threeDVisualization.telemetryPanel')}
        </Typography>
        <IconButton
          size="small"
          onClick={() => setExpanded((v) => !v)}
          sx={{ flexShrink: 0, color: 'grey.600', p: 0.25 }}
        >
          {expanded ? (
            <ExpandLessIcon sx={{ fontSize: 16 }} />
          ) : (
            <ExpandMoreIcon sx={{ fontSize: 16 }} />
          )}
        </IconButton>
      </Box>

      {/* Collapsible content — grid 1fr/0fr, no layout reflow */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateRows: expanded ? '1fr' : '0fr',
          transition: 'grid-template-rows 150ms ease',
          overflow: 'hidden',
        }}
      >
        <Box sx={{ minHeight: 0 }}>
          {telemetry === null ? (
            <Typography
              variant="caption"
              sx={{ display: 'block', px: 2, pb: 1.5, color: 'grey.600', fontSize: '0.65rem' }}
            >
              {t('threeDVisualization.noCarData')}
            </Typography>
          ) : (
            <Box sx={{ pb: 1 }}>
              <Row label="Speed, m/s" value={fmt(telemetry.speedMps, 2)} />
              <Row
                label="Steering, °"
                value={
                  telemetry.steeringNorm !== null
                    ? fmt(telemetry.steeringNorm * MAX_STEER_DEG, 1)
                    : '—'
                }
              />
              <Row label="Throttle" value={fmt(telemetry.throttle, 2)} />
              <Row label="Brake" value={fmt(telemetry.brake, 2)} />
            </Box>
          )}
        </Box>
      </Box>
    </Paper>
  )
})
