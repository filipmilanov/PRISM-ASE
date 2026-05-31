/**
 * Zenoh topic subscription helpers.
 *
 * Uses wildcard key expressions so exact RIHS01_ type hashes are not required
 * for subscriptions. The protocol.json entries serve as documentation of the
 * expected key expression schema.
 */

import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { getReader } from './cdr'
import protocol from '../protocol.json'

const ROS_DOMAIN_ID = protocol.rosDomainId

/** Topics we subscribe to. Key expressions are wildcarded from protocol.json. */
const TOPICS = [
  '/fsds/control_command',
  '/clock',
  '/fsds/testing_only/odom',
  '/fsds/prism/testing_only/extra_info',
  '/fsds/prism/status',
] as const

export type TopicName = (typeof TOPICS)[number]

export interface TopicState {
  topic: TopicName
  received: boolean
  updatedAt: number | null
  payload: Record<string, unknown> | null
}

export type TopicHandler = (topic: TopicName, state: TopicState) => void

// ---------------------------------------------------------------------------
// Normalizers (mirror Python normalize.py logic)
// ---------------------------------------------------------------------------

function normalizeControlCommand(msg: Record<string, unknown>): Record<string, unknown> {
  const header = (msg.header as Record<string, unknown>) ?? {}
  return {
    header: { stamp: header.stamp, frame_id: header.frame_id ?? '' },
    throttle: Number(msg.throttle ?? 0),
    steering: Number(msg.steering ?? 0),
    brake: Number(msg.brake ?? 0),
  }
}

function normalizeClock(msg: Record<string, unknown>): Record<string, unknown> {
  const clock = (msg.clock as Record<string, number>) ?? { sec: 0, nanosec: 0 }
  const sec = clock.sec ?? 0
  const nanosec = clock.nanosec ?? 0
  return { clock: { sec, nanosec }, seconds: sec + nanosec / 1e9 }
}

function normalizeOdometry(msg: Record<string, unknown>): Record<string, unknown> {
  const pose = (msg.pose as Record<string, unknown>) ?? {}
  const poseInner = (pose.pose as Record<string, unknown>) ?? {}
  const twist = (msg.twist as Record<string, unknown>) ?? {}
  const twistInner = (twist.twist as Record<string, unknown>) ?? {}
  const position = (poseInner.position as Record<string, number>) ?? { x: 0, y: 0, z: 0 }
  const orientation = (poseInner.orientation as Record<string, number>) ?? { x: 0, y: 0, z: 0, w: 1 }
  const linear = (twistInner.linear as Record<string, number>) ?? { x: 0, y: 0, z: 0 }
  const angular = (twistInner.angular as Record<string, number>) ?? { x: 0, y: 0, z: 0 }
  const speed = Math.sqrt(linear.x ** 2 + linear.y ** 2 + linear.z ** 2)
  const siny = 2 * (orientation.w * orientation.z + orientation.x * orientation.y)
  const cosy = 1 - 2 * (orientation.y * orientation.y + orientation.z * orientation.z)
  const yaw = Math.atan2(siny, cosy)

  const header = (msg.header as Record<string, unknown>) ?? {}
  return {
    header: { stamp: header.stamp, frame_id: header.frame_id ?? '' },
    child_frame_id: (msg.child_frame_id as string) ?? '',
    position: { x: position.x, y: position.y, z: position.z },
    orientation: { x: orientation.x, y: orientation.y, z: orientation.z, w: orientation.w },
    yaw,
    linear_velocity: { x: linear.x, y: linear.y, z: linear.z },
    angular_velocity: { x: angular.x, y: angular.y, z: angular.z },
    speed,
  }
}

function normalizeExtraInfo(msg: Record<string, unknown>): Record<string, unknown> {
  const laps = Number(msg.laps ?? 0)
  return {
    doo_counter: Number(msg.doo_counter ?? 0),
    laps,
    completed_laps: Math.floor(laps),
    lap_progress: laps - Math.floor(laps),
  }
}

function normalizeStatus(msg: Record<string, unknown>): Record<string, unknown> {
  const raw = (msg.data as string) ?? ''
  let json: unknown = null
  if (raw) {
    try { json = JSON.parse(raw) } catch { /* keep null */ }
  }
  return { raw, json }
}

// ---------------------------------------------------------------------------
// Topic → wildcard key expression + CDR reader name + normalizer
// ---------------------------------------------------------------------------

interface TopicConfig {
  /** Wildcard Zenoh key expression for subscribing. */
  keyExpr: string
  readerName: string
  normalize: (msg: Record<string, unknown>) => Record<string, unknown>
}

const TOPIC_CONFIGS: Record<TopicName, TopicConfig> = {
  '/fsds/control_command': {
    keyExpr: `${ROS_DOMAIN_ID}/fsds/control_command/**`,
    readerName: 'fs_msgs/ControlCommand',
    normalize: normalizeControlCommand,
  },
  '/clock': {
    keyExpr: `${ROS_DOMAIN_ID}/clock/**`,
    readerName: 'rosgraph_msgs/Clock',
    normalize: normalizeClock,
  },
  '/fsds/testing_only/odom': {
    keyExpr: `${ROS_DOMAIN_ID}/fsds/testing_only/odom/**`,
    readerName: 'nav_msgs/Odometry',
    normalize: normalizeOdometry,
  },
  '/fsds/prism/testing_only/extra_info': {
    keyExpr: `${ROS_DOMAIN_ID}/fsds/prism/testing_only/extra_info/**`,
    readerName: 'fs_msgs/ExtraInfo',
    normalize: normalizeExtraInfo,
  },
  '/fsds/prism/status': {
    keyExpr: `${ROS_DOMAIN_ID}/fsds/prism/status/**`,
    readerName: 'std_msgs/String',
    normalize: normalizeStatus,
  },
}

// ---------------------------------------------------------------------------
// Subscribe to all monitored topics
// ---------------------------------------------------------------------------

export async function subscribeAllTopics(
  session: Session,
  onTopic: TopicHandler,
): Promise<() => void> {
  const unsubscribers: Array<() => void> = []

  for (const topic of TOPICS) {
    const cfg = TOPIC_CONFIGS[topic]
    const reader = getReader(cfg.readerName)

    try {
      const sub = await session.declareSubscriber(cfg.keyExpr, {
        handler: (sample) => {
          try {
            const raw = reader.readMessage(sample.payload().toBytes()) as Record<string, unknown>
            const payload = cfg.normalize(raw)
            onTopic(topic, {
              topic,
              received: true,
              updatedAt: Date.now() / 1000,
              payload,
            })
          } catch {
            // Skip malformed messages
          }
        },
      })
      unsubscribers.push(() => { sub.undeclare() })
    } catch {
      // Topic not available — leave as "waiting"
    }
  }

  return () => { unsubscribers.forEach(fn => fn()) }
}
