import { useTranslation } from 'react-i18next'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import TuneIcon from '@mui/icons-material/Tune'
import { hudIconButtonSx } from './hudStyles'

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
          right: 'var(--prism-overlay-panel-gap)',
          zIndex: 'var(--prism-overlay-panel-z-index)',
          ...hudIconButtonSx,
        }}
      >
        {isSplitMerge ? <ContentCutIcon /> : <TuneIcon />}
      </IconButton>
    </Tooltip>
  )
}
