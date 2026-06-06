import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'

export interface RecordingGuard {
  isRecordingRef: React.MutableRefObject<boolean>
  stopRecordingRef: React.MutableRefObject<(() => void) | null>
  requestNavigate: (targetPath: string) => void
}

const RecordingGuardContext = createContext<RecordingGuard | null>(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useRecordingGuard(): RecordingGuard {
  const ctx = useContext(RecordingGuardContext)
  if (!ctx) {
    throw new Error('useRecordingGuard must be used within a RecordingGuardProvider')
  }
  return ctx
}

export function RecordingGuardProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isRecordingRef = useRef(false)
  const stopRecordingRef = useRef<(() => void) | null>(null)
  const [pendingPath, setPendingPath] = useState<string | null>(null)

  const requestNavigate = useCallback(
    (targetPath: string) => {
      // Only guard when leaving the telemetry page
      if (window.location.pathname === '/telemetry' && isRecordingRef.current) {
        setPendingPath(targetPath)
      } else {
        navigate(targetPath)
      }
    },
    [navigate],
  )

  const handleConfirm = useCallback(() => {
    if (pendingPath !== null) {
      stopRecordingRef.current?.()
      navigate(pendingPath)
      setPendingPath(null)
    }
  }, [navigate, pendingPath])

  const handleCancel = useCallback(() => {
    setPendingPath(null)
  }, [])

  return (
    <RecordingGuardContext.Provider value={{ isRecordingRef, stopRecordingRef, requestNavigate }}>
      {children}
      <Dialog open={pendingPath !== null} onClose={handleCancel}>
        <DialogTitle>{t('telemetryView.recordingActiveTitle')}</DialogTitle>
        <DialogContent>
          <Typography>{t('telemetryView.recordingActiveMessage')}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancel}>{t('telemetryView.stayOnPage')}</Button>
          <Button variant="contained" color="error" onClick={handleConfirm}>
            {t('telemetryView.stopRecordingAndLeave')}
          </Button>
        </DialogActions>
      </Dialog>
    </RecordingGuardContext.Provider>
  )
}
