import { useState, useMemo, memo } from 'react'
import { useTranslation } from 'react-i18next'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import CircularProgress from '@mui/material/CircularProgress'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import { useParameterState } from '../../context/ParameterStateContext'
import {
  catalogByName,
  displayParamLabel,
  PARAMETER_GROUPS,
  type ParamSpec,
} from '../../lib/parameterCatalog'
import { SEGMENT_OVERRIDE_SAFE_PARAM_SET } from '../../constants'
import { overlayPanelSx } from './hudStyles'
import { displaySegmentName } from './trackSegments'
import type { SegmentOverrides } from './SegmentParamPanel'

interface ViewerParamPanelProps {
  segmentName: string | null
  /** Whether the track is actually split into multiple segments. */
  segmented: boolean
  overrides: SegmentOverrides | undefined
}

export const ViewerParamPanel = memo(function ViewerParamPanel({
  segmentName,
  segmented,
  overrides,
}: ViewerParamPanelProps) {
  const { t } = useTranslation()
  const { paramStates, busy } = useParameterState()
  const specByName = useMemo(() => catalogByName(), [])
  const [expanded, setExpanded] = useState(false)

  return (
    <Paper
      elevation={0}
      sx={{
        ...overlayPanelSx,
        position: 'absolute',
        left: 'var(--prism-overlay-panel-gap)',
        width: 'var(--prism-segment-list-panel-width)',
        maxHeight: 'calc(100% - var(--prism-overlay-panel-top) - var(--prism-overlay-panel-gap))',
      }}
    >
      {/* Header row — always visible */}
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
            flexShrink: 0,
          }}
        >
          {t('threeDVisualization.viewerParamPanel')}
        </Typography>
        {segmentName && (
          <Typography
            variant="caption"
            noWrap
            sx={{
              color: 'grey.600',
              fontSize: '0.6rem',
              fontFamily: 'monospace',
              flex: 1,
              minWidth: 0,
            }}
          >
            {segmented ? displaySegmentName(segmentName) : t('threeDVisualization.wholeTrack')}
          </Typography>
        )}
        {busy && <CircularProgress size={12} sx={{ color: 'grey.500', flexShrink: 0 }} />}
        <IconButton
          size="small"
          onClick={() => setExpanded((v) => !v)}
          sx={{ ml: 'auto', flexShrink: 0, color: 'grey.600', p: 0.25 }}
        >
          {expanded ? (
            <ExpandLessIcon sx={{ fontSize: 16 }} />
          ) : (
            <ExpandMoreIcon sx={{ fontSize: 16 }} />
          )}
        </IconButton>
      </Box>

      {/* Collapsible content — grid 1fr/0fr avoids height reflow, runs on compositor */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateRows: expanded ? '1fr' : '0fr',
          transition: 'grid-template-rows 150ms ease',
          overflow: 'hidden',
        }}
      >
        <Box sx={{ minHeight: 0 }}>
          {!segmentName ? (
            <Typography
              variant="caption"
              sx={{ display: 'block', px: 2, pb: 1.5, color: 'grey.600', fontSize: '0.65rem' }}
            >
              {t('threeDVisualization.noSegmentSelected')}
            </Typography>
          ) : (
            <Box sx={{ pb: 1 }}>
              {PARAMETER_GROUPS.map((group) => {
                const filtered = group.params.filter((name) =>
                  SEGMENT_OVERRIDE_SAFE_PARAM_SET.has(name),
                )
                if (filtered.length === 0) return null
                return (
                  <Box key={group.label} sx={{ mb: 0.5 }}>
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
                    {filtered.map((paramName) => {
                      const spec = specByName.get(paramName)
                      if (!spec) return null
                      return (
                        <ParamRow
                          key={paramName}
                          spec={spec}
                          liveValue={paramStates.get(paramName)?.value}
                          override={overrides?.[paramName]}
                        />
                      )
                    })}
                  </Box>
                )
              })}
            </Box>
          )}
        </Box>
      </Box>
    </Paper>
  )
})

const ParamRow = memo(function ParamRow({
  spec,
  liveValue,
  override,
}: {
  spec: ParamSpec
  liveValue: number | boolean | undefined
  override: { enabled: boolean; value: number | boolean } | undefined
}) {
  const isOverride = override?.enabled ?? false
  const displayValue = isOverride ? (override?.value ?? spec.default) : (liveValue ?? spec.default)
  const formatted =
    spec.rosType === 'bool' ? (displayValue ? 'true' : 'false') : String(displayValue)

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
        sx={{
          color: 'grey.500',
          fontSize: '0.6rem',
          fontFamily: 'monospace',
          lineHeight: 1.3,
        }}
      >
        {displayParamLabel(spec)}
      </Typography>
      <Typography
        variant="caption"
        sx={{
          color: isOverride ? 'primary.main' : 'grey.300',
          fontSize: '0.65rem',
          fontFamily: 'monospace',
          lineHeight: 1.3,
          ml: 1,
          flexShrink: 0,
        }}
      >
        {formatted}
        {isOverride ? '*' : ''}
      </Typography>
    </Box>
  )
})
