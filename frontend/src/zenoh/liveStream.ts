import type { Sample, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import type { SceneEvent, ParamState } from '../components/telemetry-view/domain/sceneEvents'
import { getReader } from './cdr'
import {
  normalizeControlCommand,
  normalizeControllerProbe,
  normalizeExtraInfo,
  normalizeOdometry,
  normalizeWheelStates,
} from './normalize'
import type { ProtocolContract } from './protocol'
import type { ConnectionState } from './types'
import { openSession } from '../lib/zenoh-client'
import { PARAMETER_CATALOG } from '../lib/parameterCatalog'
import { NANOSECONDS_PER_SECOND } from '../constants'

type StreamListeners = {
  onEvent: (event: SceneEvent) => void
  onStatus: (state: ConnectionState, message: string) => void
}

const BROWSER_WINDOW = typeof window === 'undefined' ? null : window
const SEARCH_PARAMS =
  BROWSER_WINDOW === null ? null : new URLSearchParams(BROWSER_WINDOW.location.search)
const TRACE_ENABLED = SEARCH_PARAMS?.get('trace') === '1'
const SKIP_SAMPLE_DECODE = SEARCH_PARAMS?.get('skip_decode') === '1'
const SKIP_SAMPLE_PROCESSING = SEARCH_PARAMS?.get('skip_samples') === '1'
installWebSocketProbe()

export class LiveStream {
  private closed = false
  private paused = false
  private liveSeen = false
  private reconnectHandle: ReturnType<typeof setTimeout> | null = null
  private session: Awaited<ReturnType<typeof openSession>> | null = null
  private subscribers: Subscriber[] = []
  private connectionGeneration = 0

  constructor(
    private readonly routerUrl: string,
    private readonly contract: ProtocolContract,
    private readonly listeners: StreamListeners,
    private readonly reconnectDelayMs = 2000,
  ) {}

  async start(): Promise<void> {
    this.closed = false
    const generation = ++this.connectionGeneration
    await this.connect(generation)
  }

  async stop(): Promise<void> {
    this.closed = true
    this.connectionGeneration += 1
    this.clearReconnect()
    await this.disconnect()
  }

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
  }

  private async connect(generation: number): Promise<void> {
    this.emitStatus('connecting', `Connecting to ${this.routerUrl}`)
    try {
      trace(`openSession ${this.routerUrl}`)
      const session = await openSession(this.routerUrl)
      if (this.closed || generation !== this.connectionGeneration) {
        await session.close().catch((error) => traceError('stale session.close() failed', error))
        return
      }
      this.session = session
      installSessionTrace(this.session)
      this.liveSeen = false
      if (!(await this.subscribeWildcard(generation))) return
      if (!(await this.subscribeParameterEvents(generation))) return
      if (!this.liveSeen) {
        this.emitStatus('connected', 'Connected. Waiting for topic data...')
      }
    } catch (error) {
      traceError('connect failed', error)
      await this.retry(error)
    }
  }

  private async retry(error: unknown): Promise<void> {
    await this.disconnect()
    if (this.closed) {
      return
    }
    const message = error instanceof Error ? error.message : String(error)
    this.emitStatus('error', `Connection failed: ${message}. Retrying...`)
    this.clearReconnect()
    this.reconnectHandle = setTimeout(() => {
      void this.connect(this.connectionGeneration)
    }, this.reconnectDelayMs)
  }

  private clearReconnect(): void {
    if (this.reconnectHandle !== null) {
      clearTimeout(this.reconnectHandle)
      this.reconnectHandle = null
    }
  }

  private async disconnect(): Promise<void> {
    for (const subscriber of this.subscribers.splice(0)) {
      try {
        await subscriber.undeclare()
      } catch (error) {
        traceError('subscriber.undeclare() failed', error)
      }
    }
    if (this.session) {
      try {
        await this.session.close()
      } catch (error) {
        traceError('session.close() failed', error)
      } finally {
        this.session = null
      }
    }
  }

  private async subscribeWildcard(generation: number): Promise<boolean> {
    if (!this.session) {
      throw new Error('session is not initialized')
    }
    const wildcardKeyExpr = wildcardForTopics(this.contract.zenoh.topics)
    const subscriber = await this.session.declareSubscriber(wildcardKeyExpr, {
      handler: (sample: Sample) => {
        try {
          this.handleSample(sample)
        } catch (error) {
          traceError('sample handling failed', error)
        }
      },
    })
    if (this.closed || generation !== this.connectionGeneration) {
      await subscriber
        .undeclare()
        .catch((error) => traceError('stale subscriber.undeclare() failed', error))
      return false
    }
    this.subscribers.push(subscriber)
    return true
  }

  private async subscribeParameterEvents(generation: number): Promise<boolean> {
    if (!this.session) {
      return false
    }
    const rosDomainId = this.contract.rosDomainId
    const paramWildcard = `${rosDomainId}/parameter_events/**`
    const cat = new Map(PARAMETER_CATALOG.map((p) => [p.name, p]))
    const reader = getReader('rcl_interfaces/ParameterEvent')

    const subscriber = await this.session.declareSubscriber(paramWildcard, {
      handler: (sample: Sample) => {
        if (this.paused) return
        try {
          const payload = sample.payload().toBytes()
          const event = reader.readMessage(payload) as {
            stamp?: { sec: number; nanosec: number }
            changed_parameters?: Array<{
              name: string
              value: {
                type: number
                bool_value: boolean
                integer_value: number
                double_value: number
              }
            }>
          }
          const changed = event.changed_parameters
          if (!changed || changed.length === 0) return

          const ts = event.stamp
            ? event.stamp.sec + event.stamp.nanosec / NANOSECONDS_PER_SECOND
            : Date.now() / 1000

          const params: ParamState[] = []
          for (const p of changed) {
            const spec = cat.get(p.name)
            if (!spec) continue
            let value: number | boolean
            if (spec.rosType === 'bool') {
              value = p.value.bool_value
            } else if (spec.rosType === 'int') {
              value = p.value.integer_value
            } else {
              value = p.value.double_value
            }
            params.push({ name: p.name, value, updatedAt: ts })
          }
          if (params.length > 0) {
            this.listeners.onEvent({ type: 'parameters', params })
          }
        } catch (error) {
          traceError('param event handling failed', error)
        }
      },
    })
    if (this.closed || generation !== this.connectionGeneration) {
      await subscriber
        .undeclare()
        .catch((error) => traceError('stale subscriber.undeclare() failed', error))
      return false
    }
    this.subscribers.push(subscriber)
    return true
  }

  private handleSample(sample: Sample): void {
    if (this.paused) return
    const keyExpr = sample.keyexpr().toString()
    const rosPath = topicKeyForKeyExpr(this.contract.zenoh.topics, keyExpr)
    if (!rosPath) {
      return
    }
    if (SKIP_SAMPLE_DECODE) {
      this.noteLiveSeen(rosPath)
      return
    }

    const reader = readerForTopic(rosPath)
    if (!reader) {
      return
    }
    const message = reader.readMessage(sample.payload().toBytes()) as Record<string, unknown>
    if (!SKIP_SAMPLE_PROCESSING) {
      switch (rosPath) {
        case '/fsds/testing_only/odom': {
          const car = normalizeOdometry(message)
          this.listeners.onEvent({ type: 'car', car })
          break
        }
        case '/fsds/control_command': {
          const cmd = normalizeControlCommand(message)
          this.listeners.onEvent({
            type: 'controlCommand',
            throttle: cmd.throttle,
            steering: cmd.steering,
            brake: cmd.brake,
            stampNs: cmd.stampNs,
          })
          break
        }
        case '/fsds/prism/testing_only/extra_info': {
          const info = normalizeExtraInfo(message)
          this.listeners.onEvent({
            type: 'extraInfo',
            dooCounter: info.dooCounter,
            laps: info.laps,
            stampNs: null,
          })
          break
        }
        case '/fsds/testing_only/controller_probe': {
          const probe = normalizeControllerProbe(message)
          this.listeners.onEvent({ type: 'controllerProbe', probe })
          break
        }
        case '/fsds/wheel_states': {
          const wheelStates = normalizeWheelStates(message)
          this.listeners.onEvent({ type: 'wheelStates', wheelStates })
          break
        }
        case '/clock': {
          const stamp = message.clock as { sec: number; nanosec: number } | undefined
          if (stamp && typeof stamp.sec === 'number' && typeof stamp.nanosec === 'number') {
            const simTimeSec = stamp.sec + stamp.nanosec / NANOSECONDS_PER_SECOND
            const stampNs =
              BigInt(Math.trunc(stamp.sec)) * BigInt(NANOSECONDS_PER_SECOND) +
              BigInt(Math.trunc(stamp.nanosec))
            this.listeners.onEvent({ type: 'simClock', simTimeSec, stampNs })
          }
          break
        }
      }
    }
    this.noteLiveSeen(rosPath)
  }

  private noteLiveSeen(rosPath: string): void {
    if (!this.liveSeen) {
      this.liveSeen = true
      trace(`live seen on ${rosPath}`)
      this.emitStatus('live', `Streaming live samples from ${this.routerUrl}`)
    }
  }

  private emitStatus(state: ConnectionState, message: string): void {
    this.listeners.onStatus(state, message)
    this.listeners.onEvent({ type: 'status', state, message, receivedAtMs: Date.now() })
  }
}

