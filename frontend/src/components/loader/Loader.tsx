import { Box, CircularProgress } from '@mui/material'
import { useTranslation } from 'react-i18next'

interface LoaderProps {
  size?: number | string
  'aria-label'?: string
}

export function Loader({ size = 40, 'aria-label': ariaLabel }: LoaderProps) {
  const { t } = useTranslation()
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', p: 2 }}>
      <CircularProgress size={size} aria-label={ariaLabel ?? t('loader.ariaLabel')} />
    </Box>
  )
}
