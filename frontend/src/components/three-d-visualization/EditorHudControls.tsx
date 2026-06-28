import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CircularProgress from '@mui/material/CircularProgress'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import TuneIcon from '@mui/icons-material/Tune'
import FileUploadIcon from '@mui/icons-material/FileUpload'
import UndoIcon from '@mui/icons-material/Undo'
import RedoIcon from '@mui/icons-material/Redo'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import DeleteIcon from '@mui/icons-material/Delete'
import RouteIcon from '@mui/icons-material/Route'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import { hudIconButtonSx } from './hudStyles'
import { saveEditorSubMode } from './editorStateStorage'

export type EditorMode = 'select-edit' | 'split-move' | 'delete' | 'edit-raceline'

export interface EditorHudControlsProps {
  editorMode: EditorMode
  isSelectEdit: boolean
  isDeleteMode: boolean
  isEditRaceline: boolean
  foldOpen: boolean
  foldHover: boolean
  undoDisabled: boolean
  redoDisabled: boolean
  optimizerMenuAvailable: boolean
  optimizerDisabledReason: string
  optimizerBusy: boolean
  segmentOverridesDirty: boolean
  segmentOverridesSaving: boolean
  applyDisabled: boolean
  onUndo: () => void
  onRedo: () => void
  onApply: () => void
  setEditorMode: (mode: EditorMode) => void
  setFoldOpen: React.Dispatch<React.SetStateAction<boolean>>
  setFoldHover: React.Dispatch<React.SetStateAction<boolean>>
  setOptimizerMenuAnchor: React.Dispatch<React.SetStateAction<HTMLElement | null>>
  setResetMenuAnchor: React.Dispatch<React.SetStateAction<HTMLElement | null>>
  onReCenter: () => void
}

export const EditorHudControls = memo(function EditorHudControls({
  editorMode,
  isSelectEdit,
  isDeleteMode,
  isEditRaceline,
  foldOpen,
  foldHover,
  undoDisabled,
  redoDisabled,
  optimizerMenuAvailable,
  optimizerDisabledReason,
  optimizerBusy,
  segmentOverridesDirty,
  segmentOverridesSaving,
  applyDisabled,
  onUndo,
  onRedo,
  onApply,
  setEditorMode,
  setFoldOpen,
  setFoldHover,
  setOptimizerMenuAnchor,
  setResetMenuAnchor,
  onReCenter,
}: EditorHudControlsProps) {
  const { t } = useTranslation()
  const modeLabel = foldOpen
    ? t('threeDVisualization.foldBack')
    : t('threeDVisualization.switchEditMode')

  return (
    <>
      {/* Editing Tools & Actions */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box sx={{ position: 'relative' }}>
          {foldOpen && (
            <Box
              sx={{
                position: 'absolute',
                right: 'calc(100% + 4px)',
                top: '50%',
                transform: 'translateY(-50%)',
                display: 'flex',
                flexDirection: 'row-reverse',
                gap: 0.5,
              }}
            >
              <Tooltip title={t('threeDVisualization.deleteFoldOut')} placement="top">
                <IconButton
                  onClick={() => {
                    setEditorMode('delete')
                    setFoldOpen(false)
                    saveEditorSubMode('delete')
                  }}
                  size="small"
                  sx={hudIconButtonSx}
                >
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title={t('threeDVisualization.splitMoveFoldOut')} placement="top">
                <IconButton
                  onClick={() => {
                    setEditorMode('split-move')
                    setFoldOpen(false)
                    saveEditorSubMode('split-move')
                  }}
                  size="small"
                  sx={{
                    ...hudIconButtonSx,
                    ...(editorMode === 'split-move' && { color: 'primary.main' }),
                  }}
                >
                  <ContentCutIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title={t('threeDVisualization.selectEditFoldOut')} placement="top">
                <IconButton
                  onClick={() => {
                    setEditorMode('select-edit')
                    setFoldOpen(false)
                    saveEditorSubMode('select-edit')
                  }}
                  size="small"
                  sx={{
                    ...hudIconButtonSx,
                    ...(isSelectEdit && { color: 'primary.main' }),
                  }}
                >
                  <TuneIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title={t('threeDVisualization.editRacelineFoldOut')} placement="top">
                <IconButton
                  onClick={() => {
                    setEditorMode('edit-raceline')
                    setFoldOpen(false)
                    saveEditorSubMode('edit-raceline')
                  }}
                  size="small"
                  sx={{
                    ...hudIconButtonSx,
                    ...(isEditRaceline && { color: 'primary.main' }),
                  }}
                >
                  <RouteIcon />
                </IconButton>
              </Tooltip>
            </Box>
          )}
          <Tooltip title={modeLabel} placement={foldOpen ? 'top' : 'left'}>
            <IconButton
              onClick={() => {
                setFoldOpen((v) => !v)
                setFoldHover(false)
              }}
              onMouseEnter={() => setFoldHover(true)}
              onMouseLeave={() => setFoldHover(false)}
              size="small"
              sx={hudIconButtonSx}
            >
              {foldOpen ? (
                <ChevronRightIcon />
              ) : foldHover ? (
                <ChevronLeftIcon />
              ) : isSelectEdit ? (
                <TuneIcon />
              ) : isDeleteMode ? (
                <DeleteIcon />
              ) : isEditRaceline ? (
                <RouteIcon />
              ) : (
                <ContentCutIcon />
              )}
            </IconButton>
          </Tooltip>
        </Box>
        <Tooltip
          title={
            optimizerMenuAvailable
              ? t('threeDVisualization.racelineOptimizer')
              : optimizerDisabledReason
          }
          placement="left"
        >
          <span style={{ display: 'inline-flex' }}>
            <IconButton
              onClick={(event) => setOptimizerMenuAnchor(event.currentTarget)}
              size="small"
              disabled={!optimizerMenuAvailable}
              sx={hudIconButtonSx}
            >
              {optimizerBusy ? <CircularProgress size={20} /> : <AutoFixHighIcon />}
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      {/* History */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Tooltip title={t('threeDVisualization.undo')} placement="left">
          <span>
            <IconButton onClick={onUndo} size="small" disabled={undoDisabled} sx={hudIconButtonSx}>
              <UndoIcon />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t('threeDVisualization.redo')} placement="left">
          <span>
            <IconButton onClick={onRedo} size="small" disabled={redoDisabled} sx={hudIconButtonSx}>
              <RedoIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      {/* Data Operations */}
      <Tooltip
        title={
          segmentOverridesDirty
            ? t('threeDVisualization.applySegmentEdits')
            : t('threeDVisualization.noUnsavedChanges')
        }
        placement="left"
      >
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            onClick={() => void onApply()}
            size="small"
            disabled={applyDisabled}
            sx={hudIconButtonSx}
          >
            {segmentOverridesSaving ? <CircularProgress size={20} /> : <FileUploadIcon />}
          </IconButton>
        </span>
      </Tooltip>

      {/* Destructive Reset */}
      <Tooltip title={t('threeDVisualization.resetSegments')} placement="left">
        <span>
          <IconButton
            onClick={(event) => setResetMenuAnchor(event.currentTarget)}
            size="small"
            sx={hudIconButtonSx}
          >
            <RestartAltIcon />
          </IconButton>
        </span>
      </Tooltip>

      {/* Re-center camera */}
      <Tooltip title={t('threeDVisualization.recenterCamera')} placement="left">
        <IconButton onClick={onReCenter} size="small" sx={hudIconButtonSx}>
          <CenterFocusStrongIcon />
        </IconButton>
      </Tooltip>
    </>
  )
})
