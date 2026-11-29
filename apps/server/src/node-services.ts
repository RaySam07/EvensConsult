// Node implementations of the session's platform services.
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hardenFile } from './secure-file'
import { dirname, resolve } from 'node:path'
import { repoRoot } from './engine/rules'
import { DEMO_LAB_SENDER, demoLabsFor } from './engine/labs'
import { patients } from './engine/rules-data'
import { nodeDemoSinks } from './delivery-node'
import { availabilityService, cachedLabs, cachedLastVisit, cachedSchedule, integrationSinks } from './integrations/runtime'
import { Memory } from './memory'
import { noteHtml, renderPdf } from './note-pdf'
import { ReportDesk } from './reports-desk'
import type { ReportsView } from '../../../packages/protocol/index'
import type { AuditEvent, SessionServices } from './services'

/** The prompt file the Whisper worker re-reads: this patient's medicines and the doctor's own words. */
export const STT_PROMPT_FILE = resolve(repoRoot, '.local/stt-prompt.txt')


export const AUDIT_FILE = resolve(repoRoot, '.local/audit.jsonl')
const auditTails = new Map<string, string>()

function auditFile(env: NodeJS.ProcessEnv) {
  return env.CONSULT_AUDIT_FILE ?? AUDIT_FILE
}

function auditHash(previous: string, entry: Record<string, unknown>) {
  return createHash('sha256').update(`${previous}:${JSON.stringify(entry)}`).digest('hex')
}

function writeAudit(env: NodeJS.ProcessEnv, event: AuditEvent) {
  // MEMORY=off keeps tests and throwaway smoke runs clean unless an explicit audit file is requested.
  if (!env.CONSULT_AUDIT_FILE && env.MEMORY === 'off') return
  try {
    const file = auditFile(env)
    mkdirSync(dirname(file), { recursive: true })
    let previous = auditTails.get(file)
    if (!previous && existsSync(file)) {
      const lines = readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)
      previous = lines.length ? JSON.parse(lines.at(-1)!).hash : 'genesis'
    }
    previous ??= 'genesis'
    const entry = { at: new Date().toISOString(), ...event }
    const hash = auditHash(previous, entry)
    appendFileSync(file, `${JSON.stringify({ ...entry, previous, hash })}\n`, { mode: 0o600 })
    hardenFile(file)
    auditTails.set(file, hash)
  } catch {
    // Audit failure must never interrupt care or delivery; deployment monitoring should inspect the file.
  }
}


export function readAuditEntries(env: NodeJS.ProcessEnv, limit = 100) {
  try {
    const file = auditFile(env)
    if (!existsSync(file)) return []
    return readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .slice(-limit)
      .map(line => JSON.parse(line))
  } catch {
    return []
  }
}

/** Verify the whole local audit chain and its privacy boundary. */
export function verifyAudit(env: NodeJS.ProcessEnv) {
  const file = auditFile(env)
  if (!existsSync(file)) return { valid: true, count: 0, tail: 'genesis' }
  const forbidden = ['transcript', 'soap', 'letterBody', 'body', 'text']
  let previous = 'genesis'
  let count = 0
  try {
    for (const line of readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)) {
      count++
      const parsed = JSON.parse(line)
      const { previous: seen, hash, ...entry } = parsed
      const expected = auditHash(previous, entry)
      if (seen !== previous || hash !== expected) throw new Error(`line ${count}: hash chain mismatch`)
      for (const key of forbidden) if (key in entry) throw new Error(`line ${count}: forbidden content field ${key}`)
      previous = hash
    }
    return { valid: true, count, tail: previous }
  } catch (error) {
    return { valid: false, count, tail: previous, error: error instanceof Error ? error.message : String(error) }
  }
}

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

const reportListeners = new Set<(view: ReportsView) => void>()

/** One desk per server: Telegram, the studio and the demo fixtures all file into it. */
export const reportDesk = new ReportDesk(process.env, fetch, view => {
  for (const fn of reportListeners) fn(view)
})

export function onReports(fn: (view: ReportsView) => void) {
  reportListeners.add(fn)
  return () => reportListeners.delete(fn)
}

export function nodeServices(): SessionServices {
  const memoryOn = process.env.MEMORY !== 'off'
  // Off unless CONSULT_AVAILABILITY=calendar|demo; when unset the services object is unchanged.
  const checkAvailability = availabilityService(process.env, fetch)
  return {
    ...(checkAvailability ? { checkAvailability } : {}),
    env: process.env,
    memory: sharedMemory(),
    readLabs: patientId => {
      const patient = patients.find(p => p.id === patientId)
      return patient ? cachedLabs(patient, process.env) : demoLabsFor(patientId, process.env.LAB_SENDER || DEMO_LAB_SENDER)
    },
    readReports: patientId => reportDesk.view(patientId),
    moveReports: (from, to) => reportDesk.move(from, to),
    readSchedule: patient => cachedSchedule(patient),
    readLastVisit: patient => cachedLastVisit(patient),
    demoSinks: nodeDemoSinks,
    // the PDF note is printed at send time from the approved note and goes to Notion with it
    sinks: () => integrationSinks(process.env, fetch, nodeDemoSinks, undefined, async o => {
      if (!o.note.points) throw new Error('no note points')
      return renderPdf(noteHtml(o, { ...o.note.points, when: new Date() }), process.env)
    }),
    audit: event => writeAudit(process.env, event),
    writeSttPrompt(text) {
      if (!memoryOn) return
      try {
        mkdirSync(dirname(STT_PROMPT_FILE), { recursive: true })
        writeFileSync(STT_PROMPT_FILE, text, { mode: 0o600 })
        hardenFile(STT_PROMPT_FILE)
      } catch {
        // The worker keeps its default prompt.
      }
    },
  }
}
