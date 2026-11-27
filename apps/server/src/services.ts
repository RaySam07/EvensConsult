import type { Sink } from './delivery'
import type { MemoryStore } from './memory-core'

/** Platform services the session needs. Node and the browser provide different implementations. */
export interface SessionServices {
  env: Record<string, string | undefined>
  writeSttPrompt(text: string): void
  memory: MemoryStore
  /** Platform-specific demo sinks. When absent, the browser-safe no-op demo sinks are used. */
  demoSinks?(): Sink[]
}
