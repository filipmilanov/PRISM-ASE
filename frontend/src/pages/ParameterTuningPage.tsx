import { Container, Typography, Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { ParameterPanel } from '../components/connection/ParameterPanel'
import { PARAMETER_GROUPS } from '../lib/parameterService'

function joinNatural(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

export function ParameterTuningPage() {
  const { t } = useTranslation()
  const categoriesText = joinNatural(PARAMETER_GROUPS.map((g) => g.label))

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 3 }}>
      <Container maxWidth="md">
        <Box sx={{ mb: 3 }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
            {t('parameterTuning.overline')}
          </Typography>
          <Typography variant="h3" gutterBottom sx={{ color: 'text.primary', fontWeight: 500 }}>
            {t('parameterTuning.heading')}
          </Typography>
          <Typography variant="subtitle1" sx={{ color: 'text.secondary', mb: 2 }}>
            {t('parameterTuning.subtitle', { categories: categoriesText })}
          </Typography>
        </Box>

        <ParameterPanel />

        <Box
          sx={{
            mt: 3,
            p: 2,
            bgcolor: 'rgba(255, 111, 0, 0.08)',
            borderRadius: 2,
            border: '1px solid',
            borderColor: 'rgba(255, 111, 0, 0.2)',
          }}
        >
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            <Box component="strong" sx={{ color: 'primary.main' }}>
              {t('parameterTuning.noteLabel')}
            </Box>{' '}
            {t('parameterTuning.noteText')}
          </Typography>
        </Box>
      </Container>
    </Box>
  )
}
