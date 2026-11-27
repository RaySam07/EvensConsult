// Memory: what Consult keeps between visits, on the clinic's own machine (never in the repo).
//   patients/<id>.json  every closed visit: what was said, the plan, vitals, what changed
//   doctor.json         how this doctor works: fixes they taught, their words, how they handle suggestions
// Audio is never kept. A visit is written only when the doctor closes it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { repoRoot } from './engine/rules'
import type { Learned } from './engine/recalibrate'

export interface VisitRecord {
  date: string // ISO day
  reason?: string
  said: string[] // the patient's story, as it was on the lens
  obs: string[] // e.g. "BP 138/86"
  plans: string[]
  orders: string[]
  followup?: string
  notes?: string[] // anything the doctor asked to remember
}

export interface PatientMemory {
  id: string
  visits: VisitRecord[]
}

export interface RuleHabit {
  shown: number
  dismissed: number // handled without the doctor acting on it
  acted: number
}

export interface DoctorMemory {
  corrections: Learned[]
  terms: string[]
  habits: Record<string, RuleHabit>
}

const blankDoctor = (): DoctorMemory => ({ corrections: [], terms: [], habits: {} })

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(data, null, 2))
}

export class Memory {
  readonly dir: string
  readonly enabled: boolean
  doctor: DoctorMemory
  private patients = new Map<string, PatientMemory>()

  constructor(dir = process.env.MEMORY_DIR ?? resolve(repoRoot, '.local/memory')) {
    this.enabled = process.env.MEMORY !== 'off'
    this.dir = dir
    this.doctor = this.enabled ? readJson(resolve(dir, 'doctor.json'), blankDoctor()) : blankDoctor()
  }

  patient(id: string): PatientMemory {
    let p = this.patients.get(id)
    if (p) return p
    const file = resolve(this.dir, 'patients', `${id}.json`)
    p = this.enabled && existsSync(file) ? readJson<PatientMemory>(file, { id, visits: [] }) : seed(id)
    this.patients.set(id, p)
    return p
  }

  lastVisit(id: string): VisitRecord | undefined {
    return this.patient(id).visits.at(-1)
  }

  /** The most recent blood pressure on file, if any. */
  lastBp(id: string): { value: string; date: string } | undefined {
    for (const v of [...this.patient(id).visits].reverse()) {
      const bp = v.obs.find(o => o.startsWith('BP '))
      if (bp) return { value: bp.slice(3), date: v.date }
    }
  }

  addVisit(id: string, v: VisitRecord) {
    const p = this.patient(id)
    p.visits.push(v)
    if (this.enabled) writeJson(resolve(this.dir, 'patients', `${id}.json`), p)
  }

  learn(heard: string, correct: string) {
    const h = heard.trim()
    const c = correct.trim()
    if (!h || !c || h.toLowerCase() === c.toLowerCase()) return
    const found = this.doctor.corrections.find(x => x.heard.toLowerCase() === h.toLowerCase())
    if (found) {
      found.correct = c
      found.count++
    } else this.doctor.corrections.push({ heard: h, correct: c, count: 1 })
    for (const w of c.split(/\s+/)) if (w.length >= 4 && !this.doctor.terms.includes(w)) this.doctor.terms.push(w)
    this.saveDoctor()
  }

  habit(rule: string): RuleHabit {
    return (this.doctor.habits[rule] ??= { shown: 0, dismissed: 0, acted: 0 })
  }

  saveDoctor() {
    if (this.enabled) writeJson(resolve(this.dir, 'doctor.json'), this.doctor)
  }
}

/** Invented history so the demo patient has a past. Replaced by real visits once one is closed. */
function seed(id: string): PatientMemory {
  const all = readJson<{ history: Record<string, VisitRecord[]> }>(resolve(repoRoot, 'packages/fixtures/history.json'), { history: {} })
  return { id, visits: structuredClone(all.history[id] ?? []) }
}

/** "2026-11-12" → "12 Nov" */
export function shortDate(iso: string) {
  const d = new Date(iso + 'T12:00:00Z')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}
