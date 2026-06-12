import type { ReactNode } from 'react'
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Typography,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { useTranslation } from 'react-i18next'

type ButtonColor = 'inherit' | 'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  children: ReactNode

  onConfirm?: () => void
  confirmLabel?: ReactNode
  confirmColor?: ButtonColor
  confirmDisabled?: boolean
  cancelLabel?: ReactNode
  cancelDisabled?: boolean

  hideConfirm?: boolean
  hideCancel?: boolean
  hideCloseButton?: boolean
  loading?: boolean

  actions?: ReactNode

  maxWidth?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  fullWidth?: boolean
  disableBackdropClose?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  onConfirm,
  confirmLabel,
  confirmColor = 'primary',
  confirmDisabled = false,
  cancelLabel,
  cancelDisabled = false,
  hideConfirm = false,
  hideCancel = false,
  hideCloseButton = false,
  loading = false,
  actions,
  maxWidth = 'sm',
  fullWidth = true,
  disableBackdropClose = false,
}: ModalProps) {
  const { t } = useTranslation()

  const handleClose = (_event: object, reason: 'backdropClick' | 'escapeKeyDown') => {
    if (disableBackdropClose && reason === 'backdropClick') return
    onClose()
  }

  const hasHeader = Boolean(title || subtitle)

  let actionsNode: ReactNode = null
  if (actions !== undefined) {
    actionsNode = actions
  } else if (!hideCancel || !hideConfirm) {
    actionsNode = (
      <>
        {!hideCancel && (
          <Button onClick={onClose} disabled={loading || cancelDisabled} variant="outlined">
            {cancelLabel ?? t('modal.cancel')}
          </Button>
        )}
        {!hideConfirm && (
          <Button
            onClick={onConfirm}
            disabled={loading || confirmDisabled || !onConfirm}
            variant="contained"
            color={confirmColor}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {confirmLabel ?? t('modal.confirm')}
          </Button>
        )}
      </>
    )
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth={fullWidth}
      maxWidth={maxWidth}
      slotProps={{ paper: { sx: { borderRadius: 2 } } }}
    >
      {hasHeader && (
        <DialogTitle
          sx={{
            px: 3,
            pt: 2.5,
            pb: subtitle ? 2 : 2.5,
            pr: hideCloseButton ? 3 : 7,
          }}
        >
          {title && (
            <Typography variant="h6" component="div" sx={{ color: 'text.primary' }}>
              {title}
            </Typography>
          )}
          {subtitle && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
              {subtitle}
            </Typography>
          )}
        </DialogTitle>
      )}

      {!hideCloseButton && (
        <IconButton
          onClick={onClose}
          disabled={loading}
          aria-label={t('modal.close')}
          size="small"
          sx={{
            position: 'absolute',
            right: 12,
            top: 12,
            color: 'text.secondary',
          }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      )}

      {hasHeader && <Divider />}

      <DialogContent sx={{ px: 3, py: 2.5 }}>
        <Box>{children}</Box>
      </DialogContent>

      {actionsNode && (
        <>
          <Divider />
          <DialogActions sx={{ px: 3, py: 2 }}>{actionsNode}</DialogActions>
        </>
      )}
    </Dialog>
  )
}
