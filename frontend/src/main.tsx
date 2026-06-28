import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import './i18n'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import theme from './theme.ts'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { BrowserRouter, Routes, Route, Link, Outlet, Navigate } from 'react-router-dom'
import { useState, lazy, Suspense } from 'react'
import EditRoadIcon from '@mui/icons-material/EditRoad'
import HubIcon from '@mui/icons-material/Hub'
import TimelineIcon from '@mui/icons-material/Timeline'
import TuneIcon from '@mui/icons-material/Tune'
import DifferenceIcon from '@mui/icons-material/Difference'
import ListAltIcon from '@mui/icons-material/ListAlt'
import ViewInArIcon from '@mui/icons-material/ViewInAr'
import RouteIcon from '@mui/icons-material/Route'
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
import { ConfigDiffPage } from './pages/ConfigDiffPage.tsx'
import { ZenohBrowserConnectionPrototype } from './components/ZenohBrowserConnectionPrototype'
import { LanguageSelector } from './components/language-selector/LanguageSelector'
import { ShellControlButtons } from './components/shell/ShellControlButtons'
import { ZenohSessionProvider } from './context/ZenohSessionContext'
import { ParameterStateProvider } from './context/ParameterStateContext'
import { SimControlStateProvider } from './context/SimControlStateContext'
import { RecordingGuardProvider, useRecordingGuard } from './context/RecordingGuardContext'
import { Loader } from './components/loader/Loader'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { resolveZenohRouterUrl } from './zenoh/config'
import TrackEditor from './pages/track-editor/TrackEditor.tsx'
import PageNotFound from './pages/PageNotFound.tsx'

// Suppress zenoh-ts "inexistant subscriber" warnings that fire during normal
// React lifecycle transitions when subscribers are undeclared but in-flight
// samples from the zenoh router still arrive.
if (typeof window !== 'undefined') {
  const originalWarn = console.warn.bind(console)
  console.warn = function (...args: unknown[]) {
    const msg = String(args[0] ?? '')
    if (msg.includes('inexistant') && msg.includes('subscriber')) return
    originalWarn(...args)
  }
}

const TelemetryView = lazy(() => import('./components/telemetry-view/TelemetryView.tsx'))
const RosTopicsView = lazy(() => import('./components/ros-topics/RosTopicsView.tsx'))
const ThreeDVisualizationPage = lazy(() =>
  import('./components/three-d-visualization/index.ts').then((m) => ({
    default: m.ThreeDVisualizationPage,
  })),
)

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

