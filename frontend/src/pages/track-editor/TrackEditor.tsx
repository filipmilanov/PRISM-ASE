import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import FormControlLabel from '@mui/material/FormControlLabel'
import Checkbox from '@mui/material/Checkbox'
import Button from '@mui/material/Button'
import UploadIcon from '@mui/icons-material/Upload'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import UndoIcon from '@mui/icons-material/Undo'
import RedoIcon from '@mui/icons-material/Redo'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import ExpandIcon from '@mui/icons-material/Expand'

import {
  apply,
  initialHistory,
  redo,
  resetHistory,
  undo,
} from '../../components/cone-map/editorReducer'
import type { EditorCommand, HistoryState } from '../../components/cone-map/editorReducer'
import type { ConeColor, ConeData, TrackPoint } from '../../components/cone-map/types'
import {
  CONE_COLOR_BLUE,
  CONE_COLOR_ORANGE_BIG,
  CONE_COLOR_ORANGE_SMALL,
  CONE_COLOR_YELLOW,
  CONE_LABEL,
} from '../../components/cone-map/ConeModels'
import {
  TrackEditorScene,
  type TrackEditorSceneHandle,
} from '../../components/cone-map/track-editor/TrackEditorScene'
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
  getBigOrangeConeSidesViolation,
  getOrangeConesDistanceViolation,
  getTrackValidationFailure,
} from '../../components/cone-map/trackValidation'
import { hudIconButtonSx } from '../../components/three-d-visualization/hudStyles'
import { CAR_HALF_WIDTH_M } from '../../constants'
import styles from './TrackEditor.module.css'

type HistoryAction =
  | EditorCommand
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; cones: ConeData[]; track: TrackPoint[] }

const ADD_CONE_OPTIONS: ConeColor[] = [
  CONE_COLOR_YELLOW,
  CONE_COLOR_BLUE,
  CONE_COLOR_ORANGE_SMALL,
  CONE_COLOR_ORANGE_BIG,
]

// Toast auto-hide durations.
const TOAST_DURATION_LONG_MS = 6000
const TOAST_DURATION_SHORT_MS = 4000

// Large cones toggle session storage
const LARGE_CONES_KEY = 'prism.cone-editor.large-cones'

function loadLargeConesEnabled(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.sessionStorage.getItem(LARGE_CONES_KEY)
    if (raw === null) return true
    return JSON.parse(raw) as boolean
  } catch {
    return true
  }
}

function saveLargeConesEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(LARGE_CONES_KEY, JSON.stringify(enabled))
  } catch {
    /* Best-effort only. */
  }
}

