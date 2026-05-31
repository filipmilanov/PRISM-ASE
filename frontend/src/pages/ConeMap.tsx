import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormGroup from '@mui/material/FormGroup'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import EditIcon from '@mui/icons-material/Edit'

import { useZenohConnection } from '../hooks/useZenohConnection'
import { zenohUrlFromLocation } from '../lib/zenohUrl'
import { apply, initialHistory, redo, resetHistory, undo } from '../components/cone-map/editorReducer'
import type { EditorCommand, HistoryState } from '../components/cone-map/editorReducer'
import type { ConeColor, ConeData, TrackPoint } from '../components/cone-map/types'
import { ConeMapScene } from '../components/cone-map/ConeMapScene'
import { CONE_LABEL } from '../components/cone-map/ConeModels'
import { useZenohCones } from '../hooks/useZenohCones.ts'

type HistoryAction = EditorCommand | { type: 'undo' } | { type: 'redo' } | { type: 'reset'; cones: ConeData[] }

function randomId() {
  return `manual:${crypto.randomUUID()}`
}

export default function ConeMap() {
  const routerUrl = useMemo(() => zenohUrlFromLocation(window.location), [])
  const connection = useZenohConnection(routerUrl)
  const { cones: liveCones, track } = useZenohCones(connection.session ?? null)

  const initialConesRef = useRef<ConeData[] | null>(null)
  const initialTrackRef = useRef<TrackPoint[] | null>(null)

  const [trackOverride, setTrackOverride] = useState<TrackPoint[] | null>(null)
  const renderedTrack = trackOverride ?? track

  const [resetToken, setResetToken] = useState(0)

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
    if (liveCones.length > 0) {
      if (!initialConesRef.current) initialConesRef.current = liveCones
      dispatch({ type: 'setFromLive', cones: liveCones })
    }
  }, [liveCones])

  useEffect(() => {
    if (!initialTrackRef.current && track.length > 0) {
      initialTrackRef.current = track
    }
  }, [track])

  const present = history.present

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
  const editOpen = Boolean(editAnchorEl)
  const resetOpen = Boolean(resetAnchorEl)

  const handleResetApply = () => {
    const { cones: resetConesEnabled, track: resetTrackEnabled, camera: resetCameraEnabled } = resetOptions
    if (!resetConesEnabled && !resetTrackEnabled && !resetCameraEnabled) return

    if (resetConesEnabled) {
      const resetCones = initialConesRef.current ?? liveCones
      dispatch({ type: 'reset', cones: resetCones })
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)
    }

    if (resetTrackEnabled) {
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

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, height: 'calc(100vh - 88px)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Track Editor
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Touch: One finger pan, two fingers rotate. Double-tap empty ground to add a cone.
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Zenoh: {connection.status.toUpperCase()}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" size="small">Import</Button>
          <Button variant="contained" size="small">Export</Button>
          <Button variant="contained" size="small" onClick={handleResetOpen}>Reset</Button>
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
                aria-label="Edit"
              >
                <EditIcon fontSize="small" />
              </IconButton>
            </Box>

            <Box sx={{ width: '100%', height: '100%' }}>
              <ConeMapScene
                key={resetToken}
                cones={present.cones}
                track={renderedTrack}
                showCones={showCones}
                showTrack={showTrack}
                selectedId={present.selectedId}
                onSelect={(id) => dispatch({ type: 'select', id })}
                onMove={(id, x, y) => {
                  if (!moveSelectedEnabled) return
                  if (present.selectedId !== id) return
                  dispatch({ type: 'moveCone', id, x, y })
                }}
                onAddAt={(x, y) => {
                  const cone: ConeData = {
                    id: randomId(),
                    x,
                    y,
                    color: present.activeColor,
                    source: 'manual',
                  }
                  dispatch({ type: 'addCone', cone })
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
            <Typography variant="h6">Edit</Typography>

            <Box>
              <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
                Cone Type
              </Typography>
              <ToggleButtonGroup
                exclusive
                value={present.activeColor}
                onChange={(_e, value: ConeColor | null) => {
                  if (value !== null) dispatch({ type: 'setActiveColor', color: value })
                }}
                fullWidth
                size="small"
              >
                {([1, 2, 3, 4] as ConeColor[]).map((c) => (
                  <ToggleButton key={c} value={c}>
                    {CONE_LABEL[c]}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>

            <Stack spacing={1}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Visibility
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={showCones}
                    onChange={(_e, value) => setShowCones(value)}
                    size="small"
                  />
                }
                label="Cones"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={showTrack}
                    onChange={(_e, value) => setShowTrack(value)}
                    size="small"
                  />
                }
                label="Track"
              />
            </Stack>

            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                onClick={() => dispatch({ type: 'undo' })}
                disabled={history.past.length === 0}
                fullWidth
              >
                Undo
              </Button>
              <Button
                variant="outlined"
                onClick={() => dispatch({ type: 'redo' })}
                disabled={history.future.length === 0}
                fullWidth
              >
                Redo
              </Button>
            </Stack>

            <Stack direction="row" spacing={1}>
              <Button
                color="error"
                variant="outlined"
                onClick={handleDeleteRequest}
                disabled={!present.selectedId}
                fullWidth
              >
                Delete
              </Button>
            </Stack>

            <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)}>
              <DialogTitle>Delete selected cone?</DialogTitle>
              <DialogContent>
                <DialogContentText>
                  This will permanently remove the selected cone from the map.
                </DialogContentText>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={skipDeleteDialog}
                      onChange={(e) => handleSkipDeleteChange(e.target.checked)}
                    />
                  }
                  label="Do not ask me again"
                />
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setDeleteOpen(false)}>Cancel</Button>
                <Button
                  color="error"
                  variant="contained"
                  onClick={() => {
                    if (present.selectedId) {
                      dispatch({ type: 'removeCone', id: present.selectedId })
                    }
                    setDeleteOpen(false)
                  }}
                >
                  Delete
                </Button>
              </DialogActions>
            </Dialog>

            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Button
                variant={moveSelectedEnabled ? 'contained' : 'outlined'}
                onClick={() => setMoveSelectedEnabled()}
                disabled={!present.selectedId}
              >
                Move
              </Button>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {present.selectedId
                  ? moveSelectedEnabled
                    ? 'Tap the new position on the ground'
                    : 'Enable click-to-place'
                  : 'Select a cone first'}
              </Typography>
            </Stack>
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
            <Typography variant="subtitle1">Reset</Typography>
            <FormGroup>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={resetOptions.cones}
                    onChange={(e) => setResetOptions((prev) => ({ ...prev, cones: e.target.checked }))}
                  />
                }
                label="Cones"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={resetOptions.track}
                    onChange={(e) => setResetOptions((prev) => ({ ...prev, track: e.target.checked }))}
                  />
                }
                label="Tracking Line"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={resetOptions.camera}
                    onChange={(e) => setResetOptions((prev) => ({ ...prev, camera: e.target.checked }))}
                  />
                }
                label="Camera"
              />
            </FormGroup>
            <Button
              variant="contained"
              onClick={handleResetApply}
              disabled={!resetOptions.cones && !resetOptions.track && !resetOptions.camera}
            >
              Reset
            </Button>
          </Stack>
        </Popover>
      </Box>
    </Box>
  )
}
