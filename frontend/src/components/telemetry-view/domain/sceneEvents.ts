import type {
  CarDatum,
  ConnectionState,
  ControllerProbeDatum,
  WheelStatesDatum,
} from '../../../zenoh/types'

export type ParamState = { name: string; value: number | boolean; updatedAt: number }

export type SceneEvent =
  | { type: 'status'; state: ConnectionState; message: string; receivedAtMs: number }
  | { type: 'car'; car: CarDatum }
  | {
      type: 'controlCommand'
      throttle: number
      steering: number
      brake: number
      stampNs: bigint | null
    }
  | { type: 'extraInfo'; dooCounter: number; laps: number; stampNs: bigint | null }
  | { type: 'controllerProbe'; probe: ControllerProbeDatum }
  | { type: 'wheelStates'; wheelStates: WheelStatesDatum }
  | { type: 'simClock'; simTimeSec: number; stampNs: bigint | null }
  | { type: 'parameters'; params: ParamState[] }

export interface VisualizationSink {
  handleEvent(event: SceneEvent): void | Promise<void>
  dispose?(): void | Promise<void>
}
