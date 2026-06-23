import { useCallback, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ExploreIcon from '@mui/icons-material/Explore'
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar'
import SatelliteAltIcon from '@mui/icons-material/SatelliteAlt'
import type { CameraControllerHandle, CameraMode } from './CameraController'
import { hudControlColumnSx, hudIconButtonSx } from './hudStyles'

interface CameraToggleHUDProps {
  cameraRef: RefObject<CameraControllerHandle | null>
  /** Currently active camera mode (controlled, so it survives editor round-trips). */
  activeMode: CameraMode
  /** Extra controls rendered at the bottom of the same column (e.g. re-center). */
  children?: ReactNode
}

const ACTIVE_SX = {
  color: 'primary.main',
  bgcolor: 'rgba(25,118,210,0.18)',
  '&:hover': { bgcolor: 'rgba(25,118,210,0.28)', color: 'primary.light' },
} as const

/** HUD with three camera-mode buttons: free orbit, chase, and top-down bird's eye. */
export function CameraToggleHUD({ cameraRef, activeMode, children }: CameraToggleHUDProps) {
  const { t } = useTranslation()

  const handleSetMode = useCallback(
    (next: CameraMode) => {
      cameraRef.current?.setMode(next)
    },
    [cameraRef],
  )

  const buttons: { mode: CameraMode; icon: ReactNode; labelKey: string }[] = [
    { mode: 'free', icon: <ExploreIcon />, labelKey: 'threeDVisualization.freeCamera' },
    { mode: 'chase', icon: <DirectionsCarIcon />, labelKey: 'threeDVisualization.chaseCamera' },
    {
      mode: 'overview',
      icon: <SatelliteAltIcon />,
      labelKey: 'threeDVisualization.overviewCamera',
    },
  ]

  return (
    <Box sx={hudControlColumnSx}>
      {buttons.map(({ mode, icon, labelKey }) => (
        <Tooltip key={mode} title={t(labelKey)} placement="left">
          <IconButton
            onClick={() => handleSetMode(mode)}
            size="small"
            sx={{ ...hudIconButtonSx, ...(activeMode === mode ? ACTIVE_SX : {}) }}
          >
            {icon}
          </IconButton>
        </Tooltip>
      ))}
      {children}
    </Box>
  )
}
