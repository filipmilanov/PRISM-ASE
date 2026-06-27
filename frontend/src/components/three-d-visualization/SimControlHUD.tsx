import { useState, useRef, useCallback, useEffect, useLayoutEffect, memo } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { pauseSimulation } from '../../lib/simControl'
import { useZenohSession, useSimStatus } from '../../context/useZenohSession'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import { hudIconButtonSx } from './hudStyles'

/**
 * Compact play/pause button rendered as a HUD overlay in the bottom-left
 * corner of the 3D view.
 *
 * Play/pause uses optimistic state: the icon flips immediately on click and
 * is cleared once the Zenoh subscription confirms the new server state.
 * This eliminates the flash-back twitch caused by the RPC→subscription gap.
 * A synchronous ref (not React state) blocks a second RPC until the first
 * completes, preventing double-send on rapid clicks or space-bar repeats.
 *
 * Space bar toggles play/pause; ignored when focus is inside a text input.
 */
export const SimControlHUD = memo(function SimControlHUD() {
  const { t } = useTranslation()
  const { session, contract, status } = useZenohSession()
  const simStatus = useSimStatus()

  const connected = status === 'connected'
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

  // Optimistic display state for play/pause. Set on click, cleared once the
  // subscription confirms paused === optimisticPaused.
  const [optimisticPaused, setOptimisticPaused] = useState<boolean | null>(null)
  // Ref mirror so handlePauseToggle can read the latest optimistic value
  // synchronously (React state is async and would still show the old value
  // on a fast second click).
  const optimisticPausedRef = useRef<boolean | null>(null)
  useLayoutEffect(() => {
    optimisticPausedRef.current = optimisticPaused
  }, [optimisticPaused])
  const displayPaused = optimisticPaused ?? paused

  // Synchronous in-flight guard — prevents a second pauseSimulation RPC from
  // firing before the first completes. Using a ref avoids the React-render
  // delay that would let a fast double-press slip through with useState.
  const pauseInFlightRef = useRef(false)

  // Once the server subscription confirms the new state, drop the optimistic value.
  useEffect(() => {
    if (optimisticPaused !== null && paused === optimisticPaused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOptimisticPaused(null)
    }
  }, [paused, optimisticPaused])

  const handlePauseToggle = useCallback(() => {
    if (!session || !keyExprs || !connectedRef.current || pauseInFlightRef.current) return
    pauseInFlightRef.current = true
    // Base nextPaused on the displayed state (optimistic if pending, server
    // otherwise) so rapid clicks always toggle correctly even when the
    // subscription hasn't confirmed the previous command yet.
    const nextPaused = !(optimisticPausedRef.current ?? pausedRef.current)
    setOptimisticPaused(nextPaused)

    void pauseSimulation(session, keyExprs.pauseSimulation, nextPaused)
      .catch(() => {
        // RPC failed — revert the optimistic flip so the icon shows server truth.
        setOptimisticPaused(null)
      })
      .finally(() => {
        pauseInFlightRef.current = false
      })
  }, [session, keyExprs])

  // Space bar → play/pause. Skipped when focus is inside any text-entry element.
  // handlePauseToggle self-guards via pauseInFlightRef, so no extra check needed here.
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

  const pauseDisabled = !connected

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
    </Box>
  )
})
