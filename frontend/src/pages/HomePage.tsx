import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Paper from '@mui/material/Paper'
import { useTranslation } from 'react-i18next'

export default function HomePage() {
  const { t } = useTranslation()

  return (
    <Box sx={{ py: { xs: 3, md: 6 } }}>
      <Container maxWidth="md">
        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, md: 5 },
            borderRadius: 3,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.2 }}>
              {t('homePage.overline')}
            </Typography>

            <Typography variant="h3" sx={{ color: 'text.primary', fontWeight: 600 }}>
              {t('homePage.title')}
              <Box
                sx={{
                  color: (t) => t.palette.primary.main,
                }}
              >
                PRISM
              </Box>
            </Typography>

            <Typography variant="subtitle1" sx={{ color: 'text.secondary', maxWidth: 620 }}>
              {t('homePage.subtitle')}
            </Typography>
          </Box>
        </Paper>
      </Container>
    </Box>
  )
}
