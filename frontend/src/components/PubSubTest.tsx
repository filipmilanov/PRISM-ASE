import { useState } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { Box, Button, Card, CardContent, Typography, TextField, Alert } from '@mui/material'

interface PubSubTestProps {
  session: Session | null
  connected: boolean
}

export function PubSubTest({ session, connected }: PubSubTestProps) {
  const [testMessage, setTestMessage] = useState('')
  const [receivedMessages, setReceivedMessages] = useState<string[]>([])
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  )

  // Zenoh key expression for subscribing (with wildcard for DDS type suffix)
  const subscribeKeyExpr = '42/carstate/**'
  // Zenoh key expression for publishing (specific path without wildcard)
  const publishKeyExpr = '42/test/smoke'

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
          console.info('[pubsub-test] Received:', message)
          setReceivedMessages((prev) => [...prev, message])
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

  const publishMessage = async () => {
    if (!session) {
      setStatus({ type: 'error', text: 'No active session' })
      return
    }

    if (!testMessage.trim()) {
      setStatus({ type: 'error', text: 'Enter a message to publish' })
      return
    }

    try {
      console.info('[pubsub-test] Publishing to', publishKeyExpr, ':', testMessage)

      await session.put(publishKeyExpr, testMessage)

      setStatus({ type: 'success', text: `Published: "${testMessage}"` })
      setTestMessage('')
      console.info('[pubsub-test] Publish successful')
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Publish failed'
      console.error('[pubsub-test] Publish error:', errorMsg)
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
          Subscribe to CarState messages ({subscribeKeyExpr}) or publish test messages (
          {publishKeyExpr})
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

        <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
          <TextField
            fullWidth
            label="Test Message"
            value={testMessage}
            onChange={(e) => setTestMessage(e.target.value)}
            placeholder="Hello Zenoh!"
            disabled={!connected}
            onKeyPress={(e) => {
              if (e.key === 'Enter') {
                publishMessage()
              }
            }}
          />
          <Button variant="contained" onClick={publishMessage} disabled={!connected}>
            Publish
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
          💡 Tip: Subscribe to receive CarState messages from the integration testbed. Publish test
          messages to verify pub-sub works (you won't receive your own test messages since they go
          to a different topic).
        </Typography>
      </CardContent>
    </Card>
  )
}
