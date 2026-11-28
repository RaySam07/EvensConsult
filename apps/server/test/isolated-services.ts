import { demoSinks } from '../src/delivery'
import { DEMO_LAB_SENDER, demoLabsFor } from '../src/engine/labs'
import { InMemoryStore } from '../src/memory-core'
import type { SessionServices } from '../src/services'

/** Deterministic test services: fixture facts, in-memory history, and no process-wide integration state. */
export function isolatedServices(overrides: Partial<SessionServices> = {}): SessionServices {
  return {
    env: {},
    writeSttPrompt() {},
    memory: new InMemoryStore(),
    readLabs: patientId => demoLabsFor(patientId, DEMO_LAB_SENDER),
    demoSinks,
    sinks: demoSinks,
    ...overrides,
  }
}
