import { createRoot } from 'react-dom/client'
import './i18n'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import theme from './theme.ts'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { BrowserRouter, Routes, Route, Link, Outlet, Navigate } from 'react-router-dom'
import { useState } from 'react'

import HubIcon from '@mui/icons-material/Hub'
import TimelineIcon from '@mui/icons-material/Timeline'
import MenuIcon from '@mui/icons-material/Menu'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import Box from '@mui/material/Box'
import Drawer from '@mui/material/Drawer'
import AppBar from '@mui/material/AppBar'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import ListItemIcon from '@mui/material/ListItemIcon'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'

import HomePage from './pages/HomePage.tsx'
import TelemetryView from './components/telemetry-view/TelemetryView.tsx'
import { ZenohBrowserConnectionPrototype } from './components/ZenohBrowserConnectionPrototype'
import { LanguageSelector } from './components/language-selector/LanguageSelector'
import { useLocation } from 'react-router-dom'

const drawerWidth = 220
const drawerWidthCollapsed = 64

export function Shell() {
  const location = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerHovered, setDrawerHovered] = useState(false)

  const isExpanded = drawerOpen || drawerHovered

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar
        position="fixed"
        sx={{
          zIndex: (t) => t.zIndex.drawer + 1,
          marginBottom: '10px',
        }}
      >
        <Toolbar>
          <IconButton
            color="inherit"
            onClick={() => setDrawerOpen(!drawerOpen)}
            edge="start"
            sx={{ mr: 2 }}
          >
            {drawerOpen ? <ChevronLeftIcon /> : <MenuIcon />}
          </IconButton>
          <Typography variant="h5" noWrap component="div">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box
                component={Link}
                to="/home"
                sx={{
                  color: (t) => t.palette.primary.main,
                  textDecoration: 'none',
                  gap: 1,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <Box component="img" src="/prism.svg" alt="Prism" sx={{ width: 22, height: 22 }} />
                PRISM
              </Box>
            </Box>
          </Typography>
          <Box sx={{ ml: 'auto' }}>
            <LanguageSelector />
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        onMouseEnter={() => setDrawerHovered(true)}
        onMouseLeave={() => setDrawerHovered(false)}
        sx={{
          width: isExpanded ? drawerWidth : drawerWidthCollapsed,
          flexShrink: 0,
          transition: 'width 0.3s ease',
          '& .MuiDrawer-paper': {
            width: isExpanded ? drawerWidth : drawerWidthCollapsed,
            boxSizing: 'border-box',
            transition: 'width 0.3s ease',
            overflowX: 'hidden',
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          <List>
            <Tooltip title={!isExpanded ? 'Telemetry & Replay' : ''} placement="right">
              <ListItemButton
                component={Link}
                to="/telemetry"
                sx={{ color: (t) => t.palette.text.primary, justifyContent: isExpanded ? 'initial' : 'center' }}
              >
                <ListItemIcon sx={{ minWidth: isExpanded ? 40 : 'auto', justifyContent: 'center' }}>
                  <TimelineIcon />
                </ListItemIcon>
                {isExpanded && <ListItemText primary="Telemetry & Replay" />}
              </ListItemButton>
            </Tooltip>
            <Tooltip title={!isExpanded ? 'Zenoh Prototype' : ''} placement="right">
              <ListItemButton
                component={Link}
                to="/zenoh"
                sx={{ color: (t) => t.palette.text.primary, justifyContent: isExpanded ? 'initial' : 'center' }}
              >
                <ListItemIcon sx={{ minWidth: isExpanded ? 40 : 'auto', justifyContent: 'center' }}>
                  <HubIcon />
                </ListItemIcon>
                {isExpanded && <ListItemText primary="Zenoh Prototype" />}
              </ListItemButton>
            </Tooltip>
          </List>
        </Box>

        {isExpanded && (
          <Box sx={{ mt: 'auto', p: 2, display: 'flex', justifyContent: 'center' }}>
            <Typography variant="caption" color="text.secondary">
              Powered by{' '}
              <Box component="span" sx={{ color: (t) => t.palette.primary.main }}>
                PRISM
              </Box>
            </Typography>
          </Box>
        )}
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, p: 0 }}>
        <Toolbar />
        <Box
          sx={{ display: location.pathname === '/telemetry' ? 'block' : 'none', height: '100%' }}
        >
          <TelemetryView />
        </Box>
        {location.pathname !== '/telemetry' && <Outlet />}
      </Box>
    </Box>
  )
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Navigate to="/home" replace />} />
            <Route path="/home" element={<HomePage />} />
            <Route path="/telemetry" element={null} />
            <Route path="/zenoh" element={<ZenohBrowserConnectionPrototype />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </ErrorBoundary>,
)
