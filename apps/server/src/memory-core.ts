// Isomorphic memory core: types and an in-memory store shared by Node and the browser.
// The Node JSON-file implementation lives in memory.ts.
import historyJson from '../../../packages/fixtures/history.json'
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

export interface MemoryStore {
  doctor: DoctorMemory
  patient(id: string): PatientMemory
  lastVisit(id: string): VisitRecord | undefined
  lastBp(id: string): { value: string; date: string } | undefined
  addVisit(id: string, v: VisitRecord): void
  learn(heard: string, correct: string): void
  habit(rule: string): RuleHabit
  saveDoctor(): void
}

export const blankDoctor = (): DoctorMemory => ({ corrections: [], terms: [], habits: {} })

const fixtureHistory = historyJson as unknown as { history: Record<string, VisitRecord[]> }

/** Invented history so the demo patient has a past. Real Node storage overlays it in memory.ts. */
export function seededPatient(id: string): PatientMemory {
  return { id, visits: structuredClone(fixtureHistory.history[id] ?? []) }
}

export class InMemoryStore implements MemoryStore {
  doctor: DoctorMemory = blankDoctor()
  protected patients = new Map<string, PatientMemory>()

  patient(id: string): PatientMemory {
    let p = this.patients.get(id)
    if (!p) {
      p = seededPatient(id)
      this.patients.set(id, p)
    }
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
    this.patient(id).visits.push(v)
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
    // In memory only.
  }
}

/** "2026-11-12" → "12 Nov" */
export function shortDate(iso: string) {
  const d = new Date(iso + 'T12:00:00Z')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}
