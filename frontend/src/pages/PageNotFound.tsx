import { Link as RouterLink } from 'react-router-dom'

import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'

export default function PageNotFound() {
    return (
        <Container maxWidth="md" sx={{ py: 8 }}>
            <Box
                sx={{
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    alignItems: 'center',
                }}
            >
                <Typography variant="h2" component="h1" sx={{ fontWeight: 700 }}>
                    <Box component="img" src="/404.svg" alt="Prism" sx={{ width: 250, height: 250 }} />
                </Typography>
                <Typography variant="h5" component="h2">
                    Page not found
                </Typography>
                <Typography color="text.secondary" sx={{ maxWidth: 520 }}>
                    The page you’re looking for doesn’t exist.
                </Typography>

                <Button
                    variant="contained"
                    component={RouterLink}
                    to="/home"
                    sx={{ mt: 1 }}
                >
                    Go to Home
                </Button>
            </Box>
        </Container>
    )
}

