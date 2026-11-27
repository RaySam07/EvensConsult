import type { Sink } from './delivery'
import type { LabResult } from './engine/labs'
import type { MemoryStore } from './memory-core'

/** Platform services the session needs. Node and the browser provide different implementations. */
export interface SessionServices {
  env: Record<string, string | undefined>
  writeSttPrompt(text: string): void
  memory: MemoryStore
  /** Patient labs known before the visit. Demo services read fixtures; real services read Gmail. */
  readLabs?(patientId: string): LabResult[]
  /** Platform-specific demo sinks. When absent, the browser-safe no-op demo sinks are used. */
  demoSinks?(): Sink[]
}
