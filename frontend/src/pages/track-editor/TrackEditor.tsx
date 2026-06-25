import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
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
} from '../../components/cone-map/editorReducer'
import type { EditorCommand, HistoryState } from '../../components/cone-map/editorReducer'
import type { ConeData, TrackPoint } from '../../components/cone-map/types'
import { TrackEditorScene } from '../../components/cone-map/track-editor/TrackEditorScene'
import { DeleteConeDialog } from '../../components/cone-map/DeleteConeDialog'
import { Toast } from '../../components/alert/Toast'
import { useTranslation } from 'react-i18next'

import { useZenohCones } from '../../hooks/useZenohCones.ts'
import { useZenohSession } from '../../context/useZenohSession.ts'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import { loadTrack } from '../../lib/simControl'
import {
  buildFsdsTrackFile,
  loadImportedData,
  loadSourceMode,
  parseFsdsTrackFile,
  parseImportedCones,
  parseImportedTrack,
  saveImportedData,
  saveSourceMode,
} from '../../components/cone-map/trackStorage'
import type { FsdsTrackMeta, ImportedTrackData } from '../../components/cone-map/trackStorage'
import {
  findConeColorViolation,
  trackCrossesConeBoundary,
  trackSelfIntersects,
  trackTooCloseToCones,
  wouldOverlapCone,
} from '../../components/cone-map/trackValidation'
import { CAR_HALF_WIDTH_M } from '../../constants'
import styles from './TrackEditor.module.css'

type HistoryAction =
  | EditorCommand
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; cones: ConeData[] }

