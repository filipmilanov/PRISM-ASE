import { Box } from '@mui/material'
import { ZenohBrowserConnectionPrototype } from './components/ZenohBrowserConnectionPrototype'
import { LanguageSelector } from './components/language-selector/LanguageSelector'
import './App.css'

function App() {
  return (
    <>
      <Box sx={{ position: 'fixed', top: 16, right: 16, zIndex: 1300 }}>
        <LanguageSelector />
      </Box>
      <ZenohBrowserConnectionPrototype />
    </>
  )
}

export default App
