import { useState } from 'react'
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
  /** Optional: show as icon button or text button */
  variant?: 'icon' | 'button'
}

export function LayoutHelp({ variant = 'icon' }: LayoutHelpProps) {
  const [open, setOpen] = useState(false)
  const [activeStep, setActiveStep] = useState(0)

  const handleOpen = () => setOpen(true)
  const handleClose = () => setOpen(false)

  const steps = [
    {
      label: 'Open Layout Menu',
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Click the <strong>Rerun logo</strong> in the top-left corner of the visualization panel.
          </Typography>
          <Paper sx={{ p: 2, bgcolor: 'grey.800' }}>
            <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
              💡 The menu icon is located at the very top-left of the Rerun viewer
            </Typography>
          </Paper>
        </>
      ),
    },
    {
      label: 'Save Current Layout',
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            To save your current panel arrangement:
          </Typography>
          <Box component="ol" sx={{ pl: 2, '& li': { mb: 1 } }}>
            <li>
              <Typography variant="body2">
                Arrange panels as you prefer (drag borders to resize, use panel controls to
                split/merge)
              </Typography>
            </li>
            <li>
              <Typography variant="body2">
                Click <strong>Rerun logo → "Save blueprint..."</strong>
              </Typography>
            </li>
            <li>
              <Typography variant="body2">
                The <code>.rbl</code> file will be saved to your browser's download location
              </Typography>
            </li>
          </Box>
          <Paper sx={{ p: 1.5, bgcolor: 'success.900', mt: 2 }}>
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FileDownloadIcon fontSize="small" color="success" />
              <strong>Tip:</strong> Name your layout descriptively (e.g., "dashboard_view.rbl")
            </Typography>
          </Paper>
        </>
      ),
    },
    {
      label: 'Load a Layout',
      description: (
        <>
          <Typography variant="body2" sx={{ mb: 2 }}>
            To load a saved layout:
          </Typography>
          <Box component="ol" sx={{ pl: 2, '& li': { mb: 1 } }}>
            <li>
              <Typography variant="body2">
                Click <strong>Rerun logo → "Open file..."</strong>
              </Typography>
            </li>
            <li>
              <Typography variant="body2">
                Navigate to your browser's download location to select the <code>.rbl</code> file
              </Typography>
            </li>
            <li>
              <Typography variant="body2">
                Select the <code>.rbl</code> file you want to load
              </Typography>
            </li>
            <li>
              <Typography variant="body2">The layout will be applied immediately!</Typography>
            </li>
          </Box>
          <Paper sx={{ p: 1.5, bgcolor: 'info.900', mt: 2 }}>
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FileUploadIcon fontSize="small" color="info" />
              <strong>Available layouts:</strong> layout.rbl (default), and any custom layouts you
              or your team saved
            </Typography>
          </Paper>
        </>
      ),
    },
  ]

  return (
    <>
      {variant === 'icon' ? (
        <Tooltip title="Layout Help">
          <IconButton onClick={handleOpen} size="small" sx={{ color: 'text.secondary' }}>
            <HelpOutlineIcon />
          </IconButton>
        </Tooltip>
      ) : (
        <Button onClick={handleOpen} startIcon={<HelpOutlineIcon />} size="small">
          Layout Help
        </Button>
      )}

      <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <GridViewIcon />
          Layout Management Guide
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Customize your visualization layout by saving and loading different panel arrangements.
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
                Previous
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
                Next
              </Button>
            )}
            <Button onClick={handleClose} variant="outlined" size="small">
              Close
            </Button>
          </Box>
        </DialogActions>
      </Dialog>
    </>
  )
}
