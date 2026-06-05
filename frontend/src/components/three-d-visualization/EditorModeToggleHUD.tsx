import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import TuneIcon from '@mui/icons-material/Tune'

interface EditorModeToggleHUDProps {
  mode: 'split-merge' | 'select-edit'
  onToggle: () => void
}

export function EditorModeToggleHUD({ mode, onToggle }: EditorModeToggleHUDProps) {
  const { t } = useTranslation()

  const isSplitMerge = mode === 'split-merge'
  const label = isSplitMerge
    ? t('threeDVisualization.editorModeSplitMerge')
    : t('threeDVisualization.editorModeSelectEdit')

  return (
    <Tooltip title={label} placement="left">
      <IconButton
        onClick={onToggle}
        size="small"
        sx={{
          position: 'absolute',
          top: 100,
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
        {isSplitMerge ? <ContentCutIcon /> : <TuneIcon />}
      </IconButton>
    </Tooltip>
  )
}
