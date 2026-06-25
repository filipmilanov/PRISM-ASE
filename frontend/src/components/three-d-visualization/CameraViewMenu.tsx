import { useState, useCallback, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined'
import type { CameraControllerHandle, CameraMode } from './CameraController'
import { hudIconButtonSx } from './hudStyles'

interface CameraViewMenuProps {
  cameraRef: RefObject<CameraControllerHandle | null>
  /** Currently active camera mode (controlled, so it survives editor round-trips). */
  activeMode: CameraMode
  disabled?: boolean
}

const ITEMS: { mode: CameraMode; labelKey: string }[] = [
  { mode: 'free', labelKey: 'threeDVisualization.freeCamera' },
  { mode: 'chase', labelKey: 'threeDVisualization.chaseCamera' },
  { mode: 'overview', labelKey: 'threeDVisualization.overviewCamera' },
]

/** Single HUD button that opens a menu to pick the camera view (free/chase/bird's eye). */
export function CameraViewMenu({ cameraRef, activeMode, disabled = false }: CameraViewMenuProps) {
  const { t } = useTranslation()
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)

  const handleSelect = useCallback(
    (mode: CameraMode) => {
      cameraRef.current?.setMode(mode)
      setAnchorEl(null)
    },
    [cameraRef],
  )

  return (
    <>
      <Tooltip title={t('threeDVisualization.cameraView')} placement="left">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            onClick={(e) => setAnchorEl(e.currentTarget)}
            size="small"
            disabled={disabled}
            sx={hudIconButtonSx}
          >
            <VideocamOutlinedIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {ITEMS.map(({ mode, labelKey }) => (
          <MenuItem key={mode} selected={activeMode === mode} onClick={() => handleSelect(mode)}>
            {t(labelKey)}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
