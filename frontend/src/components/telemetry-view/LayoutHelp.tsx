import { useState } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Stepper from '@mui/material/Stepper'
import Step from '@mui/material/Step'
import StepLabel from '@mui/material/StepLabel'
import StepContent from '@mui/material/StepContent'
import Paper from '@mui/material/Paper'
import Tooltip from '@mui/material/Tooltip'
import HelpOutlineIcon from '@mui/icons-material/HelpOutlineOutlined'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import FileUploadIcon from '@mui/icons-material/FileUpload'
import GridViewIcon from '@mui/icons-material/GridView'

interface LayoutHelpProps {
  variant?: 'icon' | 'button'
}

export function LayoutHelp({ variant = 'icon' }: LayoutHelpProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [activeStep, setActiveStep] = useState(0)

  const handleOpen = () => setOpen(true)
  const handleClose = () => setOpen(false)

  const steps = [
    {
      label: t('layoutHelp.openLayoutMenu'),
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            <Trans i18nKey="layoutHelp.openLayoutMenuDesc">
              Click the <strong>Rerun logo</strong> in the top-left corner of the visualization
              panel.
            </Trans>
          </Typography>
          <Paper sx={{ p: 2, bgcolor: 'grey.800' }}>
            <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
              💡 {t('layoutHelp.openLayoutMenuTip')}
            </Typography>
          </Paper>
        </>
      ),
    },
    {
      label: t('layoutHelp.saveCurrentLayout'),
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t('layoutHelp.saveDescLead')}
          </Typography>
          <Box component="ol" sx={{ pl: 2, '& li': { mb: 1 } }}>
            <li>
              <Typography variant="body2">{t('layoutHelp.saveStep1')}</Typography>
            </li>
            <li>
              <Typography variant="body2">
                <Trans i18nKey="layoutHelp.saveStep2">
                  Click <strong>Rerun logo → &quot;Save blueprint...&quot;</strong>
                </Trans>
              </Typography>
            </li>
            <li>
              <Typography variant="body2">{t('layoutHelp.saveStep3')}</Typography>
            </li>
          </Box>
          <Paper sx={{ p: 1.5, bgcolor: 'success.900', mt: 2 }}>
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FileDownloadIcon fontSize="small" color="success" />
              <strong>{t('layoutHelp.saveTipLabel')}</strong>{' '}
              {t('layoutHelp.saveTipText')}
            </Typography>
          </Paper>
        </>
      ),
    },
    {
      label: t('layoutHelp.loadLayout'),
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t('layoutHelp.loadDescLead')}
          </Typography>
          <Box component="ol" sx={{ pl: 2, '& li': { mb: 1 } }}>
            <li>
              <Typography variant="body2">
                <Trans i18nKey="layoutHelp.loadStep1">
                  Click <strong>Rerun logo → &quot;Open file...&quot;</strong>
                </Trans>
              </Typography>
            </li>
            <li>
              <Typography variant="body2">{t('layoutHelp.loadStep2')}</Typography>
            </li>
            <li>
              <Typography variant="body2">{t('layoutHelp.loadStep3')}</Typography>
            </li>
            <li>
              <Typography variant="body2">{t('layoutHelp.loadStep4')}</Typography>
            </li>
          </Box>
          <Paper sx={{ p: 1.5, bgcolor: 'info.900', mt: 2 }}>
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FileUploadIcon fontSize="small" color="info" />
              <strong>{t('layoutHelp.loadTipLabel')}</strong>{' '}
              {t('layoutHelp.loadTipText')}
            </Typography>
          </Paper>
        </>
      ),
    },
  ]

  return (
    <>
      {variant === 'icon' ? (
        <Tooltip title={t('layoutHelp.layoutHelp')}>
          <IconButton onClick={handleOpen} size="small" sx={{ color: 'text.secondary' }}>
            <HelpOutlineIcon />
          </IconButton>
        </Tooltip>
      ) : (
        <Button onClick={handleOpen} startIcon={<HelpOutlineIcon />} size="small">
          {t('layoutHelp.layoutHelp')}
        </Button>
      )}

      <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <GridViewIcon />
          {t('layoutHelp.layoutManagementGuide')}
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t('layoutHelp.guideDescription')}
          </Typography>

          <Stepper activeStep={activeStep} orientation="vertical">
            {steps.map((step, index) => (
              <Step key={step.label}>
                <StepLabel
                  onClick={() => setActiveStep(index)}
                  sx={{ cursor: 'pointer', '&:hover': { opacity: 0.8 } }}
                >
                  {step.label}
                </StepLabel>
                <StepContent>{step.description}</StepContent>
              </Step>
            ))}
          </Stepper>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3, py: 2 }}>
          <Box>
            {activeStep > 0 && (
              <Button onClick={() => setActiveStep((step) => step - 1)} size="small">
                {t('layoutHelp.previous')}
              </Button>
            )}
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            {activeStep < steps.length - 1 && (
              <Button
                onClick={() => setActiveStep((step) => step + 1)}
                variant="contained"
                size="small"
              >
                {t('layoutHelp.next')}
              </Button>
            )}
            <Button onClick={handleClose} variant="outlined" size="small">
              {t('layoutHelp.close')}
            </Button>
          </Box>
        </DialogActions>
      </Dialog>
    </>
  )
}
