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
import allergyJson from '../../../../eval/visits/allergy.json'
import allergyMisheardJson from '../../../../eval/visits/allergy-misheard.json'
import redflagJson from '../../../../eval/visits/redflag.json'
import redflagMisheardJson from '../../../../eval/visits/redflag-misheard.json'
import missingJson from '../../../../eval/visits/missing.json'
import missingMisheardJson from '../../../../eval/visits/missing-misheard.json'
import controlJson from '../../../../eval/visits/control.json'
import controlMisheardJson from '../../../../eval/visits/control-misheard.json'
import okaforJson from '../../../../eval/visits/okafor.json'
import menonInrJson from '../../../../packages/fixtures/inbox/menon-inr.json'
import menonNewsletterJson from '../../../../packages/fixtures/inbox/menon-newsletter.json'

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

export interface AllergyClass {
  key: string
  label: string
  names: string[]
  /** Concise lens-safe relation phrase used after a matching medicine. */
  relation: string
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
  /** No booking and no record: whoever walks in with their own report. Age and sex come from the report. */
  walkIn?: boolean
}

export interface VisitScript {
  patient: string
  utterances: { at: number; speaker: 'doctor' | 'patient'; text: string }[]
}

export interface GmailPayload {
  mimeType?: string
  headers?: { name: string; value: string }[]
  body?: { data?: string }
  parts?: GmailPayload[]
}

export interface GmailMessage {
  id: string
  threadId?: string
  labelIds?: string[]
  snippet?: string
  payload?: GmailPayload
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

/** Drug-class allergy words Consult can structure without treating the class itself as a medicine. */
export const allergyClasses: AllergyClass[] = [
  { key: 'nsaid', label: 'NSAID', names: ['nsaid', 'nsaids', 'nonsteroidal anti-inflammatory', 'nonsteroidal anti inflammatory', 'non-steroidal anti-inflammatory', 'non steroidal anti inflammatory'], relation: 'is an NSAID' },
  { key: 'sulfa', label: 'Sulfa', names: ['sulfa', 'sulpha', 'sulfa drug', 'sulfa drugs', 'sulfonamide', 'sulfonamides', 'sulphonamide', 'sulphonamides'], relation: 'has sulfa' },
  { key: 'opioid', label: 'Opioid', names: ['opioid', 'opioids', 'opiate', 'opiates'], relation: 'is an opioid' },
  { key: 'macrolide', label: 'Macrolide', names: ['macrolide', 'macrolides'], relation: 'is a macrolide' },
  { key: 'tetracycline', label: 'Tetracycline', names: ['tetracycline', 'tetracyclines'], relation: 'is a tetracycline' },
]

export const drugById = new Map(drugs.map(d => [d.id, d]))

export const terminology = terminologyJson as unknown as {
  rxnorm: Record<string, { rxcui: string; name: string }>
  icd10cm: Record<string, { code: string; name: string }>
}

/** Every scripted visit the browser build is allowed to replay. */
export const visits: Record<string, VisitScript> = {
  menon: menonJson as unknown as VisitScript,
  'menon-misheard': menonMisheardJson as unknown as VisitScript,
  allergy: allergyJson as unknown as VisitScript,
  'allergy-misheard': allergyMisheardJson as unknown as VisitScript,
  redflag: redflagJson as unknown as VisitScript,
  'redflag-misheard': redflagMisheardJson as unknown as VisitScript,
  missing: missingJson as unknown as VisitScript,
  'missing-misheard': missingMisheardJson as unknown as VisitScript,
  control: controlJson as unknown as VisitScript,
  'control-misheard': controlMisheardJson as unknown as VisitScript,
  okafor: okaforJson as unknown as VisitScript,
}

/** Demo inbox fixtures keyed by patient, in the Gmail users.messages.get shape. */
export const inboxMessages: Record<string, GmailMessage[]> = {
  menon: [menonInrJson as unknown as GmailMessage, menonNewsletterJson as unknown as GmailMessage],
}

export function loadVisit(name: string): VisitScript {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad visit name')
  const visit = visits[name]
  if (!visit) throw new Error(`unknown visit: ${name}`)
  return visit
}
