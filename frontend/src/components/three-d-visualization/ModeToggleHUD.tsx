import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import EditIcon from '@mui/icons-material/Edit'
import VisibilityIcon from '@mui/icons-material/Visibility'
import { hudIconButtonSx } from './hudStyles'

interface ModeToggleHUDProps {
  mode: 'viewer' | 'editor'
  onToggle: () => void
  disabled?: boolean
}

/** HUD toggle between viewer and editor mode. */
export function ModeToggleHUD({ mode, onToggle, disabled = false }: ModeToggleHUDProps) {
  const { t } = useTranslation()

  const isViewer = mode === 'viewer'
  const label = isViewer
    ? t('threeDVisualization.switchToEditor')
    : t('threeDVisualization.switchToViewer')

  return (
    <Tooltip title={label} placement="left">
      <IconButton
        onClick={onToggle}
        disabled={disabled}
        size="small"
        sx={{
          position: 'absolute',
          top: 'var(--prism-overlay-panel-top)',
          right: 'var(--prism-overlay-panel-gap)',
          zIndex: 'var(--prism-overlay-panel-z-index)',
          ...hudIconButtonSx,
        }}
      >
        {isViewer ? <EditIcon /> : <VisibilityIcon />}
      </IconButton>
    </Tooltip>
  )
}
