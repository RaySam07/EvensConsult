// Node implementations of the session's platform services.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { repoRoot } from './engine/rules'
import { DEMO_LAB_SENDER, demoLabsFor } from './engine/labs'
import { patients } from './engine/rules-data'
import { nodeDemoSinks } from './delivery-node'
import { cachedLabs, cachedLastVisit, cachedSchedule, integrationSinks } from './integrations/runtime'
import { Memory } from './memory'
import type { SessionServices } from './services'

/** The prompt file the Whisper worker re-reads: this patient's medicines and the doctor's own words. */
export const STT_PROMPT_FILE = resolve(repoRoot, '.local/stt-prompt.txt')

const memories = new Map<string, Memory>()

function sharedMemory() {
  const dir = process.env.MEMORY_DIR ?? resolve(repoRoot, '.local/memory')
  const enabled = process.env.MEMORY !== 'off'
  const key = `${enabled ? 'on' : 'off'}:${dir}`
  let memory = memories.get(key)
  if (!memory) {
    memory = new Memory(dir, enabled)
    memories.set(key, memory)
  }
  return memory
}

export function nodeServices(): SessionServices {
  const memoryOn = process.env.MEMORY !== 'off'
  let realSinks: ReturnType<typeof integrationSinks> | undefined
  return {
    env: process.env,
    memory: sharedMemory(),
    readLabs: patientId => {
      const patient = patients.find(p => p.id === patientId)
      return patient ? cachedLabs(patient, process.env) : demoLabsFor(patientId, process.env.LAB_SENDER || DEMO_LAB_SENDER)
    },
    readSchedule: patient => cachedSchedule(patient),
    readLastVisit: patient => cachedLastVisit(patient),
    demoSinks: nodeDemoSinks,
    sinks: () => (realSinks ??= integrationSinks(process.env, fetch, nodeDemoSinks)),
    writeSttPrompt(text) {
      if (!memoryOn) return
      try {
        mkdirSync(dirname(STT_PROMPT_FILE), { recursive: true })
        writeFileSync(STT_PROMPT_FILE, text)
      } catch {
        // The worker keeps its default prompt.
      }
    },
  }
}
