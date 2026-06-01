import { useState, useCallback, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import VideocamIcon from '@mui/icons-material/Videocam'
import ThreeDRotationIcon from '@mui/icons-material/ThreeDRotation'
import type { CameraControllerHandle } from './CameraController'

interface CameraToggleHUDProps {
  cameraRef: RefObject<CameraControllerHandle | null>
}

/**
 * Upper-right HUD button toggling between the free (orbit) camera and the
 * chase camera that follows the racecar.
 */
export function CameraToggleHUD({ cameraRef }: CameraToggleHUDProps) {
  const { t } = useTranslation()
  const [isChase, setIsChase] = useState(false)

  const handleToggle = useCallback(() => {
    cameraRef.current?.toggle()
    setIsChase((prev) => !prev)
  }, [cameraRef])

  const label = isChase ? t('threeDVisualization.freeCamera') : t('threeDVisualization.chaseCamera')

  return (
    <Tooltip title={label} placement="left">
      <IconButton
        onClick={handleToggle}
        size="small"
        sx={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 10,
          bgcolor: 'rgba(30, 30, 30, 0.75)',
          color: 'grey.400',
          '&:hover': {
            bgcolor: 'rgba(50, 50, 50, 0.85)',
            color: 'primary.main',
          },
          transition: 'color 0.2s, background-color 0.2s',
        }}
      >
        {isChase ? <VideocamIcon /> : <ThreeDRotationIcon />}
      </IconButton>
    </Tooltip>
  )
}