export default function TrackEditor() {
  const { t } = useTranslation()
  const { status, session, controlStatus, controlSession, contract } = useZenohSession()
  const loadTrackKeyExpr = useMemo(() => contractKeyExprs(contract)?.loadTrack ?? null, [contract])
  const [importedMode, setImportedMode] = useState(() => loadSourceMode() === 'imported')
  const [importedData, setImportedData] = useState<ImportedTrackData | null>(() =>
    loadImportedData(),
  )
  const [fetchToken, setFetchToken] = useState(0)
  const { cones: liveCones, track } = useZenohCones(
    importedMode ? null : (session ?? null),
    fetchToken,
  )

  const initialConesRef = useRef<ConeData[] | null>(null)
  const initialTrackRef = useRef<TrackPoint[] | null>(null)
  const liveConesInitializedRef = useRef(false)

  const [trackOverride, setTrackOverride] = useState<TrackPoint[] | null>(null)
  const renderedTrack = trackOverride ?? track

  const [trackMeta, setTrackMeta] = useState<FsdsTrackMeta | null>(() => importedData?.meta ?? null)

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

  useEffect(() => {
    saveSourceMode(importedMode ? 'imported' : 'zenoh')
  }, [importedMode])

  const restoredRef = useRef(false)
  useEffect(() => {
    if (restoredRef.current) return
    if (!importedMode || !importedData) return
    restoredRef.current = true
    dispatch({ type: 'reset', cones: importedData.cones })
    setTrackOverride(importedData.track)
    setTrackMeta(importedData.meta ?? null)
  }, [importedMode, importedData])

  const present = history.present
  const hasConeData = present.cones.length > 0
  const hasStreamedCones = !importedMode && liveCones.length > 0
  const hasStreamedTrack = !importedMode && track.length > 0
  const hasImportedCones = importedMode && (importedData?.cones.length ?? 0) > 0
  const hasImportedTrack = importedMode && (importedData?.track.length ?? 0) > 0
  const canResetCones = hasStreamedCones || hasImportedCones
  const canResetTrack = hasStreamedTrack || hasImportedTrack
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
  const [exportError, setExportError] = useState<string | null>(null)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [sendSuccess, setSendSuccess] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const editOpen = Boolean(editAnchorEl)
  const resetOpen = Boolean(resetAnchorEl)

  useEffect(() => {
    setResetOptions((prev) => ({
      cones: canResetCones ? prev.cones : false,
      track: canResetTrack ? prev.track : false,
      camera: prev.camera,
    }))
  }, [canResetCones, canResetTrack])

  const handleResetApply = () => {
    const {
      cones: resetConesEnabled,
      track: resetTrackEnabled,
      camera: resetCameraEnabled,
    } = resetOptions
    if (!resetConesEnabled && !resetTrackEnabled && !resetCameraEnabled) return

    if (resetConesEnabled && canResetCones) {
      if (importedMode) {
        dispatch({ type: 'reset', cones: importedData?.cones ?? [] })
      } else {
        const resetCones = initialConesRef.current ?? liveCones
        dispatch({ type: 'reset', cones: resetCones })
        liveConesInitializedRef.current = false
        initialConesRef.current = null
      }
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)
    }

    if (resetTrackEnabled && canResetTrack) {
      if (importedMode) {
        setTrackOverride(importedData?.track ?? [])
      } else {
        setTrackOverride(null)
        initialTrackRef.current = null
      }
    }
    if ((resetConesEnabled || resetTrackEnabled) && !importedMode) {
      setFetchToken((value) => value + 1)
    }

    if (resetCameraEnabled) {
      setResetToken((value) => value + 1)
    }

    setResetAnchorEl(null)
  }

  const handleResetOpen = (event: MouseEvent<HTMLElement>) => {
    setResetOptions({ cones: false, track: false, camera: false })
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
    setTrackMeta(null)
    dispatch({ type: 'reset', cones: [] })
    setFetchToken((value) => value + 1)
  }

  const handleExport = () => {
    if (trackSelfIntersects(renderedTrack)) {
      setExportError(t('coneMap.toast.trackHasLoop'))
      return
    }
    if (trackCrossesConeBoundary(renderedTrack, present.cones)) {
      setExportError(t('coneMap.toast.trackOutsideCones'))
      return
    }
    if (trackTooCloseToCones(renderedTrack, present.cones, CAR_HALF_WIDTH_M)) {
      setExportError(t('coneMap.toast.trackTooCloseToCones'))
      return
    }
    const colorViolation = findConeColorViolation(renderedTrack, present.cones)
    if (colorViolation) {
      setExportError(t(`coneMap.toast.${colorViolation}`))
      return
    }
    const payload = buildFsdsTrackFile(present.cones, renderedTrack, trackMeta)
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${payload.name}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setExportSuccess(t('coneMap.toast.exportSuccess'))
  }

  const sendConnected = status === 'connected' && controlStatus === 'connected'
  const canSendToFsds =
    sendConnected &&
    Boolean(controlSession) &&
    Boolean(loadTrackKeyExpr) &&
    renderedTrack.length > 0

  const handleSendToFsds = () => {
    if (!controlSession || !loadTrackKeyExpr) {
      setSendError(t('coneMap.toast.sendNotConnected'))
      return
    }
    if (trackSelfIntersects(renderedTrack)) {
      setSendError(t('coneMap.toast.trackHasLoop'))
      return
    }
    if (trackCrossesConeBoundary(renderedTrack, present.cones)) {
      setSendError(t('coneMap.toast.trackOutsideCones'))
      return
    }
    if (trackTooCloseToCones(renderedTrack, present.cones, CAR_HALF_WIDTH_M)) {
      setSendError(t('coneMap.toast.trackTooCloseToCones'))
      return
    }
    const colorViolation = findConeColorViolation(renderedTrack, present.cones)
    if (colorViolation) {
      setSendError(t(`coneMap.toast.${colorViolation}`))
      return
    }

    const payload = buildFsdsTrackFile(present.cones, renderedTrack, trackMeta)
    const trackJson = JSON.stringify(payload)
    setSending(true)
    void (async () => {
      try {
        const r = await loadTrack(controlSession, loadTrackKeyExpr, trackJson)
        if (r.success) {
          setSendSuccess(r.message || t('coneMap.toast.sendSuccess'))
        } else {
          setSendError(r.message || t('coneMap.toast.sendFailed'))
        }
      } catch (err) {
        console.error('Failed to send track to FSDS', err)
        setSendError(err instanceof Error ? err.message : t('coneMap.toast.sendFailed'))
      } finally {
        setSending(false)
      }
    })()
  }

  const handleImportClick = () => {
    importInputRef.current?.click()
  }

  const handleSelectImported = () => {
    if (!importedData) {
      handleImportClick()
      return
    }
    restoredRef.current = true
    setImportedMode(true)
    dispatch({ type: 'reset', cones: importedData.cones })
    dispatch({ type: 'select', id: null })
    setTrackOverride(importedData.track)
    setTrackMeta(importedData.meta ?? null)
    if (moveSelectedEnabled) setMoveSelectedEnabled()
    setEditAnchorEl(null)
    setDeleteOpen(false)
    setResetToken((value) => value + 1)
  }

  const handleImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const raw = JSON.parse(text)

      let importedCones: ConeData[]
      let trackPoints: TrackPoint[]
      let successMessage: string
      let importedMeta: FsdsTrackMeta | undefined

      const fsds = parseFsdsTrackFile(raw)
      if (fsds) {
        importedCones = fsds.cones
        trackPoints = fsds.track
        importedMeta = fsds.meta
        successMessage = t('coneMap.toast.importedConesAndTrack', {
          cones: importedCones.length,
          points: trackPoints.length,
        })
      } else {
        const parsed = raw as { cones?: unknown; track?: unknown }
        const points = parseImportedTrack(parsed.track)
        if (!points) {
          setImportError(t('coneMap.toast.missingTrack'))
          return
        }
        trackPoints = points

        if (Object.prototype.hasOwnProperty.call(parsed, 'cones')) {
          const cones = parseImportedCones(parsed.cones)
          if (!cones) {
            setImportError(t('coneMap.toast.invalidFile'))
            return
          }
          importedCones = cones
          successMessage = t('coneMap.toast.importedConesAndTrack', {
            cones: cones.length,
            points: trackPoints.length,
          })
        } else {
          importedCones = []
          successMessage = t('coneMap.toast.importedTrack', { points: trackPoints.length })
        }
      }

      dispatch({ type: 'reset', cones: importedCones })
      dispatch({ type: 'select', id: null })
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)
      setImportSuccess(successMessage)
      setTrackOverride(trackPoints)
      setTrackMeta(importedMeta ?? null)
      setResetToken((value) => value + 1)
      setImportedMode(true)

      const persisted: ImportedTrackData = {
        cones: importedCones,
        track: trackPoints,
        meta: importedMeta,
      }
      saveImportedData(persisted)
      setImportedData(persisted)
      restoredRef.current = true
    } catch (error) {
      console.error('Failed to import track map JSON', error)
      setImportError(t('coneMap.toast.importFailed'))
    } finally {
      event.target.value = ''
    }
  }

  return (
    <Box className={styles.page}>
      <Box className={styles.headerBar}>
        <Box className={styles.infoPanel}>
          <Typography variant="h4" className={styles.title}>
            {t('coneMap.title')}
          </Typography>
          <Typography variant="body2" className={styles.muted}>
            {t('coneMap.touchHint')}
          </Typography>

          <Typography variant="caption" className={`${styles.muted} ${styles.block}`}>
            {t('coneMap.connection', { status: statusLabel })}
          </Typography>

          <Stack direction="row" spacing={1} className={styles.sourceRow}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={importedMode ? 'imported' : 'zenoh'}
              onChange={(_e, value) => {
                if (value === 'zenoh') handleRefreshConnection()
                else if (value === 'imported') handleSelectImported()
              }}
            >
              <ToggleButton value="zenoh" className={styles.toggleButton}>
                {t('coneMap.source.zenoh')}
              </ToggleButton>
              <ToggleButton value="imported" className={styles.toggleButton}>
                {t('coneMap.source.imported')}
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} className={styles.actionPanel}>
          <Button variant="contained" size="small" onClick={handleImportClick}>
            {t('coneMap.import')}
          </Button>
          <Button variant="contained" size="small" onClick={handleExport}>
            {t('coneMap.export')}
          </Button>
          <Button
            variant="contained"
            size="small"
            onClick={handleSendToFsds}
            disabled={!canSendToFsds || sending}
          >
            {t('coneMap.sendToFsds')}
          </Button>
          <Button variant="contained" size="small" onClick={handleResetOpen}>
            {t('coneMap.reset')}
          </Button>
          {hasInputData && (
            <IconButton
              size="small"
              onClick={(e) => setEditAnchorEl(e.currentTarget)}
              className={styles.editButton}
              aria-label={t('coneMap.edit')}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
      </Box>

      <Box className={styles.canvasArea}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} className={styles.splitStack}>
          <Paper className={styles.scenePaper}>
            {isImportedEmpty && (
              <Box className={styles.emptyOverlay}>
                <Typography variant="h6" className={styles.muted}>
                  {t('coneMap.noData')}
                </Typography>
              </Box>
            )}

            <Box className={styles.sceneWrap}>
              <TrackEditorScene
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
                  if (wouldOverlapCone(present.cones, id, x, y)) {
                    setMoveError(t('coneMap.toast.coneOverlap'))
                    return true
                  }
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
              className: `${styles.popoverPaper} ${styles.editPopoverPaper}`,
            },
          }}
        >
          <Stack spacing={2}>
            <Typography variant="h6">{t('coneMap.edit')}</Typography>

            <Stack spacing={1}>
              <Typography variant="caption" className={styles.muted}>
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
              <Stack direction="row" spacing={1} className={styles.moveRow}>
                <Button
                  variant={moveSelectedEnabled ? 'contained' : 'outlined'}
                  onClick={() => setMoveSelectedEnabled()}
                  disabled={!present.selectedId || !showCones}
                >
                  {t('coneMap.move')}
                </Button>
                <Typography variant="caption" className={styles.muted}>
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
              className: `${styles.popoverPaper} ${styles.resetPopoverPaper}`,
            },
          }}
        >
          <Stack spacing={2}>
            <Typography variant="subtitle1">{t('coneMap.reset')}</Typography>
            <FormGroup>
              {canResetCones && (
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
              {canResetTrack && (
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
          className={styles.hiddenInput}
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

        <Toast
          open={Boolean(exportError)}
          severity="error"
          message={exportError ?? ''}
          autoHideDuration={6000}
          onClose={() => setExportError(null)}
        />

        <Toast
          open={Boolean(moveError)}
          severity="error"
          message={moveError ?? ''}
          autoHideDuration={4000}
          onClose={() => setMoveError(null)}
        />

        <Toast
          open={Boolean(sendSuccess)}
          severity="success"
          message={sendSuccess ?? ''}
          autoHideDuration={4000}
          onClose={() => setSendSuccess(null)}
        />

        <Toast
          open={Boolean(sendError)}
          severity="error"
          message={sendError ?? ''}
          autoHideDuration={6000}
          onClose={() => setSendError(null)}
        />
      </Box>
    </Box>
  )
}
