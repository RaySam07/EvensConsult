// Isomorphic rule and fixture data. Everything here is a static JSON import so the
// same engine can run in Node and in the browser /try build; fs stays in rules.ts.
import drugsJson from '../../../../packages/rules/drugs.json'
import interactionsJson from '../../../../packages/rules/interactions.json'
import redflagsJson from '../../../../packages/rules/redflags.json'
import labsJson from '../../../../packages/rules/labs.json'
import terminologyJson from '../../../../packages/rules/terminology.json'
import patientsJson from '../../../../packages/fixtures/patients.json'
import menonJson from '../../../../eval/visits/menon.json'
import menonMisheardJson from '../../../../eval/visits/menon-misheard.json'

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

export interface LabRule {
  id: string
  lab: 'INR' | 'eGFR' | 'K'
  above: number
  recordClass: string
  spokenClass: string
  risk: string
  say: string
  source: string
  resolve: string[]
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

export interface VisitScript {
  patient: string
  utterances: { at: number; speaker: 'doctor' | 'patient'; text: string }[]
}

export const drugs = (drugsJson as unknown as { drugs: Drug[] }).drugs
const interactions = interactionsJson as unknown as { pairs: Pair[]; allergies: AllergyRule[] }
export const pairs = interactions.pairs
export const allergyRules = interactions.allergies
const flags = redflagsJson as unknown as { redflags: RedFlag[]; asks: AskRule[] }
export const redflags = flags.redflags
export const askRules = flags.asks
export const labRules = (labsJson as unknown as { labRules: LabRule[] }).labRules
export const patients = (patientsJson as unknown as { patients: Patient[] }).patients

export const drugById = new Map(drugs.map(d => [d.id, d]))

export const terminology = terminologyJson as unknown as {
  rxnorm: Record<string, { rxcui: string; name: string }>
  icd10cm: Record<string, { code: string; name: string }>
}

/** Every scripted visit the browser build is allowed to replay. */
export const visits: Record<string, VisitScript> = {
  menon: menonJson as unknown as VisitScript,
  'menon-misheard': menonMisheardJson as unknown as VisitScript,
}

export function loadVisit(name: string): VisitScript {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad visit name')
  const visit = visits[name]
  if (!visit) throw new Error(`unknown visit: ${name}`)
  return visit
}
