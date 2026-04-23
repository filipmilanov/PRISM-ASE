import { useState } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { Box, Button, Card, CardContent, Typography, Alert } from '@mui/material'
import { getReader } from '../../lib/cdr'

interface CarState {
  header: {
    stamp: { sec: number; nanosec: number }
    frame_id: string
  }
  pose: {
    position: { x: number; y: number; z: number }
    orientation: { x: number; y: number; z: number; w: number }
  }
  velocity: {
    linear: { x: number; y: number; z: number }
    angular: { x: number; y: number; z: number }
  }
  current_steering_angle: number
}

interface PubSubTestProps {
  session: Session | null
  connected: boolean
}

export function PubSubTest({ session, connected }: PubSubTestProps) {
  const [receivedMessages, setReceivedMessages] = useState<CarState[]>([])
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  )

  // Limit messages to prevent memory issues (FIFO - First In First Out)
  const MAX_MESSAGES = 500

  // Zenoh key expression for subscribing (with wildcard for DDS type suffix)
  const subscribeKeyExpr = '42/carstate/**'

  // CDR reader for CarState messages
  const carStateReader = getReader('prism_msgs/CarState')

  const startSubscription = async () => {
    if (!session) {
      setStatus({ type: 'error', text: 'No active session' })
      return
    }

    try {
      console.info('[pubsub-test] Subscribing to', subscribeKeyExpr)

      const subscriber = await session.declareSubscriber(subscribeKeyExpr, {
        handler: (sample) => {
          try {
            // Get the CDR payload bytes
            const payloadBytes = sample.payload().toBytes()

            // Deserialize CarState message
            const carState = carStateReader.readMessage(payloadBytes) as CarState

            // console.info('[pubsub-test] Received CarState:', carState)
            setReceivedMessages((prev) => {
              const updated = [...prev, carState]
              // Keep only the last MAX_MESSAGES
              return updated.slice(-MAX_MESSAGES)
            })
          } catch (err) {
            console.error('[pubsub-test] Failed to deserialize CarState:', err)
            setStatus({
              type: 'error',
              text: `Deserialization error: ${err instanceof Error ? err.message : 'Unknown error'}`,
            })
          }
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
            receivedMessages.map((carState, idx) => (
              <Box
                key={idx}
                sx={{
                  mb: 1,
                  p: 1,
                  bgcolor: 'rgba(0, 0, 0, 0.2)',
                  borderRadius: 1,
                  borderLeft: '3px solid #FF8C00',
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    color: 'text.secondary',
                    display: 'block',
                    mb: 0.5,
                  }}
                >
                  Message #{receivedMessages.length - idx} • Frame: {carState.header.frame_id}
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      Linear Velocity
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: '#FF8C00', fontFamily: 'monospace', fontSize: '0.75rem' }}
                    >
                      x: {carState.velocity.linear.x.toFixed(2)} m/s
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      Steering Angle
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: '#FF8C00', fontFamily: 'monospace', fontSize: '0.75rem' }}
                    >
                      {carState.current_steering_angle.toFixed(3)} rad
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      Position
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: '#FF8C00', fontFamily: 'monospace', fontSize: '0.75rem' }}
                    >
                      ({carState.pose.position.x.toFixed(2)}, {carState.pose.position.y.toFixed(2)})
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      Angular Vel (z)
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ color: '#FF8C00', fontFamily: 'monospace', fontSize: '0.75rem' }}
                    >
                      {carState.velocity.angular.z.toFixed(3)} rad/s
                    </Typography>
                  </Box>
                </Box>
              </Box>
            ))
          )}
        </Box>

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 2 }}>
          💡 Tip: Subscribe to receive deserialized CarState messages from the integration testbed.
          Shows linear velocity, steering angle, position, and angular velocity.
        </Typography>
      </CardContent>
    </Card>
  )
}
