import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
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
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import EditIcon from '@mui/icons-material/Edit'
import RefreshIcon from '@mui/icons-material/Refresh'

import { useZenohConnection } from '../hooks/useZenohConnection'
import { resolveZenohRouterUrl } from '../zenoh/config'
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
import { useZenohCones } from '../hooks/useZenohCones.ts'
import { SectorInfoPanel } from '../components/cone-map/SectorOverlay'
import { detectSectors } from '../components/cone-map/detectSectors'
import type { Sector } from '../components/cone-map/detectSectors'
import { PARAMETER_CATALOG } from '../lib/parameterService'
import {
  SectorParameterPanel,
  type SectorParamOverrides,
} from '../components/cone-map/SectorParameterPanel'
import { useParameterState } from '../context/ParameterStateContext'
import { validateTrack, loadTrack } from '../lib/simControl'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { loadBrowserContract } from '../zenoh/browserContract'
import type { ProtocolContract } from '../zenoh/protocol'

type HistoryAction =
  | EditorCommand
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; cones: ConeData[] }


function estimateCurvature(track: TrackPoint[], from: number, to: number): number {
  if (to <= from + 1) return 0
  let total = 0
  let count = 0
  for (let i = from + 1; i < to - 1; i++) {
    const a = track[i - 1],
      b = track[i],
      c = track[i + 1]
    const bax = b.x - a.x,
      bay = b.y - a.y
    const cbx = c.x - b.x,
      cby = c.y - b.y
    const cross = Math.abs(bax * cby - bay * cbx)
    const dab = Math.sqrt(bax * bax + bay * bay)
    const dbc = Math.sqrt(cbx * cbx + cby * cby)
    const dac = Math.sqrt((c.x - a.x) ** 2 + (c.y - a.y) ** 2)
    const denom = dab * dbc * dac
    if (denom > 1e-9) {
      total += (2 * cross) / denom
      count++
    }
  }
  return count > 0 ? total / count : 0
}

function isSimTrackFormat(value: unknown): value is {
  x: number[]
  y: number[]
  color: number[]
  centerline: [number, number][]
  start_finish_line?: [number, number][]
} {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    Array.isArray(record.x) &&
    Array.isArray(record.y) &&
    Array.isArray(record.color) &&
    Array.isArray(record.centerline)
  )
}

function convertSimTrackToEditor(data: {
  x: number[]
  y: number[]
  color: number[]
  centerline: [number, number][]
  start_finish_line?: [number, number][]
}): { cones: ConeData[]; track: TrackPoint[] } {
  const cones: ConeData[] = data.x.map((x, i) => ({
    id: crypto.randomUUID(),
    x,
    y: data.y[i] ?? 0,
    color: (data.color[i] ?? 0) as ConeColor,
    source: 'manual',
  }))

  for (const [x, y] of data.start_finish_line ?? []) {
    cones.push({
      id: crypto.randomUUID(),
      x,
      y,
      color: 4 as ConeColor,
      source: 'manual',
    })
  }

  let centerline = data.centerline
  if (centerline.length >= 2) {
    const first = centerline[0]!
    const last = centerline[centerline.length - 1]!
    if (first[0] === last[0] && first[1] === last[1]) {
      centerline = centerline.slice(0, -1)
    }
  }

  const track: TrackPoint[] = centerline.map(([x, y]) => ({ x, y }))

  return { cones, track }
}

function buildTrackJsonForSim(cones: ConeData[], track: TrackPoint[]) {
  const regularCones = cones.filter((c) => c.color !== 4)
  const startFinishCones = cones.filter((c) => c.color === 4)

  if (track.length < 2) {
    throw new Error('Track needs at least 2 points to derive start pose')
  }
  if (startFinishCones.length < 2) {
    throw new Error('Need at least 2 big-orange (start/finish) cones')
  }

  // Close the centerline: append a copy of the first point if not already closed
  const first = track[0]
  const last = track[track.length - 1]
  const isClosed = first.x === last.x && first.y === last.y
  const centerline: [number, number][] = track.map((p) => [p.x, p.y])
  if (!isClosed) centerline.push([first.x, first.y])

  // Start position = first centerline point; orientation = direction to second point
  const second = track[1]
  const dx = second.x - first.x
  const dy = second.y - first.y
  const startOrientationDeg = (Math.atan2(dy, dx) * 180) / Math.PI

  return {
    name: 'editor-track',
    x: regularCones.map((c) => c.x),
    y: regularCones.map((c) => c.y),
    color: regularCones.map((c) => c.color),
    centerline,
    start_position: [first.x, first.y] as [number, number],
    start_orientation: startOrientationDeg,
    start_finish_line: startFinishCones.map((c) => [c.x, c.y] as [number, number]),
  }
}