const ZENOH_ROUTER_URL = resolveZenohRouterUrl(
  window.location,
  import.meta.env.VITE_ZENOH_ROUTER_URL,
)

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
          marginBottom: 'var(--prism-app-bar-bottom-margin)',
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
                  borderRadius: 1,
                  px: 0.5,
                  '&:focus-visible': {
                    outline: (t) => `2px solid ${t.palette.primary.main}`,
                    outlineOffset: 2,
                  },
                }}
              >
                <Box
                  component="img"
                  src="/prism.svg"
                  alt=""
                  sx={{
                    width: 'var(--prism-shell-logo-size)',
                    height: 'var(--prism-shell-logo-size)',
                  }}
                />
                PRISM
              </Box>
            </Box>
          </Typography>
          <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1 }}>
            <ShellControlButtons />
            <LanguageSelector />
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        onMouseEnter={() => setDrawerHovered(true)}
        onMouseLeave={() => setDrawerHovered(false)}
        sx={{
          // Keep the layout placeholder fixed at the collapsed width so the
          // main content area never resizes — a resize triggers a WebGL
          // framebuffer resize on pages with a Canvas, causing visible lag.
          // The paper is position:fixed and expands visually over the content.
          width: 'var(--prism-shell-drawer-collapsed-width)',
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: drawerHovered
              ? 'var(--prism-shell-drawer-width)'
              : 'var(--prism-shell-drawer-collapsed-width)',
            boxSizing: 'border-box',
            transition: 'var(--prism-shell-drawer-transition)',
            overflowX: 'hidden',
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto' }}>
          <List component="nav">
            <Tooltip title={!drawerHovered ? t('sidebar.connection') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/zenoh')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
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
            <Tooltip title={!drawerHovered ? t('sidebar.rosTopics') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/topics')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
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
            <Tooltip title={!drawerHovered ? t('sidebar.parameterTuning') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/parameters')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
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
            <Tooltip title={!drawerHovered ? t('sidebar.coneMap') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/track-editor')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  <EditRoadIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('Track Editor')}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                )}
              </ListItemButton>
            </Tooltip>
            <Tooltip
              title={!drawerHovered ? t('sidebar.segmentRacelineEditor') : ''}
              placement="right"
            >
              <ListItemButton
                onClick={() => requestNavigate('/segment-raceline-editor')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  <RouteIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.segmentRacelineEditor')}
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
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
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
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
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
            <Tooltip title={!drawerHovered ? t('sidebar.configDiff') : ''} placement="right">
              <ListItemButton
                onClick={() => requestNavigate('/compare-configurations')}
                sx={{
                  color: (t) => t.palette.text.primary,
                  justifyContent: drawerHovered ? 'initial' : 'center',
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: drawerHovered ? 'var(--prism-shell-nav-icon-min-width)' : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  <DifferenceIcon />
                </ListItemIcon>
                {drawerHovered && (
                  <ListItemText
                    primary={t('sidebar.configDiff')}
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

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          p: 0,
        }}
      >
        <Toolbar />
        <Box
          sx={{ display: location.pathname === '/telemetry' ? 'block' : 'none', height: '100%' }}
        >
          <ErrorBoundary>
            <Suspense fallback={<Loader />}>
              <TelemetryView isVisible={location.pathname === '/telemetry'} />
            </Suspense>
          </ErrorBoundary>
        </Box>
        <Box sx={{ display: location.pathname === '/topics' ? 'block' : 'none', height: '100%' }}>
          <ErrorBoundary>
            <Suspense fallback={<Loader />}>
              <RosTopicsView isVisible={location.pathname === '/topics'} />
            </Suspense>
          </ErrorBoundary>
        </Box>
        {location.pathname !== '/telemetry' && location.pathname !== '/topics' && (
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        )}
      </Box>
    </Box>
  )
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('React root element #root was not found')
}

createRoot(rootElement).render(
  <ErrorBoundary>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ZenohSessionProvider routerUrl={ZENOH_ROUTER_URL}>
        <ParameterStateProvider>
          <SimControlStateProvider>
            <BrowserRouter>
              <RecordingGuardProvider>
                <Routes>
                  <Route element={<Shell />}>
                    <Route index element={<Navigate to="/home" replace />} />
                    <Route path="/home" element={<HomePage />} />
                    <Route path="/telemetry" element={null} />
                    <Route path="/track-editor" element={<TrackEditor />} />
                    <Route path="/topics" element={null} />
                    <Route path="/zenoh" element={<ZenohBrowserConnectionPrototype />} />
                    <Route path="/parameters" element={<ParameterTuningPage />} />
                    <Route
                      path="/three-d-visualization"
                      element={<ThreeDVisualizationPage fixedMode="viewer" />}
                    />
                    <Route
                      path="/segment-raceline-editor"
                      element={<ThreeDVisualizationPage fixedMode="editor" />}
                    />
                    <Route path="*" element={<PageNotFound />} />
                    <Route path="/compare-configurations" element={<ConfigDiffPage />} />
                  </Route>
                </Routes>
              </RecordingGuardProvider>
            </BrowserRouter>
          </SimControlStateProvider>
        </ParameterStateProvider>
      </ZenohSessionProvider>
    </ThemeProvider>
  </ErrorBoundary>,
)
