import type { Sample, Session, Subscriber } from '@eclipse-zenoh/zenoh-ts'

// Fire-and-forget undeclare; generation counter silences stale callbacks.

export interface SubscriptionScope {
  declare(label: string, keyExpr: string, handler: (sample: Sample) => void): Promise<void>
  deactivate(): void
}

class ManagedSubscriptionScope implements SubscriptionScope {
  private active = true
  private generation = 0
  private subscribers: Subscriber[] = []

  constructor(
    private readonly session: Session,
    private readonly ownerLabel: string,
  ) {}

  async declare(label: string, keyExpr: string, handler: (sample: Sample) => void): Promise<void> {
    if (!this.active) return
    const generation = this.generation
    const subscriber = await this.session.declareSubscriber(keyExpr, {
      handler: (sample: Sample) => {
        if (!this.active || generation !== this.generation) return
        handler(sample)
      },
    })
    if (!this.active || generation !== this.generation) {
      // Scope disposed during declaration: fire-and-forget undeclare.
      void subscriber.undeclare().catch(() => {})
      return
    }
    void this.ownerLabel
    void label
    this.subscribers.push(subscriber)
  }

  deactivate(): void {
    this.active = false
    this.generation += 1
    const subscribers = this.subscribers
    this.subscribers = []
    for (const subscriber of subscribers) {
      void subscriber.undeclare().catch(() => {})
    }
  }
}

export function createSubscriptionScope(session: Session, ownerLabel: string): SubscriptionScope {
  return new ManagedSubscriptionScope(session, ownerLabel)
}
