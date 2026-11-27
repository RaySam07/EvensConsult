import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
export const repoRoot = resolve(here, '../../../..')

function load<T>(rel: string): T {
  return JSON.parse(readFileSync(resolve(repoRoot, rel), 'utf8')) as T
}

export interface Drug {
  id: string
  label: string
  names: string[]
  classes: string[]
}

export interface Pair {
  id: string
  a: string
  b: string
  requireB?: string
  risk: string
  say: string
  source: string
  resolve: string[]
}

export interface AllergyRule {
  id: string
  allergy: string
  class: string
  risk: string
  say: string
  source: string
  resolve: string[]
}

export interface RedFlag {
  id: string
  all?: string[]
  any?: string[]
  record?: string
  verb: 'Check' | 'Ask'
  text: string
  risk: string
  source: string
  resolve: string[]
}

export interface AskRule {
  id: string
  after: string
  delay: number
  text: string
  asked: string[]
  noRecord?: 'allergies'
}

export interface Patient {
  id: string
  name: string
  age: number
  email: string
  language: string
  slot: string
  reason: string
  medicines: { drug: string; text: string }[]
  allergies: string[]
}

export const drugs = load<{ drugs: Drug[] }>('packages/rules/drugs.json').drugs
const interactions = load<{ pairs: Pair[]; allergies: AllergyRule[] }>('packages/rules/interactions.json')
export const pairs = interactions.pairs
export const allergyRules = interactions.allergies
const flags = load<{ redflags: RedFlag[]; asks: AskRule[] }>('packages/rules/redflags.json')
export const redflags = flags.redflags
export const askRules = flags.asks
export const patients = load<{ patients: Patient[] }>('packages/fixtures/patients.json').patients

export const drugById = new Map(drugs.map(d => [d.id, d]))

export const terminology = load<{
  rxnorm: Record<string, { rxcui: string; name: string }>
  icd10cm: Record<string, { code: string; name: string }>
}>('packages/rules/terminology.json')

export function loadVisit(name: string): { patient: string; utterances: { at: number; speaker: 'doctor' | 'patient'; text: string }[] } {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad visit name')
  return load(`eval/visits/${name}.json`)
}
