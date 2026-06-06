import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import EditIcon from '@mui/icons-material/Edit'
import VisibilityIcon from '@mui/icons-material/Visibility'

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
          top: 12,
          right: 12,
          zIndex: 10,
          bgcolor: 'rgba(30, 30, 30, 0.75)',
          color: 'grey.400',
          '&.Mui-disabled': {
            bgcolor: 'rgba(30, 30, 30, 0.45)',
            color: 'grey.600',
          },
          '&:hover': {
            bgcolor: 'rgba(50, 50, 50, 0.85)',
            color: 'primary.main',
          },
          transition: 'color 0.2s, background-color 0.2s',
        }}
      >
        {isViewer ? <EditIcon /> : <VisibilityIcon />}
      </IconButton>
    </Tooltip>
  )
}