function readerForTopic(rosPath: string) {
  switch (rosPath) {
    case '/fsds/testing_only/odom':
      return getReader('nav_msgs/Odometry')
    case '/fsds/control_command':
      return getReader('fs_msgs/ControlCommand')
    case '/fsds/prism/testing_only/extra_info':
      return getReader('fs_msgs/ExtraInfo')
    case '/fsds/testing_only/controller_probe':
      return getReader('fs_msgs/ControllerProbe')
    case '/fsds/wheel_states':
      return getReader('fs_msgs/WheelStates')
    case '/clock':
      return getReader('rosgraph_msgs/Clock')
  }
}

export function topicKeyForKeyExpr(topics: Record<string, string>, keyExpr: string): string | null {
  for (const rosPath of Object.keys(topics)) {
    const configured = topics[rosPath]
    if (!configured) continue
    if (configured === keyExpr || keyExpr.startsWith(`${configured}/`)) {
      return rosPath
    }
  }
  return null
}

export function wildcardForTopics(topics: Record<string, string>): string {
  const values = Object.values(topics).filter((value) => value.length > 0)
  const firstKeyExpr = values[0]
  if (!firstKeyExpr) {
    throw new Error('protocol contract does not define zenoh topics')
  }
  const topicPaths = values.map((value) => {
    const segments = value.split('/')
    if (segments.length < 3) {
      throw new Error(`cannot derive wildcard key expression from '${value}'`)
    }
    return segments.slice(0, -2)
  })
  const firstTopicPath = topicPaths[0]
  if (!firstTopicPath) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`)
  }
  const commonPath = [...firstTopicPath]
  while (
    commonPath.length > 0 &&
    topicPaths.some(
      (path) =>
        path.length < commonPath.length ||
        path.slice(0, commonPath.length).join('/') !== commonPath.join('/'),
    )
  ) {
    commonPath.pop()
  }
  if (commonPath.length === 0) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`)
  }
  return `${commonPath.join('/')}/**`
}

