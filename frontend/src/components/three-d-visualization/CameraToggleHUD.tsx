import { useState, useCallback, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import VideocamIcon from '@mui/icons-material/Videocam'
import ThreeDRotationIcon from '@mui/icons-material/ThreeDRotation'
import type { CameraControllerHandle } from './CameraController'

interface CameraToggleHUDProps {
  cameraRef: RefObject<CameraControllerHandle | null>
  disabled?: boolean
  sxTop?: number | string
}

/** HUD toggle between free-orbit and chase camera. */
export function CameraToggleHUD({ cameraRef, disabled = false, sxTop = 12 }: CameraToggleHUDProps) {
  const { t } = useTranslation()
  const [isChase, setIsChase] = useState(false)

  const handleToggle = useCallback(() => {
    if (disabled) return
    cameraRef.current?.toggle()
    setIsChase((prev) => !prev)
  }, [cameraRef, disabled])

  const label = disabled
    ? t('threeDVisualization.cameraDisabledInEditor')
    : isChase
      ? t('threeDVisualization.freeCamera')
      : t('threeDVisualization.chaseCamera')

  return (
    <Tooltip title={label} placement="left">
      <IconButton
        onClick={handleToggle}
        disabled={disabled}
        size="small"
        sx={{
          position: 'absolute',
          top: sxTop,
          right: 'var(--prism-overlay-panel-gap)',
          zIndex: 'var(--prism-overlay-panel-z-index)',
          bgcolor: 'rgba(30, 30, 30, 0.75)',
          color: disabled ? 'grey.700' : 'grey.400',
          '&:hover': {
            bgcolor: disabled ? 'rgba(30, 30, 30, 0.75)' : 'rgba(50, 50, 50, 0.85)',
            color: disabled ? 'grey.700' : 'primary.main',
          },
          transition: 'color 0.2s, background-color 0.2s',
        }}
      >
        {isChase ? <VideocamIcon /> : <ThreeDRotationIcon />}
      </IconButton>
    </Tooltip>
  )
}
