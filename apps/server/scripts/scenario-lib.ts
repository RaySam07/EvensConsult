// Shared by the text and live scenario runners: the bank, what a run records, and the checks.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Insight, VisitOutputs } from '../../../packages/protocol/index'
import { soundKey } from '../src/engine/recalibrate'

export type Line = ['D' | 'P', string] | { tap: string }

export interface Expect {
  identity?: 'confirmed'
  finalPatient?: string
  /** a walk-in: the name the visit ended up under (matched by sound: Whisper may write Ryan for Rayan) */
  finalName?: string
  leads?: [string, string][]
  shown?: string[]
  never?: string[]
  neverVerbs?: string[]
  bullets?: string[]
  orders?: string[]
  plans?: string[]
  notPlans?: string[]
  obs?: string[]
  followup?: string
  basis?: [string, string][]
}

export interface Scenario {
  id: string
  title: string
  patient: string
  lines: Line[]
  expect: Expect
}

export function loadBank(root: string): Scenario[] {
  return JSON.parse(readFileSync(resolve(root, 'eval/scenarios/bank.json'), 'utf8')).scenarios
}

/** What one run of a visit produced. */
export interface Run {
  id: string
  leads: Map<string, Insight> // every lead ever raised, latest state
  shown: string[] // suggestions that reached the lens, in order
  bullets: Set<string>
  plans: string[]
  orders: string[]
  obs: string[]
  followup?: string
  finalPatient: string
  finalName?: string
  idConfirmed: boolean
  outputs?: VisitOutputs
  heard?: { at: number; speaker: string; text: string; ms?: number }[]
  /** sentences given to the wrong speaker, of `sentences` */
  misattributed?: number
  sentences?: number
}

export function newRun(id: string, patient: string): Run {
  return { id, leads: new Map(), shown: [], bullets: new Set(), plans: [], orders: [], obs: [], finalPatient: patient, idConfirmed: false }
}

export function check(s: Scenario, r: Run): string[] {
  const e = s.expect
  const fails: string[] = []
  const leads = [...r.leads.values()]
  const lower = (x: string) => x.toLowerCase()
  for (const [verb, text] of e.leads ?? []) {
    if (!leads.some(l => l.verb === verb && l.text.includes(text))) fails.push(`missing lead ${verb}: ${text}`)
  }
  for (const t of e.shown ?? []) if (!r.shown.some(x => x.includes(t))) fails.push(`never on lens: ${t}`)
  for (const t of e.never ?? []) {
    const hit = leads.find(l => lower(l.text).includes(lower(t))) ?? [...r.bullets].find(b => lower(b).includes(lower(t)))
    if (hit) fails.push(`unwanted: ${typeof hit === 'string' ? hit : `${hit.verb}: ${hit.text}`}`)
  }
  for (const v of e.neverVerbs ?? []) for (const l of leads.filter(l => l.verb === v)) fails.push(`unwanted ${v}: ${l.text}`)
  for (const b of e.bullets ?? []) if (![...r.bullets].some(x => x.includes(b))) fails.push(`missing line: ${b}`)
  for (const o of e.orders ?? []) if (!r.orders.some(x => x.includes(o))) fails.push(`missing order: ${o}`)
  for (const p of e.plans ?? []) if (!r.plans.some(x => x.toLowerCase().includes(p.toLowerCase()))) fails.push(`missing plan: ${p}`)
  // "Start amlodipine" also forbids "Start amlodipine 5 mg once daily"
  for (const p of e.notPlans ?? []) if (r.plans.some(x => x.toLowerCase() === p.toLowerCase() || x.toLowerCase().startsWith(`${p.toLowerCase()} `))) fails.push(`wrong plan: ${p}`)
  for (const o of e.obs ?? []) if (!r.obs.some(x => x.includes(o))) fails.push(`missing reading: ${o}`)
  if (e.followup && r.followup !== e.followup) fails.push(`follow-up "${r.followup ?? '-'}" not "${e.followup}"`)
  if (e.identity === 'confirmed' && !r.idConfirmed) fails.push('name not confirmed')
  if (e.finalPatient && r.finalPatient !== e.finalPatient) fails.push(`record is ${r.finalPatient}, not ${e.finalPatient}`)
  if (e.finalName && soundKey((r.finalName ?? '').split(' ')[0]) !== soundKey(e.finalName.split(' ')[0])) fails.push(`record is in the name of ${r.finalName || 'nobody'}, not ${e.finalName}`)
  for (const [text, why] of e.basis ?? []) {
    const l = leads.find(x => x.text.includes(text))
    if (!l || !(l.basis.risk ?? '').includes(why)) fails.push(`basis of "${text}" lacks "${why}"`)
  }
  for (const l of leads) if (l.text.length > 40) fails.push(`too long for the lens (${l.text.length}): ${l.text}`)
  return fails
}

export function pad(s: string, n: number) {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length)
}
