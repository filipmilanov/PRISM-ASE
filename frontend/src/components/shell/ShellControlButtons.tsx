import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Tooltip from '@mui/material/Tooltip'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import ReportProblemIcon from '@mui/icons-material/ReportProblem'
import { useZenohSession } from '../../context/useZenohSession'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import {
  getSafetyStop,
  resetSimulation,
  setSafetyStop,
  subscribeSafetyStopState,
} from '../../lib/simControl'
import { createSubscriptionScope } from '../../lib/zenoh-subscription'
import styles from './ShellControlButtons.module.css'

const RESET_CONFIRM_MS = 3000

type SafetyStopSnapshot = {
  engaged: boolean
  session: Session
  keyExpr: string
}

export const ShellControlButtons = memo(function ShellControlButtons() {
  const { t } = useTranslation()
  const { contract, controlSession, controlStatus, incrementResetGeneration } =
    useZenohSession()
  const keyExprs = useMemo(() => contractKeyExprs(contract), [contract])
  const connected = controlStatus === 'connected' && Boolean(controlSession)

  const [safetySnapshot, setSafetySnapshot] = useState<SafetyStopSnapshot | null>(null)
  const safetyStateAvailable = connected && Boolean(keyExprs?.getSafetyStop)
  const displayedSafetyEngaged =
    safetyStateAvailable &&
    safetySnapshot?.session === controlSession &&
    safetySnapshot.keyExpr === keyExprs?.getSafetyStop
      ? safetySnapshot.engaged
      : null
  const safetyStateKnownRef = useRef(false)
  const safetyEngagedRef = useRef(displayedSafetyEngaged)
  useEffect(() => {
    safetyEngagedRef.current = displayedSafetyEngaged
  }, [displayedSafetyEngaged])
  const safetyInFlightRef = useRef(false)
  const [pendingSafetyEngage, setPendingSafetyEngage] = useState<boolean | null>(null)
  const pendingSafetyEngageRef = useRef(pendingSafetyEngage)
  useEffect(() => {
    pendingSafetyEngageRef.current = pendingSafetyEngage
  }, [pendingSafetyEngage])

  const [resetBusy, setResetBusy] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showResetArmed = resetArmed && connected

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!controlSession || !keyExprs?.getSafetyStop || controlStatus !== 'connected') {
      return
    }

    let cancelled = false
    const getSafetyStopKeyExpr = keyExprs.getSafetyStop

    void getSafetyStop(controlSession, getSafetyStopKeyExpr)
      .then((response) => {
        if (cancelled) return
        if (!response.successful) {
          throw new Error(response.reason)
        }
        safetyStateKnownRef.current = true
        setSafetySnapshot({
          engaged: response.engaged,
          session: controlSession,
          keyExpr: getSafetyStopKeyExpr,
        })
      })
      .catch(() => {
        if (cancelled) return
        if (!safetyStateKnownRef.current) {
          setSafetySnapshot(null)
        }
      })

    if (!keyExprs.safetyStopState) {
      return () => {
        cancelled = true
      }
    }

    const scope = createSubscriptionScope(controlSession, 'shell-safety-stop-state')

    void subscribeSafetyStopState(scope, keyExprs.safetyStopState, (state) => {
      if (cancelled) return
      safetyStateKnownRef.current = true
      setSafetySnapshot({
        engaged: state.engaged,
        session: controlSession,
        keyExpr: getSafetyStopKeyExpr,
      })
      if (pendingSafetyEngageRef.current === state.engaged) {
        pendingSafetyEngageRef.current = null
        setPendingSafetyEngage(null)
        safetyInFlightRef.current = false
      }
    }).catch(() => {
      if (cancelled) return
      if (!safetyStateKnownRef.current) {
        setSafetySnapshot(null)
      }
    })

    return () => {
      cancelled = true
      scope.deactivate()
    }
  }, [controlSession, keyExprs, controlStatus])

  const handleSafetyToggle = useCallback(() => {
    if (
      !controlSession ||
      !keyExprs?.getSafetyStop ||
      !keyExprs?.setSafetyStop ||
      !connected ||
      safetyInFlightRef.current ||
      displayedSafetyEngaged === null
    )
      return

    safetyInFlightRef.current = true
    const getSafetyStopKeyExpr = keyExprs.getSafetyStop
    const setSafetyStopKeyExpr = keyExprs.setSafetyStop
    const previous = displayedSafetyEngaged
    const next = !previous
    pendingSafetyEngageRef.current = next
    setPendingSafetyEngage(next)

    void setSafetyStop(controlSession, setSafetyStopKeyExpr, next)
      .then((response) => {
        if (!response.successful) {
          throw new Error(response.reason)
        }
        safetyStateKnownRef.current = true
        setSafetySnapshot({
          engaged: response.engaged,
          session: controlSession,
          keyExpr: getSafetyStopKeyExpr,
        })
        pendingSafetyEngageRef.current = null
        setPendingSafetyEngage(null)
        safetyInFlightRef.current = false
      })
      .catch(() => {
        setSafetySnapshot({
          engaged: previous,
          session: controlSession,
          keyExpr: getSafetyStopKeyExpr,
        })
        pendingSafetyEngageRef.current = null
        setPendingSafetyEngage(null)
        safetyInFlightRef.current = false
      })
  }, [controlSession, keyExprs, connected, displayedSafetyEngaged])

  const handleResetClick = useCallback(() => {
    if (!controlSession || !keyExprs || !connected || resetBusy) return

    if (!showResetArmed) {
      setResetArmed(true)
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null
        setResetArmed(false)
      }, RESET_CONFIRM_MS)
      return
    }

    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
    setResetArmed(false)
    setResetBusy(true)
    void resetSimulation(controlSession, keyExprs.resetSimulation).finally(() => {
      setResetBusy(false)
      incrementResetGeneration()
    })
  }, [controlSession, keyExprs, connected, resetBusy, showResetArmed, incrementResetGeneration])

  if (!keyExprs) return null

  const safetyDisabled =
    !connected ||
    resetBusy ||
    !keyExprs.setSafetyStop ||
    displayedSafetyEngaged === null ||
    pendingSafetyEngage !== null
  const resetDisabled = !connected || resetBusy
  const safetyLabel =
    displayedSafetyEngaged === null
      ? t('simControl.safetyStopStateUnknown')
      : displayedSafetyEngaged
        ? t('simControl.disengageSafetyStop')
        : t('simControl.engageSafetyStop')
  const safetyButtonClassName = [
    styles.controlButton,
    displayedSafetyEngaged === null
      ? styles.safetyButtonUnknown
      : displayedSafetyEngaged
        ? styles.safetyButtonDisengageAction
        : styles.safetyButtonEngageAction,
  ].join(' ')
  const resetLabel = showResetArmed ? t('simControl.confirmReset') : t('simControl.reset')
  const resetButtonClassName = [
    styles.controlButton,
    styles.resetButton,
    showResetArmed ? styles.resetButtonArmed : '',
  ].join(' ')

  return (
    <>
      <Tooltip title={safetyLabel}>
        <span>
          <Button
            variant="outlined"
            size="small"
            className={safetyButtonClassName}
            onClick={handleSafetyToggle}
            disabled={safetyDisabled}
            aria-label={safetyLabel}
            startIcon={<ReportProblemIcon fontSize="small" />}
          >
            {safetyLabel}
          </Button>
        </span>
      </Tooltip>

      <Tooltip title={resetLabel}>
        <span>
          <Button
            variant="outlined"
            size="small"
            className={resetButtonClassName}
            onClick={handleResetClick}
            disabled={resetDisabled}
            aria-label={resetLabel}
            startIcon={
              resetBusy ? (
                <CircularProgress size={18} color="inherit" />
              ) : (
                <RestartAltIcon fontSize="small" />
              )
            }
          >
            {resetLabel}
          </Button>
        </span>
      </Tooltip>
    </>
  )
})
