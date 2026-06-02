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
import TuneIcon from '@mui/icons-material/Tune'
import ListAltIcon from '@mui/icons-material/ListAlt'
import ViewInArIcon from '@mui/icons-material/ViewInAr'
import Box from '@mui/material/Box'
import Drawer from '@mui/material/Drawer'
import AppBar from '@mui/material/AppBar'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import ListItemIcon from '@mui/material/ListItemIcon'
import Tooltip from '@mui/material/Tooltip'

import HomePage from './pages/HomePage.tsx'
import { ParameterTuningPage } from './pages/ParameterTuningPage.tsx'
import TelemetryView from './components/telemetry-view/TelemetryView.tsx'
import RosTopicsView from './components/ros-topics/RosTopicsView.tsx'
import { ThreeDVisualizationPage } from './components/three-d-visualization/index.ts'
import { ZenohBrowserConnectionPrototype } from './components/ZenohBrowserConnectionPrototype'
import { LanguageSelector } from './components/language-selector/LanguageSelector'
import { ZenohSessionProvider } from './context/ZenohSessionContext'
import { ParameterStateProvider } from './context/ParameterStateContext'
import { SimControlStateProvider } from './context/SimControlStateContext'
import { SegmentStateProvider } from './context/SegmentStateContext'
import { RecordingGuardProvider, useRecordingGuard } from './context/RecordingGuardContext'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'

const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

const drawerWidth = 260
const drawerWidthCollapsed = 64

export function Shell() {
  const { t } = useTranslation()
  const location = useLocation()
  const [drawerHovered, setDrawerHovered] = useState(false)
  const { requestNavigate } = useRecordingGuard()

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
          width: drawerHovered ? drawerWidth : drawerWidthCollapsed,
          flexShrink: 0,
          transition: 'width 0.3s ease',
          '& .MuiDrawer-paper': {
            width: drawerHovered ? drawerWidth : drawerWidthCollapsed,
            boxSizing: 'border-box',
            transition: 'width 0.3s ease',
            overflowX: 'hidden',
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          <List>
            <Tooltip title={!drawerHovered ? t('sidebar.connection') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/zenoh')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: drawerHovered ? 40 : 'auto', justifyContent: 'center' }}
                >
                  <HubIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.connection')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
            <Tooltip title={!drawerHovered ? t('sidebar.parameterTuning') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/parameters')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: drawerHovered ? 40 : 'auto', justifyContent: 'center' }}
                >
                  <TuneIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.parameterTuning')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
            <Tooltip title={!drawerHovered ? t('sidebar.rosTopics') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/topics')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: drawerHovered ? 40 : 'auto', justifyContent: 'center' }}
                >
                  <ListAltIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.rosTopics')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
            <Tooltip
              title={!drawerHovered ? t('sidebar.threeDVisualization') : ''}
              placement="right"
            >
              <ListItemButton
                onClick={() => requestNavigate('/three-d-visualization')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: drawerHovered ? 40 : 'auto', justifyContent: 'center' }}
                >
                  <ViewInArIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.threeDVisualization')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
            <Tooltip title={!drawerHovered ? t('sidebar.telemetry') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/telemetry')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: drawerHovered ? 40 : 'auto', justifyContent: 'center' }}
                >
                  <TimelineIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.telemetry')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
          </List>
        </Box>

        {drawerHovered && (
          <Box sx={{ mt: 'auto', p: 2, display: 'flex', justifyContent: 'center' }}>
            <Typography variant="caption" color="text.secondary">
              {t('sidebar.poweredBy')}{' '}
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
          <ErrorBoundary>
            <TelemetryView isVisible={location.pathname === '/telemetry'} />
          </ErrorBoundary>
        </Box>
        <Box sx={{ display: location.pathname === '/topics' ? 'block' : 'none', height: '100%' }}>
          <ErrorBoundary>
            <RosTopicsView />
          </ErrorBoundary>
        </Box>
        {location.pathname !== '/telemetry' && location.pathname !== '/topics' && <Outlet />}
      </Box>
    </Box>
  )
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ZenohSessionProvider routerUrl={ZENOH_ROUTER_URL}>
        <ParameterStateProvider>
          <SimControlStateProvider>
            <SegmentStateProvider>
              <BrowserRouter unstable_useTransitions={false}>
                <RecordingGuardProvider>
                  <Routes>
                    <Route element={<Shell />}>
                      <Route index element={<Navigate to="/home" replace />} />
                      <Route path="/home" element={<HomePage />} />
                      <Route path="/telemetry" element={null} />
                      <Route path="/topics" element={null} />
                      <Route path="/zenoh" element={<ZenohBrowserConnectionPrototype />} />
                      <Route path="/parameters" element={<ParameterTuningPage />} />
                      <Route path="/three-d-visualization" element={<ThreeDVisualizationPage />} />
                    </Route>
                  </Routes>
                </RecordingGuardProvider>
              </BrowserRouter>
            </SegmentStateProvider>
          </SimControlStateProvider>
        </ParameterStateProvider>
      </ZenohSessionProvider>
    </ThemeProvider>
  </ErrorBoundary>,
)