export default function TrackEditor() {
  const { t } = useTranslation()
  const { status, session, controlStatus, controlSession, contract } = useZenohSession()
  const loadTrackKeyExpr = useMemo(() => contractKeyExprs(contract)?.loadTrack ?? null, [contract])
  const [importedMode, setImportedMode] = useState(() => loadSourceMode() === 'imported')
  const [importedData, setImportedData] = useState<ImportedTrackData | null>(() =>
    loadImportedData(),
  )
  const [fetchToken, setFetchToken] = useState(0)
  const { cones: liveCones, track } = useZenohCones(session ?? null, fetchToken)

  const initialConesRef = useRef<ConeData[] | null>(null)
  const initialTrackRef = useRef<TrackPoint[] | null>(null)
  const liveConesInitializedRef = useRef(false)

  const [trackOverride, setTrackOverride] = useState<TrackPoint[] | null>(null)
  const renderedTrack = trackOverride ?? (importedMode ? [] : track)

  const [trackMeta, setTrackMeta] = useState<FsdsTrackMeta | null>(() => importedData?.meta ?? null)

  const sceneRef = useRef<TrackEditorSceneHandle | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const [largeConesEnabled, setLargeConesEnabled] = useState(() => loadLargeConesEnabled())
  useEffect(() => {
    saveLargeConesEnabled(largeConesEnabled)
  }, [largeConesEnabled])
  const coneScale = largeConesEnabled ? 2.0 : 1.0

  const [history, dispatch] = useReducer(
    (h: HistoryState, action: HistoryAction): HistoryState => {
      if (action.type === 'undo') return undo(h)
      if (action.type === 'redo') return redo(h)
      if (action.type === 'reset') return resetHistory(action.cones, action.track)
      return apply(h, action)
    },
    undefined,
    initialHistory,
  )

  useEffect(() => {
    if (importedMode) return
    if (!liveConesInitializedRef.current && liveCones.length > 0) {
      if (!initialConesRef.current) initialConesRef.current = liveCones
      dispatch({ type: 'setFromLive', cones: liveCones, track })
      liveConesInitializedRef.current = true
    }
  }, [importedMode, liveCones, track])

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
    dispatch({ type: 'reset', cones: importedData.cones, track: importedData.track })
    setTrackOverride(importedData.track)
    setTrackMeta(importedData.meta ?? null)
  }, [importedMode, importedData])

  const present = history.present
  const hasStreamedCones = liveCones.length > 0
  const hasStreamedTrack = track.length > 0
  const hasImportedCones = importedMode && (importedData?.cones.length ?? 0) > 0
  const hasImportedTrack = importedMode && (importedData?.track.length ?? 0) > 0
  const canResetCones = importedMode ? hasImportedCones : hasStreamedCones
  const canResetTrack = importedMode ? hasImportedTrack : hasStreamedTrack
  const isImportedEmpty = importedMode && present.cones.length === 0 && renderedTrack.length === 0

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [skipDeleteDialog, setSkipDeleteDialog] = useState(
    () => sessionStorage.getItem('skipDeleteDialog') === 'true',
  )
  const [importAnchorEl, setImportAnchorEl] = useState<HTMLElement | null>(null)
  const [exportAnchorEl, setExportAnchorEl] = useState<HTMLElement | null>(null)
  const [resetAnchorEl, setResetAnchorEl] = useState<HTMLElement | null>(null)
  const [addConeAnchorEl, setAddConeAnchorEl] = useState<HTMLElement | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importSuccess, setImportSuccess] = useState<string | null>(null)
  const [exportSuccess, setExportSuccess] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [dragError, setDragError] = useState<string | null>(null)
  const [sendSuccess, setSendSuccess] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [skipSendDialog, setSkipSendDialog] = useState(
    () => sessionStorage.getItem('skipSendDialog') === 'true',
  )
  const [sending, setSending] = useState(false)
  const [sendConfirmOpen, setSendConfirmOpen] = useState(false)
  const [importSimulatorPending, setImportSimulatorPending] = useState(false)
  const importOpen = Boolean(importAnchorEl)
  const exportOpen = Boolean(exportAnchorEl)
  const resetOpen = Boolean(resetAnchorEl)
  const addConeOpen = Boolean(addConeAnchorEl)

  const handleResetClose = () => {
    setResetAnchorEl(null)
  }

  const handleResetCones = () => {
    const nextCones = importedMode
      ? (importedData?.cones ?? [])
      : (initialConesRef.current ?? liveCones)
    dispatch({ type: 'reset', cones: nextCones, track: renderedTrack })
    setDeleteOpen(false)
    setResetAnchorEl(null)
  }

  const handleResetTrack = () => {
    const nextTrack = importedMode ? (importedData?.track ?? []) : track
    setTrackOverride(importedMode ? nextTrack : null)
    dispatch({ type: 'reset', cones: present.cones, track: nextTrack })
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

  const handleSkipSendChange = (checked: boolean) => {
    setSkipSendDialog(checked)
    sessionStorage.setItem('skipSendDialog', String(checked))
  }

  const handleSendRequest = () => {
    setExportAnchorEl(null)
    if (skipSendDialog) {
      handleSendToFsds()
      return
    }
    setSendConfirmOpen(true)
  }

  const handleExport = () => {
    const validationFailure = getTrackValidationFailure(
      renderedTrack,
      present.cones,
      CAR_HALF_WIDTH_M,
    )
    if (validationFailure) {
      setExportError(t(`coneMap.toast.${validationFailure}`))
      return
    }
    const orangeViolation = getOrangeConesDistanceViolation(present.cones)
    if (orangeViolation) {
      setExportError(t(`coneMap.toast.${orangeViolation}`))
      return
    }
    const bigOrangeSidesViolation = getBigOrangeConeSidesViolation(present.cones, renderedTrack)
    if (bigOrangeSidesViolation) {
      setExportError(t(`coneMap.toast.${bigOrangeSidesViolation}`))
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
    setSendConfirmOpen(false)
    if (!controlSession || !loadTrackKeyExpr) {
      setSendError(t('coneMap.toast.sendNotConnected'))
      return
    }
    const validationFailure = getTrackValidationFailure(
      renderedTrack,
      present.cones,
      CAR_HALF_WIDTH_M,
    )
    if (validationFailure) {
      setSendError(t(`coneMap.toast.${validationFailure}`))
      return
    }
    const orangeViolation = getOrangeConesDistanceViolation(present.cones)
    if (orangeViolation) {
      setSendError(t(`coneMap.toast.${orangeViolation}`))
      return
    }
    const bigOrangeSidesViolation = getBigOrangeConeSidesViolation(present.cones, renderedTrack)
    if (bigOrangeSidesViolation) {
      setSendError(t(`coneMap.toast.${bigOrangeSidesViolation}`))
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

  const handleAddCone = (color: ConeColor, x: number, y: number) => {
    dispatch({
      type: 'addCone',
      cone: {
        id: `manual:${Date.now()}:${Math.random().toString(36).slice(2)}`,
        x,
        y,
        color,
        source: 'manual',
      },
    })
  }

  const importSimulatorSnapshot = useCallback(
    (cones: ConeData[], trackPoints: TrackPoint[]) => {
      if (cones.length === 0 && trackPoints.length === 0) {
        setImportError(t('coneMap.toast.simulatorNoData'))
        return false
      }
      const importedCones = cones.map((cone, index) => ({
        ...cone,
        id: `sim:${index}`,
        source: 'manual' as const,
      }))
      const importedTrack = trackPoints.map((point) => ({ ...point }))
      const persisted: ImportedTrackData = { cones: importedCones, track: importedTrack }

      restoredRef.current = true
      dispatch({ type: 'reset', cones: importedCones, track: importedTrack })
      dispatch({ type: 'select', id: null })
      setDeleteOpen(false)
      setTrackOverride(importedTrack)
      setTrackMeta(null)
      setImportedMode(true)
      saveImportedData(persisted)
      setImportedData(persisted)
      setImportSuccess(
        t('coneMap.toast.importedConesAndTrack', {
          cones: importedCones.length,
          points: importedTrack.length,
        }),
      )
      return true
    },
    [t],
  )

  useEffect(() => {
    if (!importSimulatorPending) return
    if (liveCones.length === 0 && track.length === 0) return
    if (importSimulatorSnapshot(liveCones, track)) setImportSimulatorPending(false)
  }, [importSimulatorPending, importSimulatorSnapshot, liveCones, track])

  const handleImportFromSimulator = () => {
    setImportAnchorEl(null)
    if (liveCones.length > 0 || track.length > 0) {
      importSimulatorSnapshot(liveCones, track)
      return
    }
    if (status !== 'connected' || !session) {
      setImportError(t('coneMap.toast.simulatorNoData'))
      return
    }
    setImportSimulatorPending(true)
    setFetchToken((value) => value + 1)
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

      dispatch({ type: 'reset', cones: importedCones, track: trackPoints })
      dispatch({ type: 'select', id: null })
      setDeleteOpen(false)
      setImportSuccess(successMessage)
      setTrackOverride(trackPoints)
      setTrackMeta(importedMeta ?? null)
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
        <Stack direction="column" spacing={1.5} className={styles.actionPanel}>
          {/* Large cones toggle */}
          <Tooltip title={t('coneMap.largeConesToggle')} placement="left">
            <IconButton
              onClick={() => setLargeConesEnabled((prev) => !prev)}
              size="small"
              sx={{
                ...hudIconButtonSx,
                ...(largeConesEnabled && { color: 'primary.main' }),
              }}
            >
              <ExpandIcon />
            </IconButton>
          </Tooltip>
          {/* Editing Tools */}
          <Stack direction="column" spacing={0.5}>
            <Tooltip title={t('coneMap.addCone')} placement="left">
              <IconButton
                size="small"
                onClick={(event) => setAddConeAnchorEl(event.currentTarget)}
                sx={hudIconButtonSx}
              >
                <AddIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('coneMap.deleteCone')} placement="left">
              <span>
                <IconButton
                  size="small"
                  onClick={handleDeleteRequest}
                  disabled={!present.selectedId}
                  sx={hudIconButtonSx}
                >
                  <DeleteIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
          {/* History */}
          <Stack direction="column" spacing={0.5}>
            <Tooltip title={t('coneMap.undo')} placement="left">
              <span>
                <IconButton
                  size="small"
                  onClick={() => {
                    const next = undo(history)
                    if (next.present.track.length > 0) setTrackOverride(next.present.track)
                    dispatch({ type: 'undo' })
                  }}
                  disabled={history.past.length === 0}
                  sx={hudIconButtonSx}
                >
                  <UndoIcon />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={t('coneMap.redo')} placement="left">
              <span>
                <IconButton
                  size="small"
                  onClick={() => {
                    const next = redo(history)
                    if (next.present.track.length > 0) setTrackOverride(next.present.track)
                    dispatch({ type: 'redo' })
                  }}
                  disabled={history.future.length === 0}
                  sx={hudIconButtonSx}
                >
                  <RedoIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
          {/* Data Operations */}
          <Stack direction="column" spacing={0.5}>
            <Tooltip title={t('coneMap.import')} placement="left">
              <IconButton
                size="small"
                onClick={(event) => setImportAnchorEl(event.currentTarget)}
                sx={hudIconButtonSx}
              >
                <FileDownloadIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('coneMap.export')} placement="left">
              <IconButton
                size="small"
                onClick={(event) => setExportAnchorEl(event.currentTarget)}
                sx={hudIconButtonSx}
              >
                <UploadIcon />
              </IconButton>
            </Tooltip>
          </Stack>
          {/* Destructive Reset */}
          <Tooltip title={t('coneMap.reset')} placement="left">
            <IconButton
              size="small"
              onClick={(event) => setResetAnchorEl(event.currentTarget)}
              sx={hudIconButtonSx}
            >
              <RestartAltIcon />
            </IconButton>
          </Tooltip>
          {/* Camera */}
          <Tooltip title={t('threeDVisualization.recenterCamera')} placement="left">
            <IconButton
              size="small"
              onClick={() => sceneRef.current?.recenter()}
              sx={hudIconButtonSx}
            >
              <CenterFocusStrongIcon />
            </IconButton>
          </Tooltip>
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
                ref={sceneRef}
                cones={present.cones}
                track={renderedTrack}
                showCones
                showTrack
                coneScale={coneScale}
                selectedId={present.selectedId}
                onSelect={(id) => dispatch({ type: 'select', id })}
                onMove={(id, x, y): boolean => {
                  dispatch({ type: 'moveCone', id, x, y })
                  return true
                }}
                onUpdateTrack={(next) => {
                  setTrackOverride(next)
                  dispatch({ type: 'setTrack', track: next })
                }}
                validateTrackDrag={(candidateTrack) =>
                  getTrackValidationFailure(candidateTrack, present.cones, CAR_HALF_WIDTH_M)
                }
                onInvalidDrag={(reason) => setDragError(t(`coneMap.toast.drag.${reason}`))}
                onCommitConeDrag={(id, origX, origY) =>
                  dispatch({ type: 'commitConeMove', id, origX, origY })
                }
                onCommitTrackDrag={(prevTrack) =>
                  dispatch({ type: 'commitTrackChange', prevTrack })
                }
                onAddCone={handleAddCone}
              />
            </Box>
          </Paper>
        </Stack>

        <Menu
          anchorEl={addConeAnchorEl}
          open={addConeOpen}
          onClose={() => setAddConeAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {ADD_CONE_OPTIONS.map((color) => (
            <MenuItem
              key={color}
              onClick={() => {
                setAddConeAnchorEl(null)
                sceneRef.current?.startConePlacement(color)
              }}
            >
              {CONE_LABEL[color]}
            </MenuItem>
          ))}
        </Menu>

        <Menu
          anchorEl={importAnchorEl}
          open={importOpen}
          onClose={() => setImportAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem
            onClick={() => {
              setImportAnchorEl(null)
              handleImportClick()
            }}
          >
            {t('coneMap.importFromFile')}
          </MenuItem>
          <MenuItem onClick={handleImportFromSimulator} disabled={importSimulatorPending}>
            {t('coneMap.importFromSimulator')}
          </MenuItem>
        </Menu>

        <Menu
          anchorEl={exportAnchorEl}
          open={exportOpen}
          onClose={() => setExportAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem
            onClick={() => {
              setExportAnchorEl(null)
              handleExport()
            }}
          >
            {t('coneMap.exportToFile')}
          </MenuItem>
          <MenuItem onClick={handleSendRequest} disabled={!canSendToFsds || sending}>
            {t('coneMap.sendToFsds')}
          </MenuItem>
        </Menu>

        <Menu
          open={resetOpen}
          anchorEl={resetAnchorEl}
          onClose={handleResetClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem onClick={handleResetCones} disabled={!canResetCones}>
            {t('coneMap.resetOptions.cones')}
          </MenuItem>
          <MenuItem onClick={handleResetTrack} disabled={!canResetTrack}>
            {t('coneMap.resetOptions.trackingLine')}
          </MenuItem>
        </Menu>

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

        <Dialog open={sendConfirmOpen} onClose={() => setSendConfirmOpen(false)}>
          <DialogTitle>{t('coneMap.sendDialog.title')}</DialogTitle>
          <DialogContent>
            <DialogContentText>{t('coneMap.sendDialog.description')}</DialogContentText>
            <FormControlLabel
              control={
                <Checkbox
                  checked={skipSendDialog}
                  onChange={(e) => handleSkipSendChange(e.target.checked)}
                />
              }
              label={t('coneMap.sendDialog.doNotAskAgain')}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setSendConfirmOpen(false)}>
              {t('coneMap.sendDialog.cancel')}
            </Button>
            <Button color="warning" variant="contained" onClick={handleSendToFsds}>
              {t('coneMap.sendDialog.confirm')}
            </Button>
          </DialogActions>
        </Dialog>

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
          autoHideDuration={TOAST_DURATION_LONG_MS}
          onClose={() => setImportError(null)}
        />

        <Toast
          open={Boolean(importSuccess)}
          severity="success"
          message={importSuccess ?? ''}
          autoHideDuration={TOAST_DURATION_SHORT_MS}
          onClose={() => setImportSuccess(null)}
        />

        <Toast
          open={Boolean(exportSuccess)}
          severity="success"
          message={exportSuccess ?? ''}
          autoHideDuration={TOAST_DURATION_SHORT_MS}
          onClose={() => setExportSuccess(null)}
        />

        <Toast
          open={Boolean(exportError)}
          severity="error"
          message={exportError ?? ''}
          autoHideDuration={TOAST_DURATION_LONG_MS}
          onClose={() => setExportError(null)}
        />

        <Toast
          open={Boolean(dragError)}
          severity="error"
          message={dragError ?? ''}
          autoHideDuration={TOAST_DURATION_SHORT_MS}
          onClose={() => setDragError(null)}
        />

        <Toast
          open={Boolean(sendSuccess)}
          severity="success"
          message={sendSuccess ?? ''}
          autoHideDuration={TOAST_DURATION_SHORT_MS}
          onClose={() => setSendSuccess(null)}
        />

        <Toast
          open={Boolean(sendError)}
          severity="error"
          message={sendError ?? ''}
          autoHideDuration={TOAST_DURATION_LONG_MS}
          onClose={() => setSendError(null)}
        />
      </Box>
    </Box>
  )
}
