import { useState, useCallback, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ExploreIcon from '@mui/icons-material/Explore'
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar'
import SatelliteAltIcon from '@mui/icons-material/SatelliteAlt'
import type { CameraControllerHandle, CameraMode } from './CameraController'
import { hudIconButtonSx } from './hudStyles'

interface CameraToggleHUDProps {
  cameraRef: RefObject<CameraControllerHandle | null>
  disabled?: boolean
  sxTop?: number | string
}

const ACTIVE_SX = {
  color: 'primary.main',
  bgcolor: 'rgba(25,118,210,0.18)',
  '&:hover': { bgcolor: 'rgba(25,118,210,0.28)', color: 'primary.light' },
} as const

/** HUD with three camera-mode buttons: free orbit, chase, and top-down overview. */
export function CameraToggleHUD({ cameraRef, disabled = false, sxTop = 12 }: CameraToggleHUDProps) {
  const { t } = useTranslation()
  const [activeMode, setActiveMode] = useState<CameraMode>('free')

  const handleSetMode = useCallback(
    (next: CameraMode) => {
      if (disabled) return
      cameraRef.current?.setMode(next)
      setActiveMode(next)
    },
    [cameraRef, disabled],
  )

  const buttons: { mode: CameraMode; icon: React.ReactNode; labelKey: string }[] = [
    {
      mode: 'free',
      icon: <ExploreIcon />,
      labelKey: disabled
        ? 'threeDVisualization.cameraDisabledInEditor'
        : 'threeDVisualization.freeCamera',
    },
    {
      mode: 'chase',
      icon: <DirectionsCarIcon />,
      labelKey: disabled
        ? 'threeDVisualization.cameraDisabledInEditor'
        : 'threeDVisualization.chaseCamera',
    },
    {
      mode: 'overview',
      icon: <SatelliteAltIcon />,
      labelKey: disabled
        ? 'threeDVisualization.cameraDisabledInEditor'
        : 'threeDVisualization.overviewCamera',
    },
  ]

  return (
    <Box
      sx={{
        position: 'absolute',
        top: sxTop,
        right: 'var(--prism-overlay-panel-gap)',
        zIndex: 'var(--prism-overlay-panel-z-index)',
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
      }}
    >
      {buttons.map(({ mode, icon, labelKey }) => (
        <Tooltip key={mode} title={t(labelKey)} placement="left">
          <span>
            <IconButton
              onClick={() => handleSetMode(mode)}
              disabled={disabled}
              size="small"
              sx={{
                ...(disabled
                  ? { bgcolor: 'rgba(30,30,30,0.75)', color: 'grey.700', '&:hover': {} }
                  : hudIconButtonSx),
                ...(!disabled && activeMode === mode ? ACTIVE_SX : {}),
              }}
            >
              {icon}
            </IconButton>
          </span>
        </Tooltip>
      ))}
    </Box>
  )
}
