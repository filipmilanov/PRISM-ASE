import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n'

if (import.meta.env.DEV) {
  void (async () => {
    const [React, ReactDOM, axe] = await Promise.all([
      import('react'),
      import('react-dom'),
      import('@axe-core/react'),
    ])
    axe.default(React, ReactDOM, 1000)
  })()
}
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import theme from './theme.ts'
import './index.css'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { BrowserRouter, Routes, Route, Link, Outlet, Navigate } from 'react-router-dom'

import TuneIcon from '@mui/icons-material/Tune'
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
import Tooltip from '@mui/material/Tooltip'

import HomePage from './pages/HomePage.tsx'
import ParameterEditorPage from './pages/ParameterEditorPage.tsx'
import { LanguageSelector } from './components/language-selector/LanguageSelector'

const drawerWidthExpanded = 220
const drawerWidthCollapsed = 64
const SIDEBAR_COLLAPSED_KEY = 'prism.sidebarCollapsed'

export function Shell() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
  })

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  const drawerWidth = collapsed ? drawerWidthCollapsed : drawerWidthExpanded

  const widthTransition = (t: typeof theme) =>
    t.transitions.create('width', {
      easing: t.transitions.easing.sharp,
      duration: t.transitions.duration.shorter,
    })

  const navItem = (to: string, icon: ReactNode, label: string) => {
    const button = (
      <ListItemButton
        component={Link}
        to={to}
        sx={{
          color: (t) => t.palette.text.primary,
          justifyContent: collapsed ? 'center' : 'flex-start',
          px: 2.5,
        }}
      >
        <Box sx={{ mr: collapsed ? 0 : 1, display: 'flex' }}>{icon}</Box>
        {!collapsed && <ListItemText primary={label} />}
      </ListItemButton>
    )
    return collapsed ? (
      <Tooltip title={label} placement="right" key={to}>
        {button}
      </Tooltip>
    ) : (
      <Box key={to}>{button}</Box>
    )
  }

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
            edge="start"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            sx={{ mr: 2 }}
          >
            {collapsed ? <MenuIcon /> : <ChevronLeftIcon />}
          </IconButton>
          {/* Header */}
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
                  borderRadius: 1,
                  px: 0.5,
                  '&:focus-visible': {
                    outline: (t) => `2px solid ${t.palette.primary.main}`,
                    outlineOffset: 2,
                  },
                }}
              >
                <Box component="img" src="/prism.svg" alt="" sx={{ width: 22, height: 22 }} />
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
        slotProps={{ paper: { component: 'aside', 'aria-label': 'Sidebar' } }}
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          whiteSpace: 'nowrap',
          transition: widthTransition,
          '& .MuiDrawer-paper': {
            width: drawerWidth,
            boxSizing: 'border-box',
            overflowX: 'hidden',
            transition: widthTransition,
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          <List component="nav">{navItem('/parameters', <TuneIcon />, 'Parameter Editor')}</List>
        </Box>

        {!collapsed && (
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

      <Box component="main" sx={{ flexGrow: 1, p: 2, minWidth: 0 }}>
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
            <Route path="/parameters" element={<ParameterEditorPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </ErrorBoundary>,
)
