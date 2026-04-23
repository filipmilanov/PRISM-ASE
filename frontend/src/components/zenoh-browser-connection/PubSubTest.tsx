import { useState } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { Box, Button, Card, CardContent, Typography, Alert } from '@mui/material'

interface PubSubTestProps {
  session: Session | null
  connected: boolean
}

export function PubSubTest({ session, connected }: PubSubTestProps) {
  const [receivedMessages, setReceivedMessages] = useState<string[]>([])
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  )

  // Limit messages to prevent memory issues
  const MAX_MESSAGES = 100

  // Zenoh key expression for subscribing (with wildcard for DDS type suffix)
  const subscribeKeyExpr = '42/carstate/**'

  const startSubscription = async () => {
    if (!session) {
      setStatus({ type: 'error', text: 'No active session' })
      return
    }

    try {
      console.info('[pubsub-test] Subscribing to', subscribeKeyExpr)

      const subscriber = await session.declareSubscriber(subscribeKeyExpr, {
        handler: (sample) => {
          const payload = sample.payload().toString()
          const timestamp = new Date().toLocaleTimeString()
          const message = `[${timestamp}] ${payload}`
          // console.info('[pubsub-test] Received:', message)
          setReceivedMessages((prev) => {
            const updated = [...prev, message]
            // Keep only the last MAX_MESSAGES
            return updated.slice(-MAX_MESSAGES)
          })
        },
      })

      // Store subscriber for cleanup (in real app, use useEffect cleanup)
      const globalWindow = window as typeof window & { __testSubscriber?: unknown }
      globalWindow.__testSubscriber = subscriber

      setIsSubscribed(true)
      setStatus({ type: 'success', text: `Subscribed to ${subscribeKeyExpr}` })
      console.info('[pubsub-test] Subscription active')
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Subscription failed'
      console.error('[pubsub-test] Subscribe error:', errorMsg)
      setStatus({ type: 'error', text: errorMsg })
    }
  }

  const clearMessages = () => {
    setReceivedMessages([])
    setStatus(null)
  }

  return (
    <Card
      elevation={0}
      sx={{
        bgcolor: 'background.paper',
        borderRadius: 2,
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
          Pub-Sub Smoke Test
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
          Subscribe to CarState messages on{' '}
          <code
            style={{
              padding: '2px 6px',
              backgroundColor: 'rgba(255, 111, 0, 0.1)',
              borderRadius: '4px',
              color: '#FF8C00',
            }}
          >
            {subscribeKeyExpr}
          </code>
        </Typography>

        {status && (
          <Alert severity={status.type} sx={{ mb: 2 }}>
            {status.text}
          </Alert>
        )}

        <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
          <Button
            variant={isSubscribed ? 'contained' : 'outlined'}
            onClick={startSubscription}
            disabled={!connected || isSubscribed}
            color={isSubscribed ? 'success' : 'primary'}
          >
            {isSubscribed ? 'Subscribed ✓' : 'Start Subscription'}
          </Button>
          <Button
            variant="outlined"
            onClick={clearMessages}
            disabled={receivedMessages.length === 0}
          >
            Clear Messages
          </Button>
        </Box>

        <Box
          sx={{
            mt: 2,
            p: 2,
            bgcolor: 'rgba(66, 66, 66, 0.3)',
            borderRadius: 1,
            border: '1px solid',
            borderColor: 'divider',
            maxHeight: 200,
            overflowY: 'auto',
          }}
        >
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
            Received Messages ({receivedMessages.length})
          </Typography>
          {receivedMessages.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
              No messages received yet...
            </Typography>
          ) : (
            receivedMessages.map((msg, idx) => (
              <Typography
                key={idx}
                variant="body2"
                sx={{
                  color: '#FF8C00',
                  fontFamily: 'monospace',
                  mb: 0.5,
                }}
              >
                {msg}
              </Typography>
            ))
          )}
        </Box>

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 2 }}>
          💡 Tip: Subscribe to receive CarState messages published by the integration testbed when
          the mock publisher is running.
        </Typography>
      </CardContent>
    </Card>
  )
}
