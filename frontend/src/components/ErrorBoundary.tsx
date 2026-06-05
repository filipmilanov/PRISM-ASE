import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Box, Typography, Paper, Button } from '@mui/material'
import i18n from '../i18n'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('React Error Boundary caught an error:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <Box
          sx={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'background.default',
            p: 3,
          }}
        >
          <Paper sx={{ p: 4, maxWidth: 600, bgcolor: 'background.paper' }}>
            <Typography variant="h4" gutterBottom color="error">
              {i18n.t('errorBoundary.heading')}
            </Typography>
            <Typography variant="body1" sx={{ mb: 2, color: 'text.secondary' }}>
              {this.state.error?.message || i18n.t('errorBoundary.fallbackMessage')}
            </Typography>
            <Typography
              variant="caption"
              component="pre"
              sx={{
                mb: 3,
                p: 2,
                bgcolor: 'rgba(255, 0, 0, 0.1)',
                borderRadius: 1,
                overflow: 'auto',
                color: 'text.secondary',
              }}
            >
              {this.state.error?.stack}
            </Typography>
            <Button variant="contained" onClick={() => window.location.reload()} sx={{ mr: 1 }}>
              {i18n.t('errorBoundary.reloadPage')}
            </Button>
            <Button
              variant="outlined"
              onClick={() => this.setState({ hasError: false, error: null })}
            >
              {i18n.t('errorBoundary.tryAgain')}
            </Button>
          </Paper>
        </Box>
      )
    }

    return this.props.children
  }
}
