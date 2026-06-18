import { useEffect, useReducer, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import IconButton from '@mui/material/IconButton'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Popover from '@mui/material/Popover'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormGroup from '@mui/material/FormGroup'
import Checkbox from '@mui/material/Checkbox'
import EditIcon from '@mui/icons-material/Edit'

import {
  apply,
  initialHistory,
  redo,
  resetHistory,
  undo,
} from '../components/cone-map/editorReducer'
import type { EditorCommand, HistoryState } from '../components/cone-map/editorReducer'
import type { ConeColor, ConeData, TrackPoint } from '../components/cone-map/types'
import { ConeMapScene } from '../components/cone-map/ConeMapScene'
import { DeleteConeDialog } from '../components/cone-map/DeleteConeDialog'
import { Toast } from '../components/alert/Toast'
import { useTranslation } from 'react-i18next'

import { useZenohCones } from '../hooks/useZenohCones.ts'
import { useZenohSession } from '../context/useZenohSession.ts'

type HistoryAction =
  | EditorCommand
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; cones: ConeData[] }

export default function ConeMap() {
  const { t } = useTranslation()
  const { status, session } = useZenohSession()
  const [importedMode, setImportedMode] = useState(false)
  const { cones: liveCones, track } = useZenohCones(importedMode ? null : (session ?? null))

  const initialConesRef = useRef<ConeData[] | null>(null)
  const initialTrackRef = useRef<TrackPoint[] | null>(null)
  const liveConesInitializedRef = useRef(false)

  const [trackOverride, setTrackOverride] = useState<TrackPoint[] | null>(null)
  const renderedTrack = trackOverride ?? track

  const [resetToken, setResetToken] = useState(0)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const [history, dispatch] = useReducer(
    (h: HistoryState, action: HistoryAction): HistoryState => {
      if (action.type === 'undo') return undo(h)
      if (action.type === 'redo') return redo(h)
      if (action.type === 'reset') return resetHistory(action.cones)
      return apply(h, action)
    },
    undefined,
    initialHistory,
  )

  // Use liveCones as the base, rendered for each liveCones update
  useEffect(() => {
    if (!liveConesInitializedRef.current && liveCones.length > 0) {
      if (!initialConesRef.current) initialConesRef.current = liveCones
      dispatch({ type: 'setFromLive', cones: liveCones })
      liveConesInitializedRef.current = true
    }
  }, [liveCones])

  useEffect(() => {
    if (!initialTrackRef.current && track.length > 0) {
      initialTrackRef.current = track
    }
  }, [track])

  const present = history.present
  const hasConeData = present.cones.length > 0
  const hasStreamedCones = !importedMode && liveCones.length > 0
  const hasStreamedTrack = !importedMode && track.length > 0
  const statusLabel = importedMode ? t('coneMap.notConnected') : status.toUpperCase()
  const isImportedEmpty = importedMode && present.cones.length === 0 && renderedTrack.length === 0
  const hasInputData =
    present.cones.length > 0 || renderedTrack.length > 0 || hasStreamedCones || hasStreamedTrack

  const [moveSelectedEnabled, setMoveSelectedEnabled] = useReducer((v) => !v, false)
  const [editAnchorEl, setEditAnchorEl] = useState<HTMLElement | null>(null)
  const [showCones, setShowCones] = useState(true)
  const [showTrack, setShowTrack] = useState(true)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [skipDeleteDialog, setSkipDeleteDialog] = useState(
    () => sessionStorage.getItem('skipDeleteDialog') === 'true',
  )
  const [resetAnchorEl, setResetAnchorEl] = useState<HTMLElement | null>(null)
  const [resetOptions, setResetOptions] = useState({ cones: false, track: false, camera: false })
  const [importError, setImportError] = useState<string | null>(null)
  const [importSuccess, setImportSuccess] = useState<string | null>(null)
  const [exportSuccess, setExportSuccess] = useState<string | null>(null)
  const editOpen = Boolean(editAnchorEl)
  const resetOpen = Boolean(resetAnchorEl)

  useEffect(() => {
    setResetOptions((prev) => ({
      cones: hasStreamedCones ? prev.cones : false,
      track: hasStreamedTrack ? prev.track : false,
      camera: prev.camera,
    }))
  }, [hasStreamedCones, hasStreamedTrack])

  const handleResetApply = () => {
    const {
      cones: resetConesEnabled,
      track: resetTrackEnabled,
      camera: resetCameraEnabled,
    } = resetOptions
    if (!resetConesEnabled && !resetTrackEnabled && !resetCameraEnabled) return

    if (resetConesEnabled && hasStreamedCones) {
      const resetCones = initialConesRef.current ?? liveCones
      dispatch({ type: 'reset', cones: resetCones })
      liveConesInitializedRef.current = false
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)
    }

    if (resetTrackEnabled && hasStreamedTrack) {
      const resetTrack = initialTrackRef.current ?? track
      setTrackOverride(resetTrack.length > 0 ? resetTrack : null)
    }

    if (resetCameraEnabled) {
      setResetToken((value) => value + 1)
    }

    setResetAnchorEl(null)
  }

  const handleResetOpen = (event: MouseEvent<HTMLElement>) => {
    setResetAnchorEl(event.currentTarget)
  }

  const handleResetClose = () => {
    setResetAnchorEl(null)
  }

  const handleDeleteRequest = () => {
    if (skipDeleteDialog && present.selectedId) {
      dispatch({ type: 'removeCone', id: present.selectedId })
      return
    }
    setDeleteOpen(true)
  }

  const handleSkipDeleteChange = (checked: boolean) => {
    setSkipDeleteDialog(checked)
    sessionStorage.setItem('skipDeleteDialog', String(checked))
  }

  const handleRefreshConnection = () => {
    setImportedMode(false)
    setTrackOverride(null)
    liveConesInitializedRef.current = false
    initialConesRef.current = null
    initialTrackRef.current = null
    dispatch({ type: 'reset', cones: [] })
  }

  const handleExport = () => {
    const payload = {
      cones: present.cones,
      track: renderedTrack,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'track-map.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setExportSuccess(t('coneMap.toast.exportSuccess'))
  }

  const handleImportClick = () => {
    importInputRef.current?.click()
  }

  const parseImportedCones = (value: unknown): ConeData[] | null => {
    if (!Array.isArray(value)) return null
    const cones: ConeData[] = []
    for (const item of value) {
      if (!item || typeof item !== 'object') return null
      const record = item as Record<string, unknown>
      if (typeof record.id !== 'string') return null
      if (typeof record.x !== 'number' || typeof record.y !== 'number') return null
      if (typeof record.color !== 'number') return null
      if (typeof record.source !== 'string') return null
      cones.push({
        id: record.id,
        x: record.x,
        y: record.y,
        color: record.color as ConeColor,
        source: record.source,
      } as ConeData)
    }
    return cones
  }

  const parseImportedTrack = (value: unknown): TrackPoint[] | null => {
    if (!Array.isArray(value)) return null
    const points: TrackPoint[] = []
    for (const item of value) {
      if (!item || typeof item !== 'object') return null
      const record = item as Record<string, unknown>
      if (typeof record.x !== 'number' || typeof record.y !== 'number') return null
      points.push({ x: record.x, y: record.y })
    }
    return points
  }

  const handleImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as { cones?: unknown; track?: unknown }
      const conesProvided = Object.prototype.hasOwnProperty.call(parsed, 'cones')
      const trackPoints = parseImportedTrack(parsed.track)
      if (!trackPoints) {
        setImportError(t('coneMap.toast.missingTrack'))
        return
      }

      dispatch({ type: 'reset', cones: [] })
      setTrackOverride(null)
      dispatch({ type: 'select', id: null })
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)

      if (conesProvided) {
        const cones = parseImportedCones(parsed.cones)
        if (!cones) {
          setImportError(t('coneMap.toast.invalidFile'))
          return
        }
        dispatch({ type: 'reset', cones })
        setImportSuccess(
          t('coneMap.toast.importedConesAndTrack', {
            cones: cones.length,
            points: trackPoints.length,
          }),
        )
      } else {
        setImportSuccess(t('coneMap.toast.importedTrack', { points: trackPoints.length }))
      }
      setTrackOverride(trackPoints)
      setResetToken((value) => value + 1)
      setImportedMode(true)
    } catch (error) {
      console.error('Failed to import track map JSON', error)
      setImportError(t('coneMap.toast.importFailed'))
    } finally {
      event.target.value = ''
    }
  }

  return (
    <Box
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, height: 'calc(100vh - 88px)', p: 2 }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>
            {t('coneMap.title')}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {t('coneMap.touchHint')}
          </Typography>

          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
            {t('coneMap.connection', { status: statusLabel })}
          </Typography>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {t('coneMap.type')}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={importedMode ? 'imported' : 'zenoh'}
              onChange={(_e, value) => {
                if (value === 'zenoh') handleRefreshConnection()
                else if (value === 'imported') handleImportClick()
              }}
            >
              <ToggleButton value="zenoh" sx={{ py: 0.25, textTransform: 'none' }}>
                {t('coneMap.source.zenoh')}
              </ToggleButton>
              <ToggleButton value="imported" sx={{ py: 0.25, textTransform: 'none' }}>
                {t('coneMap.source.imported')}
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" size="small" onClick={handleImportClick}>
            {t('coneMap.import')}
          </Button>
          <Button variant="contained" size="small" onClick={handleExport}>
            {t('coneMap.export')}
          </Button>
          <Button variant="contained" size="small" onClick={handleResetOpen}>
            {t('coneMap.reset')}
          </Button>
        </Stack>
      </Box>

      <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          sx={{ position: 'absolute', inset: 0, minHeight: 0 }}
        >
          <Paper sx={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
            {/* Top-right edit button */}
            {hasInputData && (
              <Box sx={{ position: 'absolute', top: 10, right: 10, zIndex: 9 }}>
                <IconButton
                  size="small"
                  onClick={(e) => setEditAnchorEl(e.currentTarget)}
                  sx={{
                    bgcolor: 'rgba(18, 18, 18, 0.75)',
                    border: '1px solid',
                    borderColor: 'divider',
                    backdropFilter: 'blur(6px)',
                    '&:hover': { bgcolor: 'rgba(18, 18, 18, 0.9)' },
                  }}
                  aria-label={t('coneMap.edit')}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              </Box>
            )}

            {isImportedEmpty && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}
              >
                <Typography variant="h6" sx={{ color: 'text.secondary' }}>
                  {t('coneMap.noData')}
                </Typography>
              </Box>
            )}

            <Box sx={{ width: '100%', height: '100%' }}>
              <ConeMapScene
                key={resetToken}
                cones={present.cones}
                track={renderedTrack}
                showCones={showCones}
                showTrack={showTrack}
                selectedId={present.selectedId}
                onSelect={(id) => dispatch({ type: 'select', id })}
                onMove={(id, x, y): boolean => {
                  if (!moveSelectedEnabled) return false
                  if (present.selectedId !== id) return false
                  dispatch({ type: 'moveCone', id, x, y })
                  return true
                }}
                onUpdateTrack={(next) => setTrackOverride(next)}
              />
            </Box>
          </Paper>
        </Stack>

        <Popover
          open={editOpen}
          anchorEl={editAnchorEl}
          onClose={() => setEditAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: {
                width: { xs: 'calc(100vw - 24px)', sm: 360 },
                maxWidth: 420,
                p: 2,
                bgcolor: 'rgba(18, 18, 18, 0.95)',
                backdropFilter: 'blur(10px)',
                border: '1px solid',
                borderColor: 'divider',
              },
            },
          }}
        >
          <Stack spacing={2}>
            <Typography variant="h6">{t('coneMap.edit')}</Typography>

            <Stack spacing={1}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {t('coneMap.visibility')}
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={showCones}
                    onChange={(_e, value) => setShowCones(value)}
                    size="small"
                  />
                }
                label={t('coneMap.cones')}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={showTrack}
                    onChange={(_e, value) => setShowTrack(value)}
                    size="small"
                  />
                }
                label={t('coneMap.track')}
              />
            </Stack>

            {hasConeData && (
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  onClick={() => dispatch({ type: 'undo' })}
                  disabled={
                    history.past.length === 0 ||
                    !showCones ||
                    (history.past.length > 0 &&
                      history.past[history.past.length - 1].cones.length === 0)
                  }
                  fullWidth
                >
                  {t('coneMap.undo')}
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => dispatch({ type: 'redo' })}
                  disabled={history.future.length === 0 || !showCones}
                  fullWidth
                >
                  {t('coneMap.redo')}
                </Button>
              </Stack>
            )}

            {hasConeData && (
              <Stack direction="row" spacing={1}>
                <Button
                  color="error"
                  variant="outlined"
                  onClick={handleDeleteRequest}
                  disabled={!present.selectedId || !showCones}
                  fullWidth
                >
                  {t('coneMap.delete')}
                </Button>
              </Stack>
            )}

            {hasConeData && (
              <DeleteConeDialog
                open={deleteOpen}
                skipFutureConfirm={skipDeleteDialog}
                onSkipChange={handleSkipDeleteChange}
                onClose={() => setDeleteOpen(false)}
                onConfirm={() => {
                  if (present.selectedId) {
                    dispatch({ type: 'removeCone', id: present.selectedId })
                  }
                  setDeleteOpen(false)
                }}
              />
            )}

            {hasConeData && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Button
                  variant={moveSelectedEnabled ? 'contained' : 'outlined'}
                  onClick={() => setMoveSelectedEnabled()}
                  disabled={!present.selectedId || !showCones}
                >
                  {t('coneMap.move')}
                </Button>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {present.selectedId
                    ? moveSelectedEnabled
                      ? t('coneMap.moveHint.tapPosition')
                      : t('coneMap.moveHint.enablePlace')
                    : t('coneMap.moveHint.selectFirst')}
                </Typography>
              </Stack>
            )}
          </Stack>
        </Popover>

        <Popover
          open={resetOpen}
          anchorEl={resetAnchorEl}
          onClose={handleResetClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: {
                width: { xs: 'calc(100vw - 24px)', sm: 320 },
                maxWidth: 360,
                p: 2,
                bgcolor: 'rgba(18, 18, 18, 0.95)',
                backdropFilter: 'blur(10px)',
                border: '1px solid',
                borderColor: 'divider',
              },
            },
          }}
        >
          <Stack spacing={2}>
            <Typography variant="subtitle1">{t('coneMap.reset')}</Typography>
            <FormGroup>
              {hasStreamedCones && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={resetOptions.cones}
                      onChange={(e) =>
                        setResetOptions((prev) => ({ ...prev, cones: e.target.checked }))
                      }
                    />
                  }
                  label={t('coneMap.resetOptions.cones')}
                />
              )}
              {hasStreamedTrack && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={resetOptions.track}
                      onChange={(e) =>
                        setResetOptions((prev) => ({ ...prev, track: e.target.checked }))
                      }
                    />
                  }
                  label={t('coneMap.resetOptions.trackingLine')}
                />
              )}
              <FormControlLabel
                control={
                  <Checkbox
                    checked={resetOptions.camera}
                    onChange={(e) =>
                      setResetOptions((prev) => ({ ...prev, camera: e.target.checked }))
                    }
                  />
                }
                label={t('coneMap.resetOptions.camera')}
              />
            </FormGroup>
            <Button
              variant="contained"
              onClick={handleResetApply}
              disabled={!resetOptions.cones && !resetOptions.track && !resetOptions.camera}
            >
              {t('coneMap.reset')}
            </Button>
          </Stack>
        </Popover>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={handleImportChange}
        />

        <Toast
          open={Boolean(importError)}
          severity="error"
          message={importError ?? ''}
          autoHideDuration={6000}
          onClose={() => setImportError(null)}
        />

        <Toast
          open={Boolean(importSuccess)}
          severity="success"
          message={importSuccess ?? ''}
          autoHideDuration={4000}
          onClose={() => setImportSuccess(null)}
        />

        <Toast
          open={Boolean(exportSuccess)}
          severity="success"
          message={exportSuccess ?? ''}
          autoHideDuration={4000}
          onClose={() => setExportSuccess(null)}
        />
      </Box>
    </Box>
  )
}