export default function ConeMap() {
  const routerUrl = useMemo(() => resolveZenohRouterUrl(window.location), [])
  const connection = useZenohConnection(routerUrl)
  const [importedMode, setImportedMode] = useState(false)
  const { cones: liveCones, track } = useZenohCones(
    importedMode ? null : (connection.session ?? null),
  )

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

  const [showSectors, setShowSectors] = useState(false)
  const [selectedSectorId, setSelectedSectorId] = useState<number | null>(null)
  const [editingSectorId, setEditingSectorId] = useState<number | null>(null)
  const [sectorBoundaryOverrides, setSectorBoundaryOverrides] = useState<
    Record<number, { startIndex: number; endIndex: number }>
  >({})
  const [frozenSectors, setFrozenSectors] = useState<Sector[] | null>(null)
  const [showGrid, setShowGrid] = useState(true)

  const { paramStates } = useParameterState()
  const globalParamValues = useMemo(() => {
    const m = new Map<string, number | boolean>()
    for (const spec of PARAMETER_CATALOG) {
      const state = paramStates.get(spec.name)
      m.set(spec.name, state?.value ?? spec.default)
    }
    return m
  }, [paramStates])

  // Compute sectors with overrides applied
  const detectedSectors = useMemo(() => {
    const base =
      renderedTrack.length < 3
        ? []
        : frozenSectors && editingSectorId != null
          ? frozenSectors
          : detectSectors(renderedTrack)
    return base.map((s) =>
      sectorBoundaryOverrides[s.id] ? { ...s, ...sectorBoundaryOverrides[s.id] } : s,
    )
  }, [renderedTrack, sectorBoundaryOverrides, frozenSectors, editingSectorId])

const [applyError, setApplyError] = useState<string | null>(null)
const [applySuccess, setApplySuccess] = useState<string | null>(null)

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
  const statusLabel = importedMode ? 'IMPORTED DATA' : connection.status.toUpperCase()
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
  const frozenSectorsRef = useRef<Sector[] | null>(null)
  useEffect(() => {
    frozenSectorsRef.current = frozenSectors
  }, [frozenSectors])

  useEffect(() => {
    if (!hasConeData && showCones) {
      setShowCones(false)
    }
  }, [hasConeData, showCones])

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

  const handleResetOpen = (event: MouseEvent<HTMLElement>) => setResetAnchorEl(event.currentTarget)
  const handleResetClose = () => setResetAnchorEl(null)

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
  }

 const handleExport = () => {
     let simTrack: ReturnType<typeof buildTrackJsonForSim>
     const globalParameters = Object.fromEntries(
           Array.from(globalParamValues.entries()).map(([key, value]) => [
             key,
             typeof value === 'bigint' ? Number(value) : value,
           ]),
         )
     try {
       simTrack = buildTrackJsonForSim(present.cones, renderedTrack)
     } catch (err) {
       setImportError(err instanceof Error ? err.message : 'Failed to export track')
       return
     }

     const payload = {
           ...simTrack,
           timestamp: new Date().toISOString(),
           global_parameters: globalParameters,
           sectors: showSectors
             ? detectedSectors.map((s) => ({
                 id: s.id,
                 type: s.type,
                 startIndex: s.startIndex,
                 endIndex: s.endIndex,
                 avgCurvature: s.avgCurvature,
                 parameters: sectorParamOverrides[s.id] ?? {},
               }))
             : undefined,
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
     setExportSuccess('Export completed successfully.')
   }

  const handleImportClick = () => importInputRef.current?.click()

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

function betterValidationMessage(raw: string): string {
  // jsonschema messages look like:
  // "5 is not one of [1, 2, 3]\n\nFailed validating 'enum' in schema['properties']['color']['items']:\n    {...}\n\nOn instance['color'][0]:\n    5"
  const firstLine = raw.split('\n')[0]?.trim() ?? raw

  const pathMatch = raw.match(/On instance(\[[^\n]*\]):/)
  const path = pathMatch?.[1]
    ?.replace(/\]\[/g, '.')
    .replace(/[[\]']/g, '')

  if (path?.startsWith('color')) {
    const index = path.split('.')[1]
    return index !== undefined
      ? `Invalid cone color at index ${index}: ${firstLine}`
      : `Invalid cone color: ${firstLine}`
  }

  if (path?.startsWith('x') || path?.startsWith('y')) {
    return `Invalid cone coordinate (${path}): ${firstLine}`
  }

  if (path?.startsWith('centerline')) {
    return `Invalid track centerline: ${firstLine}`
  }

  if (path?.startsWith('start_finish_line')) {
    return `Invalid start/finish line: ${firstLine}`
  }

  // Generic fallback: shorter than the full schema dump, still informative
  return path ? `${path}: ${firstLine}` : firstLine
}

  const handleImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
      if (!file) return
      try {
        const text = await file.text()
                const parsed = JSON.parse(text) as Record<string, unknown>

                let importedCones: ConeData[] | null
                let trackPoints: TrackPoint[] | null

                if (isSimTrackFormat(parsed)) {
                  const converted = convertSimTrackToEditor(parsed)
                  importedCones = converted.cones
                  trackPoints = converted.track
                } else {
                  const conesProvided = Object.prototype.hasOwnProperty.call(parsed, 'cones')
                  trackPoints = parseImportedTrack((parsed as { track?: unknown }).track)
                  importedCones = conesProvided
                    ? parseImportedCones((parsed as { cones?: unknown }).cones)
                    : []
                  if (conesProvided && !importedCones) {
                    setImportError('Invalid import file.')
                    return
                  }
                }

                if (!trackPoints) {
                  setImportError('Invalid import file. Missing track data.')
                  return
                }

        // Validate against the sim schema
        if (connection.session && keyExpressions) {
          try {
            const trackJson = JSON.stringify(buildTrackJsonForSim(importedCones ?? [], trackPoints))
            const validation = await validateTrack(connection.session, keyExpressions.validateTrack, trackJson)
            if (!validation.success) {
              setImportError(`Track validation failed: ${betterValidationMessage(validation.message)}`)
              return
            }
          } catch (err) {
            setImportError(err instanceof Error ? err.message : 'Failed to validate imported track')
            return
          }
        }

      dispatch({ type: 'reset', cones: [] })
      setTrackOverride(null)
      dispatch({ type: 'select', id: null })
      if (moveSelectedEnabled) setMoveSelectedEnabled()
      setEditAnchorEl(null)
      setDeleteOpen(false)

      const cones = importedCones ?? []
            dispatch({ type: 'reset', cones })
            setImportSuccess(`Imported ${cones.length} cones and ${trackPoints.length} track points.`)
            setTrackOverride(trackPoints)

      // Parse sectors if present
      const parsedAny = parsed as { cones?: unknown; track?: unknown; sectors?: unknown }
      if (Array.isArray(parsedAny.sectors) && parsedAny.sectors.length > 0) {
        const importedSectors = parsedAny.sectors as Array<{
          id: number
          type: string
          startIndex: number
          endIndex: number
          avgCurvature: number
          parameters?: Record<string, number | boolean>
        }>
        const boundaryOverrides: Record<number, { startIndex: number; endIndex: number }> = {}
        const paramOverrides: SectorParamOverrides = {}
        for (const s of importedSectors) {
          boundaryOverrides[s.id] = { startIndex: s.startIndex, endIndex: s.endIndex }
          if (s.parameters && Object.keys(s.parameters).length > 0) {
            paramOverrides[s.id] = s.parameters
          }
        }
        const base = detectSectors(trackPoints)
        setFrozenSectors(base.map((s, i) => ({ ...s, id: importedSectors[i]?.id ?? s.id })))
        setSectorBoundaryOverrides(boundaryOverrides)
        setSectorParamOverrides(paramOverrides)
        setShowSectors(true)
      } else {
        setSectorBoundaryOverrides({})
        setSectorParamOverrides({})
        setFrozenSectors(null)
      }

      setResetToken((value) => value + 1)
      setImportedMode(true)
    } catch (error) {
      console.error('Failed to import track map JSON', error)
      setImportError('Failed to import JSON file.')
    } finally {
      event.target.value = ''
    }
  }

  const handleEditSector = () => {
    if (editingSectorId === selectedSectorId) {
      setEditingSectorId(null)
      setFrozenSectors(null)
      return
    }
    const sector = detectedSectors.find((s) => s.id === selectedSectorId)
    if (sector) {
      setFrozenSectors(detectedSectors)
      setSectorBoundaryOverrides((prev) => ({
        ...prev,
        [sector.id]: { startIndex: sector.startIndex, endIndex: sector.endIndex },
      }))
      setEditingSectorId(selectedSectorId)
    }
  }

  const handleClosePanel = () => {
    setSelectedSectorId(null)
    setEditingSectorId(null)
    setFrozenSectors(null)
  }

  const [sectorParamOverrides, setSectorParamOverrides] = useState<SectorParamOverrides>({})

  const handleApplyToSim = async () => {
    console.log('[ApplyToSim] clicked')

    if (!connection.session || !keyExpressions) {
      console.log('[ApplyToSim] not ready', {
        hasSession: !!connection.session,
        hasKeyExpressions: !!keyExpressions,
      })
      setApplyError('Not connected or protocol contract not loaded yet')
      return
    }

    let trackJson: string
    try {
      trackJson = JSON.stringify(buildTrackJsonForSim(present.cones, renderedTrack))
      console.log('[ApplyToSim] trackJson built', trackJson)
    } catch (err) {
      console.error('[ApplyToSim] buildTrackJsonForSim failed', err)
      setApplyError(err instanceof Error ? err.message : 'Failed to build track JSON')
      return
    }

    try {
      console.log('[ApplyToSim] validating...', keyExpressions.validateTrack)
      const validation = await validateTrack(connection.session, keyExpressions.validateTrack, trackJson)
      console.log('[ApplyToSim] validation result', validation)
      if (!validation.success) {
        setApplyError(validation.message)
        return
      }

      const extra = showSectors
        ? JSON.stringify({
            sectors: detectedSectors.map((s) => ({
              id: s.id,
              type: s.type,
              startIndex: s.startIndex,
              endIndex: s.endIndex,
              avgCurvature: s.avgCurvature,
              parameters: sectorParamOverrides[s.id] ?? {},
            })),
          })
        : ''
      console.log('[ApplyToSim] extra', extra)

      console.log('[ApplyToSim] calling loadTrack...', keyExpressions.loadTrack)
      const result = await loadTrack(connection.session, keyExpressions.loadTrack, trackJson, extra)
      console.log('[ApplyToSim] loadTrack result', result)

      if (!result.success) {
        setApplyError(result.message)
        return
      }
      setApplySuccess('Track applied to simulator.')
    } catch (err) {
      console.error('[ApplyToSim] unexpected error', err)
      setApplyError(err instanceof Error ? err.message : 'Unexpected error applying track')
    }
  }
const [contract, setContract] = useState<ProtocolContract | null>(null)

useEffect(() => {
  loadBrowserContract()
    .then(setContract)
    .catch((err) => console.error('[ConeMap] Failed to load protocol contract', err))
}, [])

const keyExpressions = contractKeyExprs(contract)



  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, height: 'calc(100vh - 88px)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Track Editor
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Touch: One finger pan, two fingers rotate.
          </Typography>
          <Stack direction="row" spacing={0.5}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Connection: {statusLabel}
            </Typography>
            {importedMode && (
              <IconButton
                size="small"
                onClick={handleRefreshConnection}
                aria-label="Refresh connection"
                sx={{ p: 0.25, ml: 0.5 }}
              >
                <RefreshIcon fontSize="inherit" />
              </IconButton>
            )}
          </Stack>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" size="small" onClick={() => setShowSectors((s) => !s)}>
            {showSectors ? 'Hide Sectors' : 'Detect Sectors'}
          </Button>
          <Button variant="contained" size="small" onClick={handleImportClick}>
            Import
          </Button>
          <Button variant="contained" size="small" onClick={handleExport}>
            Export
          </Button>
          <Button variant="contained" size="small" onClick={handleResetOpen}>
            Reset
          </Button>
          <Button variant="contained" size="small" onClick={handleApplyToSim}>
            Apply to Sim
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
                  aria-label="Edit"
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              </Box>
            )}

            {showSectors &&
              selectedSectorId &&
              (() => {
                const sector = detectedSectors.find((s) => s.id === selectedSectorId)
                if (!sector) return null
                return (
                  <SectorParameterPanel
                    sector={sector}
                    track={renderedTrack}
                    globalValues={globalParamValues}
                    overrides={sectorParamOverrides[selectedSectorId] ?? {}}
                    onOverrideChange={(paramName, value) => {
                      setSectorParamOverrides((prev) => {
                        const sectorOverrides = { ...(prev[selectedSectorId] ?? {}) }
                        if (value === null) {
                          delete sectorOverrides[paramName]
                        } else {
                          sectorOverrides[paramName] = value
                        }
                        return { ...prev, [selectedSectorId]: sectorOverrides }
                      })
                    }}
                    onClose={handleClosePanel}
                    onEdit={handleEditSector}
                    isEditing={editingSectorId === selectedSectorId}
                  />
                )
              })()}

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
                  No data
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
                showSectors={showSectors}
                showGrid={showGrid}
                selectedSectorId={selectedSectorId}
                onSelectSector={setSelectedSectorId}
                editingSectorId={editingSectorId}
                sectorBoundaries={sectorBoundaryOverrides}
                detectedSectors={detectedSectors}
                onSectorBoundaryChange={(sectorId, startIndex, endIndex) => {
                  if (frozenSectors) {
                    setFrozenSectors((prev) =>
                      prev
                        ? prev.map((s) =>
                            s.id === sectorId
                              ? {
                                  ...s,
                                  avgCurvature: estimateCurvature(
                                    renderedTrack,
                                    startIndex,
                                    endIndex,
                                  ),
                                }
                              : s,
                          )
                        : null,
                    )
                  }
                  setSectorBoundaryOverrides((prev) => {
                    const allSectors = frozenSectorsRef.current ?? detectedSectors
                    const sectorOriginal = allSectors.find((s) => s.id === sectorId)
                    const oldBoundary =
                      prev[sectorId] ??
                      (sectorOriginal
                        ? {
                            startIndex: sectorOriginal.startIndex,
                            endIndex: sectorOriginal.endIndex,
                          }
                        : null)
                    if (!oldBoundary) return prev

                    const next = { ...prev, [sectorId]: { startIndex, endIndex } }

                    if (startIndex !== oldBoundary.startIndex) {
                      const prevSector =
                        allSectors.find((s) => s.id === sectorId - 1) ??
                        (sectorId === allSectors[0]?.id ? allSectors[allSectors.length - 1] : null)
                      if (prevSector && prevSector.id !== sectorId) {
                        const pb = prev[prevSector.id] ?? {
                          startIndex: prevSector.startIndex,
                          endIndex: prevSector.endIndex,
                        }
                        next[prevSector.id] = { ...pb, endIndex: startIndex }
                      }
                    }

                    if (endIndex !== oldBoundary.endIndex) {
                      const nextSector =
                        allSectors.find((s) => s.id === sectorId + 1) ??
                        (sectorId === allSectors[allSectors.length - 1]?.id ? allSectors[0] : null)
                      if (nextSector && nextSector.id !== sectorId) {
                        const nb = prev[nextSector.id] ?? {
                          startIndex: nextSector.startIndex,
                          endIndex: nextSector.endIndex,
                        }
                        next[nextSector.id] = { ...nb, startIndex: endIndex }
                      }
                    }

                    return next
                  })
                }}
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
            <Stack spacing={1}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Visibility
              </Typography>
              {hasConeData && (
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
              )}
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
              <FormControlLabel
                control={
                  <Switch
                    checked={showGrid}
                    onChange={(_e, value) => setShowGrid(value)}
                    size="small"
                  />
                }
                label="Grid"
              />
            </Stack>

            {hasConeData && (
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
            )}

            {hasConeData && (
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
            )}

            {hasConeData && (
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
                      if (present.selectedId)
                        dispatch({ type: 'removeCone', id: present.selectedId })
                      setDeleteOpen(false)
                    }}
                  >
                    Delete
                  </Button>
                </DialogActions>
              </Dialog>
            )}

            {hasConeData && (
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
            <Typography variant="subtitle1">Reset</Typography>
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
                  label="Cones"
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
                  label="Tracking Line"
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

        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={handleImportChange}
        />

        <Snackbar
          open={Boolean(importError)}
          autoHideDuration={6000}
          onClose={() => setImportError(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity="error" onClose={() => setImportError(null)}>
            {importError}
          </Alert>
        </Snackbar>
        <Snackbar
          open={Boolean(importSuccess)}
          autoHideDuration={4000}
          onClose={() => setImportSuccess(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity="success" onClose={() => setImportSuccess(null)}>
            {importSuccess}
          </Alert>
        </Snackbar>
        <Snackbar
          open={Boolean(exportSuccess)}
          autoHideDuration={4000}
          onClose={() => setExportSuccess(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity="success" onClose={() => setExportSuccess(null)}>
            {exportSuccess}
          </Alert>
        </Snackbar>
        <Snackbar
          open={Boolean(applyError)}
          autoHideDuration={6000}
          onClose={() => setApplyError(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity="error" onClose={() => setApplyError(null)}>
            {applyError}
          </Alert>
        </Snackbar>
        <Snackbar
          open={Boolean(applySuccess)}
          autoHideDuration={4000}
          onClose={() => setApplySuccess(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity="success" onClose={() => setApplySuccess(null)}>
            {applySuccess}
          </Alert>
        </Snackbar>
      </Box>
    </Box>
  )
}
