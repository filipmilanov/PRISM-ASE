import type { SceneEvent } from '../domain/sceneEvents'
import type { CarDatum } from '../../../zenoh/types'
import { yawFromQuat } from '../../../zenoh/types'
import { EntityPath } from './entityPaths'
import initWasm, { RerunWasmEncoder } from './wasm/prism_rerun_wasm_encoder'
import { NANOSECONDS_PER_SECOND, NANOSECONDS_PER_MILLISECOND } from '../../../constants'

export type EncodedRerunChunk = {
  kind: 'rrd' | 'table'
  bytes: Uint8Array
}

export interface BrowserRerunEncoder {
  encodeStaticScene(): EncodedRerunChunk[]
  encodeEvent(event: SceneEvent): Promise<EncodedRerunChunk[]>
  encodeCarTelemetry(car: CarDatum, timelineNs?: number): EncodedRerunChunk[]
  encodeEventBatch(events: SceneEvent[]): EncodedRerunChunk[]
}

type WasmCommand =
  | {
      type: 'points3d'
      entity_path: string
      positions: Array<[number, number, number]>
      colors?: Array<[number, number, number, number]>
      radii?: number[]
      static_?: boolean
      timeline_ns?: number
      clear?: boolean
    }
  | {
      type: 'line_strips3d'
      entity_path: string
      strips: Array<Array<[number, number, number]>>
      colors?: Array<[number, number, number, number]>
      radii?: number[]
      static_?: boolean
      timeline_ns?: number
      clear?: boolean
    }
  | {
      type: 'boxes3d'
      entity_path: string
      centers: Array<[number, number, number]>
      sizes: Array<[number, number, number]>
      colors?: Array<[number, number, number, number]>
      static_?: boolean
      timeline_ns?: number
    }
  | {
      type: 'asset3d'
      entity_path: string
      blob_base64: string
      media_type?: string
      static_?: boolean
    }
  | {
      type: 'instance_poses3d'
      entity_path: string
      translations: Array<[number, number, number]>
      quaternions?: Array<[number, number, number, number]>
      scales?: Array<[number, number, number]>
      clear?: boolean
      static_?: boolean
      timeline_ns?: number
    }
  | {
      type: 'transform3d'
      entity_path: string
      translation: [number, number, number]
      yaw_rad: number
      rotation_axis?: 'x' | 'y' | 'z'
      scale?: [number, number, number]
      static_?: boolean
      timeline_ns?: number
    }
  | {
      type: 'pinhole'
      entity_path: string
      fov_y_rad: number
      aspect_ratio: number
      camera_xyz?: 'FLU' | 'RDF'
      static_?: boolean
    }
  | {
      type: 'view_coordinates'
      entity_path: string
    }
  | { type: 'scalar'; entity_path: string; value: number; timeline_ns?: number }
  | { type: 'text_log'; entity_path: string; text: string; timeline_ns?: number }
  | { type: 'state_change'; entity_path: string; state: string; timeline_ns?: number }

const CONTROLLER_MODE_LABELS: Record<number, string> = {
  0: 'NORMAL',
  1: 'SAFE_STOP_ODOM_TIMEOUT',
  2: 'SAFE_STOP_MAX_LAPS',
  3: 'SAFE_STOP_NO_TRAJECTORY',
}

export class WasmBrowserRerunEncoder implements BrowserRerunEncoder {
  private staticSceneChunks: EncodedRerunChunk[] | null = null
  private lastControllerMode: number | null = null

  constructor(private readonly wasm: RerunWasmEncoder) {}

  encodeStaticScene(): EncodedRerunChunk[] {
    if (this.staticSceneChunks !== null) {
      return this.staticSceneChunks
    }
    const chunks = this.chunkFromBytes(this.wasm.drain_initial_rrd())
    this.staticSceneChunks = chunks
    return chunks
  }

