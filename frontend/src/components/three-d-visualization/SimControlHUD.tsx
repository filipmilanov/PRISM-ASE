import { useState, useRef, useCallback, useEffect, useLayoutEffect, memo } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CircularProgress from '@mui/material/CircularProgress'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { pauseSimulation, resetSimulation } from '../../lib/simControl'
import { useZenohSession, useSimStatus } from '../../context/useZenohSession'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import { hudIconButtonSx } from './hudStyles'

const RESET_CONFIRM_MS = 3000

/**
 * Compact play/pause + restart buttons rendered as a HUD overlay in the
 * bottom-left corner of the 3D view.
 *
 * Play/pause uses optimistic state: the icon flips immediately on click and
 * reverts on RPC failure. A synchronous ref (not React state) blocks a second
 * RPC until the first completes, preventing double-send on rapid clicks.
 *
 * Reset requires a two-step click: first click arms (button turns red),
 * second click within 3 s confirms.
 *
 * Space bar toggles play/pause; ignored when focus is inside a text input.
 */
interface SimControlHUDProps {
  /** Called synchronously when the user confirms a reset (second click). */
  onSimulationReset?: () => void
}

export const SimControlHUD = memo(function SimControlHUD({
  onSimulationReset,
}: SimControlHUDProps) {
  const { t } = useTranslation()
  const { contract, status, controlSession, controlStatus } = useZenohSession()
  const simStatus = useSimStatus()

  const connected = status === 'connected' && controlStatus === 'connected'
  const paused = simStatus?.paused ?? true

  // Refs so stable callbacks always read the current value without
  // being re-created on every render.
  const pausedRef = useRef(paused)
  const connectedRef = useRef(connected)
  useLayoutEffect(() => {
    pausedRef.current = paused
    connectedRef.current = connected
  }, [paused, connected])

  const keyExprs = contractKeyExprs(contract)

  // Optimistic display state for play/pause. Set on click; never explicitly
  // cleared — displayPaused falls back to server paused when optimisticPaused
  // is null, and the next toggle always computes the correct target from the
  // currently displayed value, so a stale optimisticPaused is harmless.
  const [optimisticPaused, setOptimisticPaused] = useState<boolean | null>(null)
  const optimisticPausedRef = useRef<boolean | null>(null)
  useLayoutEffect(() => {
    optimisticPausedRef.current = optimisticPaused
  }, [optimisticPaused])
  const displayPaused = optimisticPaused ?? paused

  // Synchronous in-flight guard — prevents a second pauseSimulation RPC from
  // firing before the first completes.
  const pauseInFlightRef = useRef(false)

  // Reset button state (non-optimistic: keep spinner until the RPC resolves).
  const [resetBusy, setResetBusy] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Reset arm is only meaningful while connected. Deriving a display-only
  // flag avoids the need for an effect that calls setState on disconnect.
  const showArmed = resetArmed && connected

  // Optimistic value is cleared on RPC failure via .catch().  No need to
  // clear it when the server confirms — the display derivation
  // (optimisticPaused ?? paused) already produces the correct icon, and a
  // stale optimistic value is overwritten on the next user click.

  const clearResetArm = useCallback(() => {
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
    setResetArmed(false)
  }, [])

  // Clear the reset-arm timer on unmount.
  useEffect(() => {
    return () => clearResetArm()
  }, [clearResetArm])

  // Disarm reset on disconnect.
  useEffect(() => {
    if (!connected) {
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current)
        resetTimerRef.current = null
      }
      const raf = requestAnimationFrame(() => setResetArmed(false))
      return () => cancelAnimationFrame(raf)
    }
  }, [connected])

  const handlePauseToggle = useCallback(() => {
    if (!controlSession || !keyExprs || !connectedRef.current || pauseInFlightRef.current) return
    pauseInFlightRef.current = true
    // Base nextPaused on the displayed state (optimistic if pending, server
    // otherwise) so rapid clicks always toggle correctly.
    const nextPaused = !(optimisticPausedRef.current ?? pausedRef.current)
    setOptimisticPaused(nextPaused)

    void pauseSimulation(controlSession!, keyExprs.pauseSimulation, nextPaused)
      .catch(() => {
        // RPC failed — revert the optimistic flip so the icon shows server truth.
        setOptimisticPaused(null)
      })
      .finally(() => {
        pauseInFlightRef.current = false
      })
  }, [controlSession, keyExprs])

  const handleResetClick = useCallback(() => {
    if (!controlSession || !keyExprs || !connected) return

    if (!showArmed) {
      setResetArmed(true)
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null
        setResetArmed(false)
      }, RESET_CONFIRM_MS)
      return
    }

    // Armed + clicked → confirm reset.
    clearResetArm()
    onSimulationReset?.()
    setResetBusy(true)
    void resetSimulation(controlSession!, keyExprs.resetSimulation).finally(() =>
      setResetBusy(false),
    )
  }, [controlSession, keyExprs, connected, showArmed, onSimulationReset, clearResetArm])

  // Space bar → play/pause. Skipped when focus is inside any text-entry element.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      const target = e.target as HTMLElement
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target.isContentEditable
      )
        return
      e.preventDefault()
      handlePauseToggle()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handlePauseToggle])

  if (!keyExprs) return null

  const pauseDisabled = !connected || resetBusy
  const resetDisabled = !connected || resetBusy

  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: 'var(--prism-overlay-panel-gap)',
        left: 'var(--prism-overlay-panel-gap)',
        zIndex: 'var(--prism-overlay-panel-z-index)',
        display: 'flex',
        gap: 0.5,
      }}
    >
      <Tooltip
        title={displayPaused ? t('simControl.resume') : t('simControl.pause')}
        placement="top"
      >
        <span>
          <IconButton
            onClick={handlePauseToggle}
            disabled={pauseDisabled}
            size="medium"
            sx={{
              ...hudIconButtonSx,
              ...(displayPaused && !pauseDisabled
                ? {
                    color: 'success.main',
                    '&:hover': { color: 'success.light', bgcolor: 'rgba(50,50,50,0.85)' },
                  }
                : {}),
            }}
          >
            {displayPaused ? <PlayArrowIcon /> : <PauseIcon />}
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip
        title={showArmed ? t('simControl.confirmReset') : t('simControl.reset')}
        placement="top"
      >
        <span>
          <IconButton
            onClick={handleResetClick}
            disabled={resetDisabled}
            size="medium"
            sx={{
              ...hudIconButtonSx,
              ...(showArmed
                ? {
                    color: 'error.main',
                    bgcolor: 'rgba(160,30,30,0.35)',
                    '&:hover': { bgcolor: 'rgba(200,40,40,0.5)', color: 'error.light' },
                  }
                : {}),
            }}
          >
            {resetBusy ? <CircularProgress size={20} color="inherit" /> : <RestartAltIcon />}
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  )
})
