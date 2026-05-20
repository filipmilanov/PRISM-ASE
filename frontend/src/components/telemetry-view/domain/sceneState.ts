import type { SceneEvent } from './sceneEvents'
import type { CarDatum, ConeDatum, ConnectionState, Point2D } from '../../../zenoh/types'

export type TopicName = 'cones' | 'centerline' | 'carstate'

export type TopicFreshness = Record<TopicName, number | null>

export type SceneSnapshot = {
  connection: {
    state: ConnectionState
    message: string
    updatedAtMs: number | null
  }
  cones: ConeDatum[]
  centerline: Point2D[]
  car: CarDatum | null
  topicFreshness: TopicFreshness
  coneHash: string | null
  centerlineHash: string | null
}

export class SceneState {
  private snapshot: SceneSnapshot = {
    connection: {
      state: 'connecting',
      message: 'Waiting for browser startup',
      updatedAtMs: null,
    },
    cones: [],
    centerline: [],
    car: null,
    topicFreshness: {
      cones: null,
      centerline: null,
      carstate: null,
    },
    coneHash: null,
    centerlineHash: null,
  }

  apply(event: SceneEvent, nowMs = Date.now()): { snapshot: SceneSnapshot; changed: boolean } {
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
      case 'cones': {
        const coneHash = hashCones(event.cones)
        if (coneHash === this.snapshot.coneHash) {
          return { snapshot: this.getSnapshot(), changed: false }
        }
        this.snapshot = {
          ...this.snapshot,
          cones: event.cones,
          coneHash,
          topicFreshness: { ...this.snapshot.topicFreshness, cones: nowMs },
        }
        return { snapshot: this.getSnapshot(), changed: true }
      }
      case 'centerline': {
        const centerlineHash = hashPath(event.path)
        if (centerlineHash === this.snapshot.centerlineHash) {
          return { snapshot: this.getSnapshot(), changed: false }
        }
        this.snapshot = {
          ...this.snapshot,
          centerline: event.path,
          centerlineHash,
          topicFreshness: { ...this.snapshot.topicFreshness, centerline: nowMs },
        }
        return { snapshot: this.getSnapshot(), changed: true }
      }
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
          topicFreshness: { ...this.snapshot.topicFreshness, carstate: nowMs },
        }
        return { snapshot: this.getSnapshot(), changed: true }
    }
  }

  getSnapshot(): SceneSnapshot {
    return {
      ...this.snapshot,
      connection: { ...this.snapshot.connection },
      cones: [...this.snapshot.cones],
      centerline: [...this.snapshot.centerline],
      topicFreshness: { ...this.snapshot.topicFreshness },
    }
  }
}

export function hashCones(cones: ConeDatum[]): string {
  return cones
    .map((cone) =>
      [
        stableNumber(cone.x),
        stableNumber(cone.y),
        cone.color,
        cone.confidence === undefined ? '' : stableNumber(cone.confidence),
      ].join(','),
    )
    .join('|')
}

export function hashPath(path: Point2D[]): string {
  return path.map((point) => `${stableNumber(point.x)},${stableNumber(point.y)}`).join('|')
}

function stableNumber(value: number): string {
  return value.toFixed(4)
}
