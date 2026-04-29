import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Paper from '@mui/material/Paper'

export default function HomePage() {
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
              Welcome
            </Typography>

            <Typography variant="h3" sx={{ color: 'text.primary', fontWeight: 600 }}>
              Welcome to
              <Box
                sx={{
                  color: (t) => t.palette.primary.main,
                }}
              >
                PRISM
              </Box>
            </Typography>

            <Typography variant="subtitle1" sx={{ color: 'text.secondary', maxWidth: 620 }}>
              PRISM is a web-based configuration and visualization system for the TU Wien Racing
              driverless car, designed to let trackside operators view, edit, validate, and deploy
              autonomous-driving configuration data from a tablet or laptop browser.
            </Typography>
          </Box>
        </Paper>
      </Container>
    </Box>
  )
}
