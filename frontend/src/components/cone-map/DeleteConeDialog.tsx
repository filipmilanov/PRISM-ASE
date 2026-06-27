import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import FormControlLabel from '@mui/material/FormControlLabel'
import Checkbox from '@mui/material/Checkbox'
import Button from '@mui/material/Button'
import { useTranslation } from 'react-i18next'

interface DeleteConeDialogProps {
  open: boolean
  skipFutureConfirm: boolean
  onSkipChange: (checked: boolean) => void
  onClose: () => void
  onConfirm: () => void
}

export function DeleteConeDialog({
  open,
  skipFutureConfirm,
  onSkipChange,
  onClose,
  onConfirm,
}: DeleteConeDialogProps) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>{t('coneMap.deleteDialog.title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('coneMap.deleteDialog.description')}</DialogContentText>
        <FormControlLabel
          control={
            <Checkbox
              checked={skipFutureConfirm}
              onChange={(e) => onSkipChange(e.target.checked)}
            />
          }
          label={t('coneMap.deleteDialog.doNotAskAgain')}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('coneMap.deleteDialog.cancel')}</Button>
        <Button color="error" variant="contained" onClick={onConfirm}>
          {t('coneMap.deleteDialog.confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
