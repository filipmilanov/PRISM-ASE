import type { SceneEvent, ParamState } from './sceneEvents'
import type { CarDatum, ConnectionState, ControllerProbeDatum, WheelStatesDatum } from '../../../zenoh/types'

export type SceneSnapshot = {
  connection: {
    state: ConnectionState
    message: string
    updatedAtMs: number | null
  }
  car: CarDatum | null
  controlCommand: { throttle: number; steering: number; brake: number } | null
  extraInfo: { dooCounter: number; laps: number } | null
  controllerProbe: ControllerProbeDatum | null
  wheelStates: WheelStatesDatum | null
  simTimeSec: number | null
  parameters: Map<string, ParamState>
}

export class SceneState {
  private snapshot: SceneSnapshot = {
    connection: {
      state: 'connecting',
      message: 'Waiting for browser startup',
      updatedAtMs: null,
    },
    car: null,
    controlCommand: null,
    extraInfo: null,
    controllerProbe: null,
    wheelStates: null,
    simTimeSec: null,
    parameters: new Map(),
  }

  apply(event: SceneEvent): { snapshot: SceneSnapshot; changed: boolean } {
    switch (event.type) {
      case 'status':
        this.snapshot = {
          ...this.snapshot,
          connection: {
            state: event.state,
            message: event.message,
            updatedAtMs: event.receivedAtMs,
          },
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'car':
        if (
          this.snapshot.car?.stampNs !== null &&
          event.car.stampNs !== null &&
          this.snapshot.car?.stampNs === event.car.stampNs
        ) {
          return { snapshot: this.getSnapshot(), changed: false }
        }
        this.snapshot = {
          ...this.snapshot,
          car: event.car,
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'controlCommand':
        this.snapshot = {
          ...this.snapshot,
          controlCommand: {
            throttle: event.throttle,
            steering: event.steering,
            brake: event.brake,
          },
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'extraInfo':
        this.snapshot = {
          ...this.snapshot,
          extraInfo: {
            dooCounter: event.dooCounter,
            laps: event.laps,
          },
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'controllerProbe':
        this.snapshot = {
          ...this.snapshot,
          controllerProbe: event.probe,
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'wheelStates':
        this.snapshot = {
          ...this.snapshot,
          wheelStates: event.wheelStates,
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'simClock':
        this.snapshot = {
          ...this.snapshot,
          simTimeSec: event.simTimeSec,
        }
        return { snapshot: this.getSnapshot(), changed: true }
      case 'parameters': {
        const next = new Map(this.snapshot.parameters)
        for (const p of event.params) {
          next.set(p.name, p)
        }
        this.snapshot = { ...this.snapshot, parameters: next }
        return { snapshot: this.getSnapshot(), changed: true }
      }
    }
  }

  getSnapshot(): SceneSnapshot {
    return {
      ...this.snapshot,
      connection: { ...this.snapshot.connection },
      controlCommand: this.snapshot.controlCommand
        ? { ...this.snapshot.controlCommand }
        : null,
      extraInfo: this.snapshot.extraInfo
        ? { ...this.snapshot.extraInfo }
        : null,
      controllerProbe: this.snapshot.controllerProbe
        ? { ...this.snapshot.controllerProbe }
        : null,
      wheelStates: this.snapshot.wheelStates
        ? { ...this.snapshot.wheelStates }
        : null,
      parameters: new Map(this.snapshot.parameters),
    }
  }
}