  async encodeEvent(event: SceneEvent): Promise<EncodedRerunChunk[]> {
    const commands = this.eventToCommands(event)
    if (commands.length === 0) return []
    return this.commandsToChunks(commands)
  }

  encodeEventBatch(events: SceneEvent[]): EncodedRerunChunk[] {
    const commands: WasmCommand[] = []
    for (const event of events) {
      commands.push(...this.eventToCommands(event))
    }
    if (commands.length === 0) return []
    return this.chunkFromBytes(this.wasm.encode_json_batch(JSON.stringify(commands)))
  }

  encodeCarTelemetry(car: CarDatum, timelineNs?: number): EncodedRerunChunk[] {
    const lateralAccel = car.velocity.linear.x * car.velocity.angular.z
    const commands: WasmCommand[] = [
      {
        type: 'scalar',
        entity_path: EntityPath.speed,
        value: car.velocity.linear.x,
        timeline_ns: timelineNs,
      },
      {
        type: 'scalar',
        entity_path: EntityPath.yaw,
        value: yawFromQuat(car.pose.orientation),
        timeline_ns: timelineNs,
      },
      {
        type: 'scalar',
        entity_path: EntityPath.yawRate,
        value: car.velocity.angular.z,
        timeline_ns: timelineNs,
      },
      {
        type: 'scalar',
        entity_path: EntityPath.lateralAcceleration,
        value: lateralAccel,
        timeline_ns: timelineNs,
      },
    ]
    return this.commandsToChunks(commands)
  }

  private eventToCommands(event: SceneEvent): WasmCommand[] {
    switch (event.type) {
      case 'car': {
        const timelineNs = stampNsAsNumber(event.car.stampNs)
        const lateralAccel = event.car.velocity.linear.x * event.car.velocity.angular.z
        return [
          {
            type: 'scalar',
            entity_path: EntityPath.speed,
            value: event.car.velocity.linear.x,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.yaw,
            value: yawFromQuat(event.car.pose.orientation),
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.yawRate,
            value: event.car.velocity.angular.z,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.lateralAcceleration,
            value: lateralAccel,
            timeline_ns: timelineNs,
          },
        ]
      }
      case 'controlCommand': {
        const timelineNs = stampNsAsNumber(event.stampNs)
        return [
          {
            type: 'scalar',
            entity_path: EntityPath.throttle,
            value: event.throttle,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.steering,
            value: event.steering,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.brake,
            value: event.brake,
            timeline_ns: timelineNs,
          },
        ]
      }
      case 'extraInfo': {
        const timelineNs = stampNsAsNumber(event.stampNs)
        return [
          {
            type: 'scalar',
            entity_path: EntityPath.dooCounter,
            value: event.dooCounter,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.laps,
            value: event.laps,
            timeline_ns: timelineNs,
          },
        ]
      }
      case 'controllerProbe': {
        const d = event.probe
        const timelineNs = stampNsAsNumber(d.stampNs)
        const commands: WasmCommand[] = [
          {
            type: 'scalar',
            entity_path: EntityPath.crossTrackError,
            value: d.crossTrackError,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.headingError,
            value: d.headingError,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.speedError,
            value: d.speedError,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.lookaheadDistance,
            value: d.lookaheadDistance,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.pathCurvature,
            value: d.pathCurvature,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.arcLengthPosition,
            value: d.arcLengthPosition,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.currentSpeed,
            value: d.currentSpeedMps,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.targetSpeed,
            value: d.targetSpeedMps,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.steeringCmd,
            value: d.steeringCmd,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.steeringRawRad,
            value: d.steeringRawRad,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.throttleCmd,
            value: d.throttleCmd,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.brakeCmd,
            value: d.brakeCmd,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.integrator,
            value: d.integrator,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.longitudinalSaturated,
            value: d.longitudinalSaturated ? 1 : 0,
            timeline_ns: timelineNs,
          },
        ]
        // Emit TextLog when controller mode changes (state timeline)
        if (d.controllerMode !== this.lastControllerMode) {
          this.lastControllerMode = d.controllerMode
          const label = CONTROLLER_MODE_LABELS[d.controllerMode] ?? `UNKNOWN(${d.controllerMode})`
          commands.push({
            type: 'state_change',
            entity_path: `${EntityPath.controllerMode}/state`,
            state: label,
            timeline_ns: timelineNs,
          })
        }
        return commands
      }
      case 'wheelStates': {
        const w = event.wheelStates
        const timelineNs = stampNsAsNumber(w.stampNs)
        return [
          {
            type: 'scalar',
            entity_path: EntityPath.wheelFlRpm,
            value: w.flRpm,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.wheelFrRpm,
            value: w.frRpm,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.wheelRlRpm,
            value: w.rlRpm,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.wheelRrRpm,
            value: w.rrRpm,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.wheelFlSteering,
            value: w.flSteeringAngle,
            timeline_ns: timelineNs,
          },
          {
            type: 'scalar',
            entity_path: EntityPath.wheelFrSteering,
            value: w.frSteeringAngle,
            timeline_ns: timelineNs,
          },
        ]
      }
      case 'simClock': {
        const timelineNs = stampNsAsNumber(event.stampNs)
        return [
          {
            type: 'scalar',
            entity_path: EntityPath.simTime,
            value: event.simTimeSec,
            timeline_ns: timelineNs,
          },
        ]
      }
      case 'status':
        return []
      case 'parameters':
        return this.parametersToCommands(event.params)
    }
  }

