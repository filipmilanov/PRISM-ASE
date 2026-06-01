import { Html } from '@react-three/drei'
import CircularProgress from '@mui/material/CircularProgress'
import Box from '@mui/material/Box'

/** Centered spinner shown inside the Canvas while GLB models load. */
export function LoadingSpinner() {
  return (
    <Html center>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress size={40} sx={{ color: 'grey.500' }} />
      </Box>
    </Html>
  )
}