function trace(message: string): void {
  if (TRACE_ENABLED) {
    console.info(`[live-stream] ${message}`)
  }
}

function traceError(prefix: string, error: unknown): void {
  if (!TRACE_ENABLED) {
    return
  }
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  console.error(`[live-stream] ${prefix}: ${message}`)
}

function installWebSocketProbe(): void {
  if (!TRACE_ENABLED || BROWSER_WINDOW === null) {
    return
  }
  const markedWebSocket = BROWSER_WINDOW.WebSocket as typeof WebSocket & {
    __prismProbeInstalled?: boolean
  }
  if (markedWebSocket.__prismProbeInstalled) {
    return
  }
  const NativeWebSocket = BROWSER_WINDOW.WebSocket
  let nextSocketId = 1
  class ProbedWebSocket extends NativeWebSocket {
    readonly probeId: number

    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols)
      this.probeId = nextSocketId++
      trace(`[ws#${this.probeId}] construct ${String(url)}`)
      this.addEventListener('open', () => trace(`[ws#${this.probeId}] open`))
      this.addEventListener('error', () => trace(`[ws#${this.probeId}] error`))
      this.addEventListener('close', (event) => {
        trace(`[ws#${this.probeId}] close code=${event.code} clean=${event.wasClean}`)
      })
    }
  }
  ;(
    ProbedWebSocket as typeof WebSocket & { __prismProbeInstalled?: boolean }
  ).__prismProbeInstalled = true
  BROWSER_WINDOW.WebSocket = ProbedWebSocket as typeof WebSocket
}

function installSessionTrace(session: Awaited<ReturnType<typeof openSession>>): void {
  if (!TRACE_ENABLED) {
    return
  }
  const tracedSession = session as unknown as {
    __prismSessionTraceInstalled?: boolean
    inner?: {
      sendRequest?: (...args: unknown[]) => Promise<unknown>
    }
  }
  if (tracedSession.__prismSessionTraceInstalled || !tracedSession.inner?.sendRequest) {
    return
  }
  tracedSession.__prismSessionTraceInstalled = true
  const originalSendRequest = tracedSession.inner.sendRequest.bind(tracedSession.inner)
  tracedSession.inner.sendRequest = async (...args: unknown[]) => {
    const startedAt = performance.now()
    try {
      const result = await originalSendRequest(...args)
      trace(
        `[session] sendRequest resolved elapsedMs=${(performance.now() - startedAt).toFixed(1)}`,
      )
      return result
    } catch (error) {
      traceError(
        `[session] sendRequest rejected elapsedMs=${(performance.now() - startedAt).toFixed(1)}`,
        error,
      )
      throw error
    }
  }
}
