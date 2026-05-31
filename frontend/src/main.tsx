import { createRoot } from 'react-dom/client'
import './i18n'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import theme from './theme.ts'
import './index.css'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { BrowserRouter, Routes, Route, Link, Outlet, Navigate } from 'react-router-dom'

import * as React from 'react'
import MapIcon from '@mui/icons-material/Map'
import HubIcon from '@mui/icons-material/Hub'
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
import IconButton from '@mui/material/IconButton'

import HomePage from './pages/HomePage.tsx'
import { ZenohBrowserConnectionPrototype } from './components/ZenohBrowserConnectionPrototype'
import { LanguageSelector } from './components/language-selector/LanguageSelector'
import ConeMap from './pages/ConeMap.tsx'
import PageNotFound from './pages/PageNotFound.tsx'

const drawerWidth = 160

export function Shell() {
  const [drawerOpen, setDrawerOpen] = React.useState(true)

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
          {/* Header */}
          <IconButton
            edge="start"
            color="inherit"
            aria-label={drawerOpen ? 'collapse sidebar' : 'expand sidebar'}
            onClick={() => setDrawerOpen((v) => !v)}
            sx={{ mr: 1 }}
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
        variant="persistent"
        open={drawerOpen}
        sx={{
          width: drawerOpen ? drawerWidth : 0,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: drawerWidth,
            boxSizing: 'border-box',
            overflowX: 'hidden',
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          {/* Sidebar Tabs */}
          <List>
            <ListItemButton
              component={Link}
              to="/cone-map"
              sx={{ color: (t) => t.palette.text.primary }}
            >
              <MapIcon sx={{ marginRight: 1 }} />
              <ListItemText primary="Track Editor" />
            </ListItemButton>
            <ListItemButton
              component={Link}
              to="/zenoh"
              sx={{ color: (t) => t.palette.text.primary }}
            >
              <HubIcon sx={{ marginRight: 1 }} />
              <ListItemText primary="Zenoh Prototype" />
            </ListItemButton>
          </List>
        </Box>

        <Box sx={{ mt: 'auto', p: 2, display: 'flex', justifyContent: 'center' }}>
          {/* Sidebar footer */}
          <Typography variant="caption" color="text.secondary">
            Powered by{' '}
            <Box component="span" sx={{ color: (t) => t.palette.primary.main }}>
              PRISM
            </Box>
          </Typography>
        </Box>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, p: 2 }}>
        <Toolbar />
        <Outlet />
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
            <Route path="/zenoh" element={<ZenohBrowserConnectionPrototype />} />
            <Route path="/cone-map" element={<ConeMap />} />
            <Route path="*" element={<PageNotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </ErrorBoundary>,
)
