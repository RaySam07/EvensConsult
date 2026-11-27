import { demoLabsFor } from './engine/labs'
import { InMemoryStore } from './memory-core'
import type { SessionServices } from './services'

const memory = new InMemoryStore()

/** Browser services for /try: no filesystem, no environment, memory in the page only. */
export function defaultServices(): SessionServices {
  return {
    env: {},
    writeSttPrompt() {
      // No Whisper worker in the browser demo.
    },
    memory,
    readLabs: patientId => demoLabsFor(patientId),
  }
}
