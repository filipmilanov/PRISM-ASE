import { memo } from 'react'
import { Snackbar, Alert as MuiAlert, AlertTitle } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { TOAST_DEFAULT_DURATION_MS } from '../../constants'

type Severity = 'error' | 'warning' | 'info' | 'success'

interface ToastProps {
  open: boolean
  severity: Severity
  message: string
  title?: string
  onClose: () => void
  autoHideDuration?: number
}

export const Toast = memo(function Toast({
  open,
  severity,
  message,
  title,
  onClose,
  autoHideDuration = TOAST_DEFAULT_DURATION_MS,
}: ToastProps) {
  const { t } = useTranslation()
  return (
    <Snackbar
      open={open}
      autoHideDuration={autoHideDuration}
      onClose={onClose}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
    >
      <MuiAlert severity={severity} onClose={onClose} variant="filled">
        <AlertTitle>{title ?? t(`toast.severity.${severity}`)}</AlertTitle>
        {message}
      </MuiAlert>
    </Snackbar>
  )
})