  private parametersToCommands(
    params: Array<{ name: string; value: number | boolean; updatedAt: number }>,
  ): WasmCommand[] {
    const commands: WasmCommand[] = []
    for (const p of params) {
      if (typeof p.value === 'number') {
        const timelineNs = Math.round(p.updatedAt * NANOSECONDS_PER_SECOND)
        commands.push({
          type: 'scalar',
          entity_path: `${EntityPath.params}/${p.name}`,
          value: p.value,
          timeline_ns: timelineNs,
        })
      }
    }
    if (params.length > 0) {
      const logLines = params
        .map(
          (p) =>
            `${p.name}=${typeof p.value === 'boolean' ? p.value : (p.value as number).toFixed(3)}`,
        )
        .join(', ')
      commands.push({
        type: 'text_log',
        entity_path: EntityPath.status,
        text: `params: ${logLines}`,
      })
    }
    return commands
  }

  private commandsToChunks(commands: WasmCommand[]): EncodedRerunChunk[] {
    const chunks: EncodedRerunChunk[] = []
    for (const command of commands) {
      chunks.push(...this.chunkFromBytes(this.wasm.encode_json(JSON.stringify(command))))
    }
    return chunks
  }

  private chunkFromBytes(bytes: Uint8Array): EncodedRerunChunk[] {
    return bytes.length > 0 ? [{ kind: 'rrd', bytes }] : []
  }
}

let wasmInitPromise: Promise<unknown> | null = null

export async function createBrowserRerunEncoder(
  recordingId?: string,
  recordingName?: string,
): Promise<BrowserRerunEncoder> {
  wasmInitPromise ??= initWasm()
  await wasmInitPromise
  return new WasmBrowserRerunEncoder(
    new RerunWasmEncoder(recordingId ?? 'prism-viz-rerun', recordingName ?? null),
  )
}

const BIGINT_SAFE = BigInt(Number.MAX_SAFE_INTEGER)

function stampNsAsNumber(stampNs: bigint | null): number {
  if (stampNs === null) return Date.now() * NANOSECONDS_PER_MILLISECOND
  if (stampNs > BIGINT_SAFE || stampNs < -BIGINT_SAFE) {
    console.warn(
      `Timestamp precision loss: nanosecond timestamp ${stampNs} exceeds ` +
        `Number.MAX_SAFE_INTEGER (${Number.MAX_SAFE_INTEGER}). Sub-nanosecond precision will be lost.`,
    )
  }
  return Number(stampNs)
}
