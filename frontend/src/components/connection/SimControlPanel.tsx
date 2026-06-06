import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import {
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
  Alert,
  CircularProgress,
  Checkbox,
  FormControlLabel,
  TextField,
} from '@mui/material'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import CloseIcon from '@mui/icons-material/Close'
import {
  pauseSimulation,
  resetSimulation,
  loadRandomTrack,
  type SimControlKeyExpressions,
} from '../../lib/simControl'
import { useSimStatus } from '../../context/useZenohSession'
import { useSimControlState } from '../../context/SimControlStateContext'
import { useSegmentState } from '../../context/SegmentStateContext'

interface SimControlPanelProps {
  connected: boolean
  session: Session | null
  keyExprs: SimControlKeyExpressions
}

export function SimControlPanel({ connected, session, keyExprs }: SimControlPanelProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [showTrackResetDialog, setShowTrackResetDialog] = useState(false)

  const {
    enableRandomTrack,
    randLength,
    randWidth,
    randSeed,
    setEnableRandomTrack,
    setRandLength,
    setRandWidth,
    setRandSeed,
  } = useSimControlState()
  const {
    splitBoundaries,
    segmentOverrides,
    setSplitBoundaries,
    setSegmentOverrides,
    setSelectedSegmentIndex,
    nameMapRef,
    nameCounterRef,
    bumpNameVersion,
  } = useSegmentState()

  // Simulation paused/running state is tracked by the ZenohSessionProvider
  // via a persistent subscription to /fsds/prism/status.
  const simStatus = useSimStatus()
  const paused = simStatus?.paused ?? true
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  const call = async (fn: () => Promise<{ success: boolean; message: string }>) => {
    if (!session) return
    setBusy(true)
    setResult(null)
    try {
      const r = await fn()
      setResult({ type: r.success ? 'success' : 'error', text: r.message })
    } catch (err) {
      setResult({
        type: 'error',
        text: err instanceof Error ? err.message : t('simControl.serviceCallFailed'),
      })
    } finally {
      setBusy(false)
    }
  }

  const handlePauseToggle = () => {
    const nextPaused = !pausedRef.current
    call(async () => {
      const r = await pauseSimulation(session!, keyExprs.pauseSimulation, nextPaused)
      return r
    })
  }

  const handleReset = () => {
    const doRandomTrack = enableRandomTrack
    setShowResetConfirm(false)
    setEnableRandomTrack(false)
    setBusy(true)
    setResult(null)

    void (async () => {
      try {
        const r = await resetSimulation(session!, keyExprs.resetSimulation)
        if (!r.success) {
          setResult({ type: 'error', text: r.message })
          return
        }

        if (!doRandomTrack) {
          setResult({ type: 'success', text: r.message })
          return
        }

        const rt = await loadRandomTrack(
          session!,
          keyExprs.loadRandomTrack,
          Number(randLength),
          Number(randWidth),
          Number(randSeed),
        )
        setResult({ type: rt.success ? 'success' : 'error', text: rt.message })
        if (!rt.success) return

        const hadSegmentDefinitions =
          splitBoundaries.length > 0 || Object.keys(segmentOverrides).length > 0

        if (hadSegmentDefinitions) {
          nameMapRef.current = new Map()
          nameCounterRef.current = 0
          setSplitBoundaries([])
          setSegmentOverrides({})
          setSelectedSegmentIndex(null)
          bumpNameVersion()
          setShowTrackResetDialog(true)
        }
      } catch (err) {
        setResult({
          type: 'error',
          text: err instanceof Error ? err.message : t('simControl.serviceCallFailed'),
        })
      } finally {
        setBusy(false)
      }
    })()
  }

  return (
    <Card elevation={0} sx={{ bgcolor: 'background.paper', borderRadius: 2 }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ mb: 2 }}>
          <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
            {t('simControl.simulationControl')}
          </Typography>
        </Box>

        <Alert
          severity={result && result.type === 'error' ? 'error' : paused ? 'warning' : 'success'}
          icon={false}
          sx={{ mb: 2 }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {result && result.type === 'error' ? (
              result.text
            ) : (
              <>
                {paused ? <PauseIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
                {paused ? t('simControl.simulationPaused') : t('simControl.simulationRunning')}
              </>
            )}
          </Box>
        </Alert>

        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Pause / Resume toggle */}
          <Button
            variant="contained"
            color={paused ? 'success' : 'warning'}
            onClick={handlePauseToggle}
            disabled={!connected || busy}
            startIcon={
              busy ? <CircularProgress size={16} /> : paused ? <PlayArrowIcon /> : <PauseIcon />
            }
          >
            {paused ? t('simControl.resume') : t('simControl.pause')}
          </Button>

          {/* Reset with two-part confirmation */}
          {showResetConfirm ? (
            <>
              <Button
                variant="contained"
                color="error"
                onClick={handleReset}
                disabled={busy}
                startIcon={<RestartAltIcon />}
              >
                {t('simControl.confirmReset')}
              </Button>
              <Button
                variant="outlined"
                onClick={() => {
                  setShowResetConfirm(false)
                  setEnableRandomTrack(false)
                }}
                disabled={busy}
                startIcon={<CloseIcon />}
              >
                {t('simControl.cancel')}
              </Button>
            </>
          ) : (
            <Button
              variant="outlined"
              color="error"
              onClick={() => setShowResetConfirm(true)}
              disabled={!connected || busy}
              startIcon={<RestartAltIcon />}
              sx={{ ml: 2 }}
            >
              {t('simControl.reset')}
            </Button>
          )}
        </Box>

        {/* Random track options — only shown during reset confirmation */}
        {showResetConfirm && (
          <Box sx={{ mt: 2 }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={enableRandomTrack}
                  onChange={(e) => setEnableRandomTrack(e.target.checked)}
                  disabled={busy}
                />
              }
              label={t('simControl.loadRandomTrack')}
            />
            {enableRandomTrack && (
              <Box sx={{ display: 'flex', gap: 2, mt: 1, flexWrap: 'wrap' }}>
                <TextField
                  label={t('simControl.lengthM')}
                  type="number"
                  size="small"
                  value={randLength}
                  onChange={(e) => setRandLength(e.target.value)}
                  disabled={busy}
                  slotProps={{
                    htmlInput: { min: 200, max: 500, step: 1 },
                  }}
                  sx={{ width: 130 }}
                />
                <TextField
                  label={t('simControl.widthM')}
                  type="number"
                  size="small"
                  value={randWidth}
                  onChange={(e) => setRandWidth(e.target.value)}
                  disabled={busy}
                  slotProps={{
                    htmlInput: { min: 3.0, max: 7.0, step: 0.1 },
                  }}
                  sx={{ width: 130 }}
                />
                <TextField
                  label={t('simControl.seed')}
                  type="number"
                  size="small"
                  value={randSeed}
                  onChange={(e) => setRandSeed(e.target.value)}
                  disabled={busy}
                  slotProps={{
                    htmlInput: { min: 0, step: 1 },
                  }}
                  sx={{ width: 130 }}
                />
              </Box>
            )}
          </Box>
        )}
      </CardContent>

      <Dialog open={showTrackResetDialog} onClose={() => setShowTrackResetDialog(false)}>
        <DialogTitle>{t('threeDVisualization.trackChangedSegmentsResetTitle')}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2">
            {t('threeDVisualization.trackChangedSegmentsResetBody')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowTrackResetDialog(false)}>
            {t('threeDVisualization.trackChangedSegmentsResetClose')}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  )
}
