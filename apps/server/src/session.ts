// One consultation, from brief to sent. The glasses only draw what this emits.
//
// Three loops keep it right:
//   recalibration  every sentence is corrected before it is read (learned fixes, sounds-like medicines),
//                  and a doctor's edit rebuilds the whole visit from the corrected transcript
//   memory         the patient's past visits feed the brief and the lens; the visit is written at close;
//                  the doctor's fixes and habits are kept between visits
//   instant        a safety note can fire from the live partial, before the sentence ends
import type { Bullet, CaseView, CloseItem, Coded, Delivery, DocKind, DocView, Gesture, Insight, LensState, LiveLink, MemoryView, MenuAction, ReportsView, Screen, ServerMsg, SpeakerMode, TranscriptFix, Utterance, VisitOutputs } from '../../../packages/protocol/index'
import { Extractor, SYMPTOM_TAGS, allergenKey, findDrugs, lineIsAbout, obsOf, parseFollowup, planAction, planKey, short, type Speaker, type Vital } from './engine/extract'
import type { ReadOutcome, ReadResult } from './reader/read'
import { docLabel, factsFrom, whose } from './reader/ingest'
import { candidates, choose, clock, isResolved, isTeratogen, type Candidate, type VisitFacts } from './engine/safety'
import { emptyInvestigation } from './engine/investigate'
import { hearIdentity, matchPatient, type Heard } from './engine/identity'
import { guessSpeaker, type Turn } from './engine/speaker'
import type { LabResult } from './engine/labs'
import { correlate, cueCandidates, handledByDoctor, shortDay, usable } from './engine/reports'
import type { NoteData } from './note-pdf'
import { sameSymptom, type Finding, type LiveDraft } from './engine/live'
import { aiName } from './integrations/deepseek'
import { allergyClasses, askRules, drugById, drugs as allDrugs, loadVisit, patients, terminology, type Patient } from './engine/rules-data'
import { Lexicon, learnFromEdit, recalibrate } from './engine/recalibrate'
import { shortDate, type Person } from './memory-core'
import { buildOutputs, letterLanguage, openLeads } from './outputs'
import { demoSinks, type Sink } from './delivery'
import { rewriteOutputs } from './integrations/writer'
import { availabilityText, confirmedFollowup, followupDay } from './engine/availability'
import { letterFactsFrom, writeLetter, type Letter, type LetterFacts, type LetterResult } from './llm/letter'
import { defaultServices } from '#platform-services'
import type { SessionServices } from './services'


export { guessSpeaker } from './engine/speaker'

function closeOrder(lower: string) {
  return /\b(cbc|complete blood count)\b/.test(lower)
    ? 'CBC'
    : /\becg\b|\belectrocardiogram\b/.test(lower)
      ? 'ECG'
      : /\b(blood tests?|bloods|blood count|fbc)\b/.test(lower)
        ? 'Blood tests'
        : /\bx-?ray\b/.test(lower)
          ? 'X-ray'
          : undefined
}

function closeTargets(lower: string) {
  return {
    letter: /letter|patient/.test(lower),
    followup: /follow/.test(lower),
    orders: /order|ecg|cbc|blood tests?|bloods|blood count|fbc|x-?ray/.test(lower),
    note: /note/.test(lower),
    order: closeOrder(lower),
  }
}

function moveCommandWhen(lower: string) {
  if (!/^(move|change)\b/.test(lower) || !/follow|appointment|visit|\bit\b/.test(lower)) return undefined
  return parseFollowup(lower.replace(/^(move|change)(?: the)?(?: follow[- ]?up| appointment| visit| it)?(?: to)?/, ''))
}

const ASSESSMENT_COMMAND = /^\s*(?:assessment|impression)\b\s*(?:[:,]|is\b)?\s*([\s\S]*)$/i

/**
 * "Assessment: exertional chest tightness, to investigate" on the close screen. Returns the doctor's
 * words as said, only normalised: control characters stripped, whitespace collapsed, capped at 300.
 */
function dictatedAssessment(text: string) {
  const rest = text.match(ASSESSMENT_COMMAND)?.[1]
  if (rest === undefined) return undefined
  const clean = rest.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300).trim()
  return /[\p{L}\p{N}]/u.test(clean) ? clean : undefined
}

/** Exact close-edit shapes. Live one-microphone attribution can treat these imperatives as doctor speech. */
function looksLikeCloseCommand(text: string) {
  if (dictatedAssessment(text) !== undefined) return true
  const lower = text.trim().toLowerCase()
  if (!/^(move|change|no|skip|add|cancel)\b/.test(lower)) return false
  if (moveCommandWhen(lower)) return true
  const targets = closeTargets(lower)
  if (/^(no|skip|cancel)\b/.test(lower)) return targets.letter || targets.followup || targets.orders || targets.note
  if (/^add\b/.test(lower)) return !!targets.order || targets.letter || targets.followup
  return false
}

type Listener = (msg: ServerMsg) => void

function compactSentLabel(label: string) {
  return label.replace(/^Follow-up (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (am|pm)$/i, (_, day: string, part: string) => `Follow-up ${day.slice(0, 3)} ${part}`)
}

function fit(s: string, max: number) {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…'
}

function deliveryState(d: Delivery) {
  return d.status === 'sent' ? 'done' : d.status === 'drafted' ? 'draft' : d.status === 'pending' ? '…' : d.status
}

const SAFE_AUDIT_DELIVERY_DETAIL = /^(Gmail draft|SMTP sent|Gmail sent)( · Notion page)?$|^SMTP \.ics invite$|^Google Calendar$|^No follow-up$|^No letter$/

/** Audit metadata must not mirror provider errors: they can echo endpoints, recipients or payload fragments. */
function auditDeliveryDetail(detail?: string) {
  if (!detail) return undefined
  return SAFE_AUDIT_DELIVERY_DETAIL.test(detail) ? detail : 'provider error detail withheld'
}

function briefName(p: Patient) {
  const base = Number.isFinite(p.age) && p.age ? `${p.name}, ${p.age}` : p.name
  if (!p.allergies.length) return fit(base, 36)
  const first = p.allergies[0]
  const allergyList = p.allergies.length === 1 ? first : `${first} +${p.allergies.length - 1}`
  let suffix = ` · allergy: ${allergyList}`
  if ((base + suffix).length > 36) suffix = ` · ⚠ ${first}`
  return fit(base + suffix, 36)
}

export function takesLine(labels: string[]) {
  if (!labels.length) return 'None recorded'
  for (let count = labels.length; count >= 0; count--) {
    const head = labels.slice(0, count).join(' · ')
    const remaining = labels.length - count
    const line = remaining ? (head ? `${head} +${remaining}` : `+${remaining}`) : head
    if (line.length <= 30) return line
  }
  return `+${labels.length}`
}

function labLine(labs: VisitFacts['record']['labs']): [string, string] | undefined {
  const sorted = [...labs].sort((a, b) => (a.date === b.date ? a.knownAt - b.knownAt : a.date < b.date ? -1 : 1))
  const lab = [...sorted].reverse().find(l => l.name === 'INR') ?? sorted.at(-1)
  if (!lab) return
  return [`${lab.name} ${lab.value} · ${shortDate(lab.date)}`, lab.source]
}

const allDrugsByLabel = new Map(allDrugs.map(d => [d.label.toLowerCase(), d]))

/** A document or photo added to this visit. Only what was read is kept, never the file. */
export interface DocRecord {
  id: string
  name: string
  kind: DocKind
  label: string
  /** visit time when it was added */
  at: number
  status: DocView['status']
  lines: string[]
  read?: ReadResult
  by?: 'live' | 'mock'
  model?: string
  error?: string
  cost?: { usd: number; estimate: boolean }
  /** the day it was read, so a result's age is judged against that day */
  today?: string
}

/** "New patient" on today's list: whoever says their name becomes the visit's patient. */
export const NEW_ID = 'new'
const newPatient: Patient = { id: NEW_ID, name: 'New patient', full: '', age: NaN, dob: '', email: '', language: 'English', slot: 'Walk-in', reason: 'Say your name to begin', medicines: [], allergies: [], conditions: [], walkIn: true }

/** Someone remembered from an earlier visit, as a patient on today's list: what they told us is their record now. */
export function personPatient(p: Person): Patient {
  return {
    id: p.id,
    name: p.full.split(/\s+/)[0],
    full: p.full,
    age: p.age ?? NaN,
    sex: p.sex,
    dob: p.dob ?? '',
    email: '',
    language: p.language ?? 'English',
    slot: 'Walk-in',
    reason: 'Walk-in',
    medicines: p.medicines.filter(id => drugById.has(id)).map(id => ({ drug: id, text: `${drugById.get(id)!.label} · said ${shortDate(p.lastSeen ?? p.firstSeen)}` })),
    allergies: [...p.allergies],
    conditions: [],
  }
}

if (!patients.some(p => p.id === NEW_ID)) patients.push(newPatient)

const firstName = (p: Patient) => p.full.split(/\s+/)[0] || p.name

export class Session {
  screen: Screen = 'brief'
  patient: Patient = patients[0]
  utterances: Utterance[] = []
  bullets: Bullet[] = []
  plans: string[] = []
  orders: string[] = []
  obs: string[] = []
  followup?: string
  private closeOmissions = new Set<CloseItem['id']>()
  private closeFollowup?: string
  /** The doctor's dictated assessment from the close screen, word for word; the note's A field. */
  closeAssessment?: string
  private closeAddedOrders = new Set<string>()
  private activeSinks: Sink[] | undefined
  outputs?: VisitOutputs
  deliveries: Delivery[] = []
  delivering?: Promise<void>
  private listeners = new Set<Listener>()
  private extractor = new Extractor()
  private facts!: VisitFacts
  private handled = new Set<string>()
  private shown = new Set<string>()
  private current?: Candidate
  private currentSince = 0
  private lastSpeechEnd = 0
  private startedAt = 0
  private speed = 1
  private pausedAt = 0
  private pausedTotal = 0
  private timers: ReturnType<typeof setTimeout>[] = []
  private ticker?: ReturnType<typeof setInterval>
  private returnTo: Screen = 'listen'
  private replayName?: string
  speaker: SpeakerMode = 'auto'
  coded: Coded[] = []
  private symptomText = new Map<string, string>()
  private symptomBullet?: string // id of the bullet a "more like a week" revises
  private struck = new Set<string>()
  private provisional = new Set<string>() // drug ids seen only in a partial so far
  private lexicon = new Lexicon()
  /** the patient said a name or birth date that matches the brief */
  idConfirmed = false
  /** every lead raised this visit, and where it stands */
  private ledger: Insight[] = []
  private ledgerJson = '[]'
  /** a name heard on the "New patient" brief: the visit becomes theirs once the sentence is read */
  private pendingSwitch?: string
  /** the lens greeting for whoever we now know is in the room */
  private welcome?: string
  /** today's list changed (someone new was taken in) */
  onRoster?: () => void
  /** lab reports, letters, medicine photos and clinical photos added this visit (the files themselves are not kept) */
  documents: DocRecord[] = []
  private docSeq = 0

  /** the patient's own letter, written in their language (when an OpenRouter key is set) */
  personalLetter?: Letter & { language: string; model: string; usd: number }
  /** why the personal letter was not used, if it was not */
  letterNote?: string
  private letterPending = false
  private letterJob?: Promise<void>
  private letterKey?: string
  private sending = false
  private deliveryRun = 0
  private closeWriteRun = 0
  private consentOk?: boolean
  private availabilityRun = 0
  /** The slot check on the lens: for which follow-up, from which source, and when (visit seconds) it arrived. */
  private availabilityShown?: { text: string; source: 'Calendar' | 'Demo'; when: string; day: string; at: number }
  /** A doctor's spoken time for the slot on the lens; replayed by utterance id when the visit is rebuilt. */
  private followupConfirmation?: { index: number; day: string }
  /** How and when consent was explicitly given during this visit; written onto the note. */
  consentRecord?: { method: 'phone' | 'verbal'; at: string }
  /** Reports the patient sent before the visit, and DeepSeek's reading of them, tied live to what is said. */
  reports?: ReportsView
  private caseJson = ''
  /** Connections DeepSeek made live during this visit. */
  private liveLinks: LiveLink[] = []
  private liveSeq = 0
  private shownLines = new Map<string, string>()
  /** What DeepSeek took from the patient's sentences: the history, in clinical words. */
  findings: (Finding & { at: number })[] = []

  constructor(
    private opts: { replay?: string; speed?: number; sinks?: Sink[]; requireConsent?: boolean; writeLetter?: (facts: LetterFacts) => Promise<LetterResult> } = {},
    private services: SessionServices = defaultServices(),
  ) {
    // people remembered from earlier visits are on today's list
    for (const p of this.services.memory.people()) if (!patients.some(x => x.id === p.id)) patients.push(personPatient(p))
    this.speaker = (this.services.env.SPEAKER as SpeakerMode) || 'auto'
    this.reset()
  }

  on(fn: Listener) {
    this.listeners.add(fn)
    fn({ type: 'state', state: this.state() })
    fn({ type: 'memory', memory: this.memoryView() })
    if (this.coded.length) fn({ type: 'coded', items: this.coded })
    if (this.findings.length) fn({ type: 'findings', items: this.findingsView() })
    if (this.utterances.length) fn({ type: 'transcript', utterances: this.utterances })
    if (this.outputs) fn({ type: 'outputs', outputs: this.outputs })
    if (this.deliveries.length) fn({ type: 'deliveries', items: this.deliveries })
    if (this.reports) fn({ type: 'reports', reports: this.reports })
    fn({ type: 'insights', items: this.ledger })
    fn({ type: 'documents', items: this.documentViews() })
    return () => this.listeners.delete(fn)
  }

  private emit(msg: ServerMsg) {
    for (const fn of this.listeners) fn(msg)
  }

  private audit(event: Omit<Parameters<NonNullable<SessionServices['audit']>>[0], 'patient'>) {
    this.services.audit?.({ ...event, patient: this.patient.id })
  }

  push() {
    this.emit({ type: 'state', state: this.state() })
  }

  reset(patientId?: string) {
    this.clearTimers()
    this.patient = patients.find(p => p.id === patientId) ?? this.patient ?? patients[0]
    this.screen = 'brief'
    this.utterances = []
    this.outputs = undefined
    this.deliveries = []
    this.closeOmissions.clear()
    this.closeFollowup = undefined
    this.closeAssessment = undefined
    this.availabilityRun++
    this.availabilityShown = undefined
    this.followupConfirmation = undefined
    this.consentOk = undefined
    this.consentRecord = undefined
    this.closeAddedOrders.clear()
    this.activeSinks = undefined
    this.delivering = undefined
    this.deliveryRun++
    this.replayName = undefined
    this.handled.clear()
    this.shown.clear()
    this.shownLines.clear()
    this.struck.clear()
    this.current = undefined
    this.pausedTotal = 0
    this.lastSpeechEnd = 0
    this.documents = []
    this.welcome = undefined
    this.personalLetter = undefined
    this.letterIn = undefined
    this.letterNote = undefined
    this.letterPending = false
    this.letterJob = undefined
    this.letterKey = undefined
    this.sending = false
    this.pendingSwitch = undefined
    this.lexicon = new Lexicon([...this.services.memory.doctor.terms])
    this.reports = this.services.readReports?.(this.patient.id)
    this.caseJson = ''
    this.liveLinks = []
    this.findings = []
    this.clearFacts()
    this.writeSttPrompt()
    this.emit({ type: 'memory', memory: this.memoryView() })
    this.emit({ type: 'insights', items: this.ledger })
    this.emitDocuments()
    if (!this.correlateReports() && this.reports) this.emit({ type: 'reports', reports: this.reports })
    this.push()
  }

  /** New reports or a new reading for a patient. Only this visit's patient changes the lens. */
  setReports(view: ReportsView) {
    if (view.patient !== this.patient.id) return
    this.reports = view
    this.caseJson = ''
    if (!this.correlateReports()) this.emit({ type: 'reports', reports: view })
    if (this.screen === 'sent') return
    this.evaluate()
    this.push()
  }

  /** The next patient on today's list, after a visit is sent. */
  nextPatient(): Patient {
    const i = patients.findIndex(p => p.id === this.patient.id)
    return patients[(i + 1) % patients.length]
  }

  /** Someone new said their name: take them in, remember them, and put them on today's list. */
  private takeIn(h: Heard): Patient {
    const full = (h.name ?? '').trim()
    const slug = full.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') || 'patient'
    const person: Person = { id: `p-${slug}-${Date.now().toString(36).slice(-4)}`, full, ...(h.age ? { age: h.age } : {}), ...(h.dob ? { dob: h.dob } : {}), firstSeen: new Date().toISOString().slice(0, 10), medicines: [], allergies: [] }
    this.services.memory.savePerson(person)
    const p = personPatient(person)
    patients.push(p)
    this.onRoster?.()
    return p
  }

  /**
   * A walk-in's name was misheard ("Ryan" for Rayan) and the doctor fixed it in the transcript: the record,
   * the greeting and today's list take the right name, and Whisper is primed with it from now on.
   */
  private renameWalkIn(fixes: { heard: string; correct: string }[]) {
    const person = this.services.memory.people().find(p => p.id === this.patient.id)
    if (!person) return
    const words = person.full.split(/\s+/)
    let changed = false
    for (const f of fixes) {
      const i = words.findIndex(w => w.toLowerCase() === f.heard.toLowerCase())
      if (i < 0 || f.correct.includes(' ')) continue
      words[i] = f.correct[0].toUpperCase() + f.correct.slice(1)
      changed = true
    }
    if (!changed) return
    const was = firstName(this.patient)
    person.full = words.join(' ')
    this.services.memory.savePerson(person)
    Object.assign(this.patient, personPatient(person))
    // the same greeting, with the right name (re-greeting after the visit is sent would say "welcome back" about today)
    if (this.welcome) this.welcome = short(this.welcome.replace(was, firstName(this.patient)))
    else this.greet(this.patient)
    this.onRoster?.()
  }

  /** The lens greets whoever we now know is in the room. */
  private greet(p: Patient) {
    const last = this.services.memory.lastVisit(p.id)
    this.welcome = short(last ? `Welcome back, ${firstName(p)} · last ${shortDate(last.date)}` : `Welcome, ${firstName(p)} · first visit`)
  }

  /** What a remembered person tells us about themselves (age, birth date) is kept for next time. */
  private learnAbout(h: Heard) {
    const person = this.services.memory.people().find(p => p.id === this.patient.id)
    if (!person) return
    if (h.age && person.age !== h.age) this.patient.age = person.age = h.age
    if (h.dob && !person.dob) this.patient.dob = person.dob = h.dob
  }

  /** The doctor confirmed the person in the room is someone else on today's list: re-read the visit against their record. */
  switchPatient(id: string) {
    const p = patients.find(x => x.id === id)
    if (!p || p.id === this.patient.id) return
    const from = this.patient
    this.patient = p
    // a walk-in's reports go with them to their own record; anyone else's are read afresh
    this.reports = from.walkIn ? (this.services.moveReports?.(from.id, p.id) ?? this.services.readReports?.(p.id)) : this.services.readReports?.(p.id)
    this.caseJson = ''
    if (this.reports) this.emit({ type: 'reports', reports: this.reports })
    this.writeSttPrompt()
    this.rebuild()
    this.emit({ type: 'memory', memory: this.memoryView() })
  }

  /** Everything derived from the transcript. Rebuilt from scratch after a correction. */
  private clearFacts() {
    this.bullets = this.welcome ? [{ id: 'b0', text: this.welcome }] : []
    this.plans = []
    this.orders = []
    this.obs = []
    this.followup = undefined
    this.extractor = new Extractor()
    this.coded = []
    this.symptomText.clear()
    this.symptomBullet = undefined
    this.provisional.clear()
    const recDrugs = this.patient.medicines.map(m => drugById.get(m.drug)).filter(Boolean) as VisitFacts['record']['drugs']
    const labs = (this.services.readLabs?.(this.patient.id) ?? []).map(lab => ({ ...lab, knownAt: 0 }))
    const askDelay: Record<string, number> = {}
    for (const a of askRules) {
      const h = this.services.memory.doctor.habits[a.id]
      if (h && h.dismissed > h.acted) askDelay[a.id] = Math.min(60, (h.dismissed - h.acted) * 15)
    }
    this.facts = {
      now: 0,
      record: {
        drugs: recDrugs,
        texts: new Map(this.patient.medicines.map(m => [m.drug, m.text])),
        allergies: this.patient.allergies,
        conditions: this.patient.conditions ?? [],
        age: this.patient.age,
        sex: this.patient.sex,
        labs,
      },
      spokenDrugs: new Map(),
      noncurrentDrugs: new Map(),
      deniedAllergies: new Map(),
      tags: new Map(),
      durations: new Map(),
      docAlerts: [],
      doctor: [],
      askDelay,
      inv: emptyInvestigation(),
    }
    if (this.closeFollowup) this.followup = this.closeFollowup
    for (const order of this.closeAddedOrders) if (!this.orders.includes(order)) this.orders.push(order)
    this.idConfirmed = false
    this.ledger = []
  }

  /** Seconds of visit time, scaled for replays so the clock matches the script. */
  elapsed() {
    if (!this.startedAt) return 0
    const end = this.screen === 'paused' ? this.pausedAt : Date.now()
    return ((end - this.startedAt - this.pausedTotal) / 1000) * this.speed
  }

  consent(ok: boolean, method?: 'phone' | 'verbal') {
    this.consentOk = ok
    this.consentRecord = ok ? { method: method ?? 'phone', at: new Date().toISOString() } : undefined
    this.audit(method === 'verbal' ? { type: 'consent', ok, detail: 'verbal, doctor-confirmed' } : { type: 'consent', ok })
    this.push()
  }

  /**
   * The patient agreed out loud and the doctor confirms it from the glasses. Only while consent is
   * still needed on the brief: a phone "no" stays the patient's to reverse, and replay needs none.
   */
  private verbalConsent() {
    if (this.screen !== 'brief' || !this.opts.requireConsent || this.consentOk !== undefined) return
    this.consent(true, 'verbal')
    this.start()
  }

  start() {
    if (this.screen !== 'brief') return
    if (this.consentOk === false || (this.opts.requireConsent && this.consentOk !== true)) {
      this.push()
      return
    }
    this.screen = 'listen'
    this.startedAt = Date.now()
    this.speed = this.opts.speed ?? 1
    this.ticker = setInterval(() => this.tick(), 1000)
    this.recode()
    if (this.opts.replay) this.replay(this.opts.replay, this.speed)
    this.push()
  }

  replay(name: string, speed = 1) {
    const visit = loadVisit(name)
    this.replayName = name
    if (this.screen !== 'listen') {
      this.reset(visit.patient)
      this.screen = 'listen'
      this.startedAt = Date.now()
      this.ticker = setInterval(() => this.tick(), 1000)
    }
    this.speed = speed
    const last = visit.utterances.at(-1)?.at ?? 0
    for (const u of visit.utterances) {
      this.timers.push(setTimeout(() => this.hear(u.speaker, u.text, u.at), (u.at * 1000) / speed))
    }
    this.timers.push(setTimeout(() => this.toClose(), ((last + 4) * 1000) / speed))
    this.push()
  }

  /** Names to listen for hardest: the patient's medicines, and the medicines their allergies rule out
   *  (a codeine allergy makes "co-kotamol" worth hearing as co-codamol). */
  private recordNames() {
    const meds = this.patient.medicines.flatMap(m => drugById.get(m.drug)?.names ?? [m.drug])
    const classes = new Set(this.patient.allergies.flatMap(a => allergyClasses(a)))
    const risky = classes.size ? allDrugs.filter(d => d.classes.some(c => classes.has(c))).flatMap(d => d.names) : []
    return [...meds, ...risky]
  }

  /** Feed one finished sentence (from live speech-to-text or a replay). */
  hear(speaker: Speaker, text: string, at = this.elapsed()) {
    if (this.screen === 'paused' || this.screen === 'sent' || this.screen === 'brief') return
    const r = recalibrate(text, { lexicon: this.lexicon, learned: this.services.memory.doctor.corrections, record: this.recordNames() })
    if (this.screen === 'close' && speaker === 'doctor' && this.closeCommand(r.text)) {
      this.emitClosePreview()
      this.push()
      return
    }
    const u: Utterance = { id: this.utterances.length, speaker, text: r.text, at, ...(r.fixes.length ? { heard: text, fixes: r.fixes } : {}) }
    this.utterances.push(u)
    this.emit({ type: 'utterance', utterance: u })
    const followupBefore = this.followup
    const before = new Set(this.bullets.map(b => b.text))
    this.absorb(u)
    this.hearLanguage(text)
    // the patient proposing a date ("let's have our next consultation on the 4th of December") books it too
    const proposing = /\bnext (?:consultation|appointment|visit|check-?up)\b|\b(?:let's|lets|let us|shall we|we'll|we will|we can)\s+(?:meet|catch up|see each other)\b/i
    if (speaker === 'patient' && proposing.test(text)) {
      const when = parseFollowup(text.toLowerCase().split(proposing)[1] ?? '')
      if (when) this.followup = when
    }
    // someone on the "New patient" brief said who they are: the visit becomes theirs, and the lens greets them
    if (this.pendingSwitch) {
      const id = this.pendingSwitch
      this.pendingSwitch = undefined
      const p = patients.find(x => x.id === id)
      if (p) this.greet(p)
      this.switchPatient(id)
      this.idConfirmed = true
    }
    if (speaker === 'doctor') this.followupAvailability(u, followupBefore)
    const took = this.tookFrom(u, before)
    if (took.length) {
      u.took = took
      this.emit({ type: 'utterance', utterance: u })
    }
    this.recode()
    this.evaluate()
    this.push()
  }

  /** DeepSeek's reading of one patient sentence: shown under the line, and written into the note's history. */
  addFindings(u: Utterance, items: Finding[]) {
    if (!this.utterances.includes(u)) return
    // A finding already in this visit's history is not news: each one is written once, under the sentence that said it.
    const head = (f: Finding) => f.finding.split(/\s*[·(]\s*/)[0].trim().toLowerCase()
    const known = new Set(this.findings.map(head))
    const fresh = items.filter(f => !known.has(head(f)))
    if (!fresh.length) return
    const line = (f: Finding) => (f.detail ? `${f.finding} · ${f.detail}` : f.finding)
    const onTook = new Set((u.took ?? []).map(t => t.split(' · ')[0].toLowerCase()))
    u.took = [...(u.took ?? []), ...fresh.filter(f => !onTook.has(head(f))).map(line)]
    for (const f of fresh) this.findings.push({ ...f, at: u.at })
    // What DeepSeek heard reaches the lens like the rules' own lines: "Hair thinning · early signs".
    // A symptom the rules already put there ("Fever") is not written twice.
    for (const f of fresh) {
      if (this.bullets.some(b => sameSymptom(f.finding, b.text))) continue
      const full = line(f)
      this.addBullet(full.length <= 30 ? full : f.finding.slice(0, 30))
    }
    this.emit({ type: 'utterance', utterance: u })
    this.emit({ type: 'findings', items: this.findingsView() })
    this.push()
  }

  findingsView() {
    return this.findings.map(f => ({ text: f.detail ? `${f.finding} · ${f.detail}` : f.finding, at: f.at }))
  }

  /** What this sentence added: new lens lines, coded findings and medicines, in plain words (DeepSeek adds the rest). */
  private tookFrom(u: Utterance, before: Set<string>): string[] {
    const out = this.bullets.filter(b => !before.has(b.text)).map(b => b.text)
    for (const [tag, m] of this.facts.tags) {
      if (m.at !== u.at || m.quote !== u.text) continue
      const c = terminology.icd10cm[tag]
      if (c) out.push(`${c.name} · ICD-10 ${c.code}`)
    }
    for (const [, m] of this.facts.spokenDrugs) if (m.at === u.at && m.quote === u.text) out.push(`${m.drug.label} · ${m.speaker === 'doctor' ? 'plan' : 'taking'}`)
    return [...new Set(out)]
  }

  /** Read one corrected sentence into the visit's facts and the lens. */
  private absorb(u: Utterance) {
    const { speaker, text, at } = u
    const answering = this.extractor.answeringName
    const x = this.extractor.run(text, speaker)
    const inv = this.facts.inv
    // A doctor's question or "avoid" is not exposure; what they start, continue, adjust or give "if needed" is.
    const exposing = new Set(['start', 'continue', 'prn', 'increase', 'reduce', 'switch'])
    const used = speaker === 'patient' ? x.drugs : x.drugs.filter(d => x.prescribedDrugs.some(p => p.id === d.id) || x.plans.some(p => planKey(p) === d.label.toLowerCase() && exposing.has(planAction(p))))
    const confirmed = new Set(used.map(d => d.id))
    for (const d of used) {
      if (!this.facts.spokenDrugs.has(d.id) || this.provisional.has(d.id)) {
        this.facts.spokenDrugs.set(d.id, { drug: d, quote: text, speaker, at: this.provisional.has(d.id) ? this.facts.spokenDrugs.get(d.id)!.at : at })
        this.provisional.delete(d.id)
      }
    }
    // a running guess the finished sentence does not confirm as use must not survive as an alert
    for (const id of [...this.provisional]) {
      if (confirmed.has(id)) continue
      this.facts.spokenDrugs.delete(id)
      this.provisional.delete(id)
    }
    this.identify(text, speaker, answering, at)
    // readings and results, from either speaker
    for (const v of x.vitals) this.noteReading(v, text, at)
    // readings, whoever says them ("It's 38.4" may reach us as the patient's line); a corrected reading replaces the old one
    for (const o of x.obs) {
      const kind = o.split(' ')[0]
      this.obs = this.obs.filter(e => e.split(' ')[0] !== kind)
      this.obs.push(o)
      // memory on the lens: today's reading next to the last one on file
      const before = o.startsWith('BP ') ? this.services.memory.lastBp(this.patient.id) : undefined
      if (before) this.addBullet(`${o} · was ${before.value}`)
    }
    if (speaker === 'doctor') {
      this.facts.doctor.push({ quote: text, at })
      if (inv.teratogenAt === undefined && (x.prescribedDrugs.some(isTeratogen) || (x.prescribing && x.drugs.some(isTeratogen)))) inv.teratogenAt = at
      for (const d of x.drugs) {
        const mine = x.plans.filter(p => planKey(p) === d.label.toLowerCase()).map(planAction)
        if (mine.some(a => a === 'start' || a === 'switch')) inv.prescribed.set(d.id, { drug: d, quote: text, at })
        if (mine.some(a => a === 'stop' || a === 'avoid' || a === 'pause')) inv.prescribed.delete(d.id)
      }
      // "Sorry, I won't prescribe amoxicillin": the earlier start goes, and so does the exposure it created
      for (const d of x.cancelledDrugs) {
        this.plans = this.plans.filter(p => planKey(p) !== d.label.toLowerCase())
        inv.prescribed.delete(d.id)
        if (this.facts.spokenDrugs.get(d.id)?.speaker === 'doctor') this.facts.spokenDrugs.delete(d.id)
      }
      this.mergePlans(x.plans, /\binstead\b/i.test(text))
      for (const o of x.cancelledOrders) this.orders = this.orders.filter(e => e !== o)
      this.orders.push(...x.orders.filter(o => !this.orders.includes(o)))
      if (x.cancelledFollowup) this.followup = undefined
      if (x.followup) this.followup = x.followup
      if (x.prescribing && this.facts.prescribingAt === undefined) this.facts.prescribingAt = at
      return
    }
    // what the patient takes, stopped, started, or is allergic to. The latest word on a medicine wins.
    const record = this.facts.record.drugs
    const takenNow = new Set(x.taken.map(d => d.id))
    for (const d of x.taken) {
      const label = d.label.toLowerCase()
      if (!inv.taking.has(d.id)) inv.taking.set(d.id, { drug: d, quote: text, at })
      if (inv.stopped.delete(d.id)) this.removeBullet(`Stopped ${label}`)
      if (this.facts.noncurrentDrugs.delete(d.id)) this.removeBullet(`Not taking ${label}`)
    }
    for (const d of x.negatedDrugs) {
      if (takenNow.has(d.id)) continue
      const label = d.label.toLowerCase()
      if (this.facts.spokenDrugs.get(d.id)?.speaker !== 'doctor') this.facts.spokenDrugs.delete(d.id)
      if (inv.taking.delete(d.id)) for (const v of ['Took', 'Takes', 'Started']) this.removeBullet(`${v} ${label}`)
      if (record.some(r => r.id === d.id)) this.facts.noncurrentDrugs.set(d.id, { drug: d, quote: text, at })
    }
    for (const d of x.stopped) if (!takenNow.has(d.id)) inv.stopped.set(d.id, { drug: d, quote: text, at })
    for (const c of x.classRefs.filter(c => c.startsWith('stopped:'))) {
      for (const d of record.filter(r => r.classes.includes(c.slice(8)))) inv.stopped.set(d.id, { drug: d, quote: text, at })
    }
    if (x.started) {
      const ids = new Set([...x.started.drugs.map(d => d.id), ...record.filter(r => r.classes.some(c => x.started!.classes.includes(c))).map(r => r.id)])
      for (const id of ids) if (!inv.started.has(id)) inv.started.set(id, { quote: text, at })
    }
    // allergies: said, denied (a denied record allergy is a question to settle), or none known
    for (const a of x.allergies) {
      this.facts.noKnownAllergies = undefined
      this.removeBullet('No known allergies')
      if (!inv.saidAllergies.has(a.allergen)) inv.saidAllergies.set(a.allergen, { ...a, quote: text, at })
      if (this.facts.deniedAllergies.delete(a.allergen)) this.removeBullet(`No ${a.shown} allergy`)
    }
    for (const a of x.negatedAllergies) {
      const said = inv.saidAllergies.get(a.allergen)
      if (said) {
        inv.saidAllergies.delete(a.allergen)
        this.removeBullet(`${said.shown.charAt(0).toUpperCase()}${said.shown.slice(1)} allergy`)
      }
      if (this.facts.record.allergies.some(r => r.toLowerCase() === a.allergen || allergenKey(r) === a.allergen)) {
        this.facts.deniedAllergies.set(a.allergen, { ...a, quote: text, at })
        this.addBullet(`No ${a.shown} allergy`)
      }
    }
    if (x.noKnownAllergies) {
      for (const m of inv.saidAllergies.values()) this.removeBullet(`${m.shown.charAt(0).toUpperCase()}${m.shown.slice(1)} allergy`)
      inv.saidAllergies.clear()
      this.facts.noKnownAllergies = { quote: text, at }
    }
    // symptoms: a denied or resolved one is withdrawn with its lines
    for (const t of x.negated) {
      inv.negated.add(t)
      if (this.facts.tags.has(t)) {
        this.facts.tags.delete(t)
        this.symptomText.delete(t)
        this.bullets = this.bullets.filter(b => !lineIsAbout(t, b.text))
      }
    }
    for (const t of x.tags) {
      if (!this.facts.tags.has(t)) this.facts.tags.set(t, { quote: text, at })
      inv.negated.delete(t)
      if (t === 'radiation_arm_jaw') this.removeBullet('No spread to arm or jaw')
      if (t === 'breathless') this.removeBullet('Breathing fine')
    }
    for (const b of x.bullets) {
      const id = this.addBullet(b)
      const tag = x.tags.find(t => SYMPTOM_TAGS.has(t) && !this.symptomText.has(t) && lineIsAbout(t, b))
      if (tag && id) {
        this.symptomText.set(tag, b)
        this.symptomBullet = id
      }
      for (const t of x.tags) if (lineIsAbout(t, b)) this.noteDuration(t, b)
    }
    // "Actually, more like a week": revise the line in place instead of adding a new one
    if (x.revise && this.symptomBullet) {
      const bl = this.bullets.find(b => b.id === this.symptomBullet)
      if (bl) {
        const old = bl.text
        bl.text = `${bl.text.split(' · ')[0]} · ${x.revise.duration}`
        for (const [k, v] of this.symptomText) {
          if (v !== old) continue
          this.symptomText.set(k, bl.text)
          this.facts.durations.delete(k)
          this.noteDuration(k, bl.text)
        }
      }
    }
  }

  private planParts(plan: string) {
    const canonicalKey = (key: string) => key.replace(/\s+(?:to\s+)?\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b.*$/i, '').replace(/\s+(?:once daily|twice daily|three times daily|four times daily|every morning|every night|at night|at bedtime|every \d+ hours)(?:\s+for\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?))?\s*$/i, '')
    if (/\s+if needed$/i.test(plan)) return { action: 'prn', key: canonicalKey(plan.replace(/\s+if needed$/i, '').toLowerCase()) }
    const [action = '', ...rest] = plan.split(' ')
    return { action: action.toLowerCase(), key: canonicalKey(rest.join(' ').toLowerCase()) }
  }

  /** The plan as the doctor last said it: the latest line for a medicine replaces the earlier one; "X instead" replaces a start of the same kind. */
  private mergePlans(next: string[], instead: boolean) {
    for (const p of next) {
      const key = planKey(p)
      const action = planAction(p)
      const d = allDrugsByLabel.get(key)
      this.plans = this.plans.filter(q => planKey(q) !== key)
      if (d && instead && (action === 'start' || action === 'switch' || action === 'prn')) {
        for (let i = this.plans.length - 1; i >= 0; i--) {
          const o = planAction(this.plans[i]) === 'start' ? allDrugsByLabel.get(planKey(this.plans[i])) : undefined
          if (o && o.id !== d.id && o.classes.some(c => d.classes.includes(c))) {
            this.plans.splice(i, 1)
            break
          }
        }
      }
      this.plans.push(p)
    }
  }

  /** "Cough · 6 weeks" → cough has lasted 42 days (some questions only matter after weeks). */
  private noteDuration(tag: string, line: string) {
    const m = line.match(/ · (\d+) (hour|day|week|month|year)s?\b/)
    if (!m) return
    const days = Number(m[1]) * { hour: 0, day: 1, week: 7, month: 30, year: 365 }[m[2] as 'hour']
    this.facts.durations.set(tag, Math.max(days, this.facts.durations.get(tag) ?? 0))
  }

  private removeBullet(prefix: string) {
    const i = this.bullets.findIndex(b => b.text.startsWith(prefix))
    if (i >= 0) this.bullets.splice(i, 1)
  }

  /** A name or birth date heard: confirm the brief, or catch the wrong record before anything else. */
  private identify(text: string, speaker: Speaker, answering: boolean, at: number) {
    const h = hearIdentity(text, speaker, answering)
    if (!h) return
    if (!h.name && !h.dob) {
      // "I'm 34": kept for someone we remember
      this.learnAbout(h)
      return
    }
    const m = matchPatient(h, patients.filter(p => p.id !== NEW_ID))
    const inv = this.facts.inv
    if (m?.patient.id === this.patient.id) {
      this.idConfirmed = true
      this.learnAbout(h)
      if (inv.identity?.kind !== 'other') inv.identity = undefined
      return
    }
    // nobody on the brief yet: whoever says their name is who we are seeing (known, remembered, or new)
    if (this.patient.id === NEW_ID) {
      if (m) this.pendingSwitch = m.patient.id
      else if (h.name) this.pendingSwitch = this.takeIn(h).id
      return
    }
    if (this.idConfirmed && speaker === 'doctor') return
    if (m) inv.identity = { heard: h, at, kind: 'other', match: m.patient, current: this.patient }
    else if (h.name && speaker === 'patient') inv.identity = { heard: h, at, kind: 'unknown', current: this.patient }
    else if (h.dob && h.dob !== this.patient.dob) inv.identity = { heard: h, at, kind: 'dob', current: this.patient }
  }

  private addBullet(text: string): string | undefined {
    if (this.struck.has(text) || this.bullets.some(e => e.text === text)) return
    const id = `b${this.bullets.length + 1}`
    this.bullets.push({ id, text })
    return id
  }

  /** A finished sentence from live speech: decide whose it is, then hear it. */
  /** `span`: where this sentence's voice began and stopped, in seconds of the audio stream (from the worker). */
  heardLive(text: string, span?: { t0: number; t1: number }) {
    const gap = span && this.lastSpeechEnd ? span.t0 - this.lastSpeechEnd : undefined
    if (span) this.lastSpeechEnd = span.t1
    const guessed: Speaker = this.speaker === 'auto' ? guessSpeaker(text, this.lastTurn(), { gap, names: this.patient.full.split(/\s+/).filter(Boolean) }) : this.speaker
    // on the close screen, a command ("move the follow-up to Friday") is the doctor's
    const who: Speaker = this.speaker === 'auto' && this.screen === 'close' && looksLikeCloseCommand(text) ? 'doctor' : guessed
    this.hear(who, text)
  }

  /** The turn before, for the speaker guess: after a doctor's question comes the patient's answer. */
  lastTurn(): Turn | undefined {
    const u = this.utterances.at(-1)
    return u && { speaker: u.speaker, question: /\?\s*$/.test(u.text) }
  }

  /**
   * Instant: the running guess while someone is still talking. Only a medicine named outright can
   * act early, and only to raise a safety note; the finished sentence confirms or replaces it.
   */
  preview(partial: string) {
    if (!this.listening) return
    const r = recalibrate(partial, { lexicon: this.lexicon, learned: this.services.memory.doctor.corrections, record: this.recordNames() })
    const lower = r.text.toLowerCase()
    const found = findDrugs(lower).filter(d => !this.facts.spokenDrugs.has(d.id))
    // an early alert only for plain use; allergy talk, avoiding, other people and the past wait for the full sentence
    if (!found.length || /\b(never|don't|do not|not|won't|allergic|allergy|allergies|reaction|reacted|react|rash|hives|intoleran\w*|gave me|gives me|stopped|came off|told to stop|avoid|instead|stick to|rather than|used to|was on|years ago)\b|\bmy (father|mother|dad|mum|mom|wife|husband|partner|son|daughter|brother|sister|friend)\b/.test(lower)) return
    const before = this.current?.id
    for (const d of found) {
      this.facts.spokenDrugs.set(d.id, { drug: d, quote: r.text, at: this.elapsed() })
      this.provisional.add(d.id)
    }
    this.evaluate()
    if (this.current?.id !== before && this.current?.verb === 'Note') this.push()
    else {
      // nothing urgent: forget it, the final sentence decides
      for (const d of found) {
        this.facts.spokenDrugs.delete(d.id)
        this.provisional.delete(d.id)
      }
      this.evaluate()
    }
  }

  /** A lab result becomes known during the visit (demo fixture event now, Gmail poll in real mode). */
  addLab(lab: LabResult, at = this.elapsed()) {
    if (this.screen === 'sent') return
    const key = (x: LabResult) => `${x.name}:${x.value}:${x.date}:${x.source}`
    if (!this.facts.record.labs.some(x => key(x) === key(lab))) this.facts.record.labs.push({ ...lab, knownAt: at })
    this.evaluate()
    this.push()
  }

  /** The doctor fixes a line (words or who said it). The visit is re-read from the corrected transcript. */
  correct(index: number, change: { text?: string; speaker?: Speaker }) {
    const u = this.utterances[index]
    if (!u) return
    if (change.text !== undefined && change.text.trim() && change.text.trim() !== u.text) {
      const next = change.text.trim()
      const before = u.text
      const learned = learnFromEdit(before, next)
      for (const l of learned) {
        this.services.memory.learn(l.heard, l.correct)
        for (const w of l.correct.split(/\s+/)) this.lexicon.add(w)
      }
      u.heard ??= u.text
      u.fixes = [...(u.fixes ?? []), ...learned.map(l => ({ from: l.heard, to: l.correct, why: 'doctor' }) as TranscriptFix)]
      u.text = next
      // a name is the doctor's to spell: any one-word swap of it counts, sounding alike or not (Siobhan for "Shivon")
      this.renameWalkIn(learnFromEdit(before, next, () => true))
      this.writeSttPrompt()
      this.emit({ type: 'memory', memory: this.memoryView() })
    }
    if (change.speaker && change.speaker !== u.speaker) u.speaker = change.speaker
    this.audit({ type: 'correct', detail: `line ${index}` })
    this.rebuild()
  }

  /** Strike the newest line on the lens: it was wrong, and it stays gone for this visit. */
  strike() {
    const last = this.bullets.at(-1)
    if (!last || !this.listening) return
    this.struck.add(last.text)
    this.bullets.pop()
    this.push()
  }

  /** A reading or result, said aloud or read from a document: the rules see it the same way. */
  private noteReading(v: Vital, quote: string, at: number) {
    this.facts.inv.vitals.set(v.measure, { ...v, quote, at })
    const tag = (t: string) => !this.facts.tags.has(t) && this.facts.tags.set(t, { quote, at })
    if (v.measure === 'temp' && v.value >= 38) tag('fever')
    if (v.measure === 'hr' && v.value >= 100) tag('tachycardia')
    if (v.measure === 'bp_sys' && v.value < 90) tag('hypotension')
    if (v.measure === 'spo2' && v.value < 94) tag('hypoxia')
  }

  // ---- documents and photos added to the visit

  /** A file arrives: it shows as "reading" until the reader answers. */
  addDocument(name: string, kind: DocKind = 'other'): DocRecord {
    const doc: DocRecord = { id: `d${++this.docSeq}`, name, kind, label: docLabel(kind), at: this.elapsed(), status: 'reading', lines: [] }
    this.documents.push(doc)
    this.emitDocuments()
    return doc
  }

  /** The reader's answer for a file: facts go in with where they came from, then the leads are re-worked. */
  documentRead(id: string, outcome: ReadOutcome, today = new Date().toISOString().slice(0, 10)) {
    const doc = this.documents.find(d => d.id === id)
    if (!doc) return
    doc.today = today
    if (outcome.status === 'read') {
      doc.read = outcome.read
      doc.by = outcome.by
      doc.model = outcome.model
      doc.kind = outcome.read.kind
      doc.label = docLabel(outcome.read.kind, outcome.read.date)
      doc.cost = { usd: outcome.usd, estimate: outcome.estimate }
      this.applyDocument(doc)
      if (doc.status === 'read') this.addBullet(`${doc.label} read`)
      this.recode()
      this.evaluate()
      this.push()
    } else if (outcome.status === 'photo') {
      doc.kind = 'clinical_photo'
      doc.label = docLabel('clinical_photo')
      doc.status = 'photo'
      doc.lines = ['Attached to the note; not interpreted']
    } else {
      doc.status = outcome.status
      doc.error = outcome.error
      if (outcome.usd !== undefined) doc.cost = { usd: outcome.usd, estimate: true }
    }
    this.emitDocuments()
  }

  private applyDocument(doc: DocRecord) {
    const r = doc.read
    if (!r) return
    const who = whose(r, this.patient)
    if (!who.ok) {
      // the wrong patient's results must never be filed here
      doc.status = 'other-patient'
      doc.lines = [`Names ${who.named}: nothing from it was used`]
      this.facts.docAlerts.push({ id: doc.id, label: doc.label, named: who.named, at: doc.at })
      return
    }
    const f = factsFrom(r, doc.label, doc.today ?? new Date().toISOString().slice(0, 10))
    const inv = this.facts.inv
    const at = doc.at
    for (const reading of f.readings) {
      for (const v of reading.vitals) this.noteReading(v, reading.quote, at)
      for (const o of obsOf(reading.vitals)) {
        const kind = o.split(' ')[0]
        this.obs = this.obs.filter(e => e.split(' ')[0] !== kind)
        this.obs.push(`${o} (${doc.label.toLowerCase()})`)
      }
    }
    for (const m of f.medicines) {
      if (m.stopped) {
        if (this.facts.record.drugs.some(d => d.id === m.drug.id)) inv.stopped.set(m.drug.id, { drug: m.drug, quote: m.quote, at, documented: true })
        continue
      }
      if (!inv.taking.has(m.drug.id)) inv.taking.set(m.drug.id, { drug: m.drug, quote: m.quote, at })
      if (!this.facts.spokenDrugs.has(m.drug.id)) this.facts.spokenDrugs.set(m.drug.id, { drug: m.drug, quote: m.quote, at, speaker: 'patient' })
    }
    for (const a of f.allergies) if (!inv.saidAllergies.has(a.allergen)) inv.saidAllergies.set(a.allergen, { ...a, at })
    for (const c of f.conditions) if (!this.facts.tags.has(c.tag)) this.facts.tags.set(c.tag, { quote: c.quote, at })
    doc.lines = f.lines.length ? f.lines : ['Nothing Consult uses was found on it']
    doc.status = 'read'
  }

  documentViews(): DocView[] {
    return this.documents.map(d => ({ id: d.id, name: d.name, kind: d.kind, label: d.label, status: d.status, lines: d.lines, ...(d.error ? { error: d.error } : {}), ...(d.cost ? { cost: d.cost } : {}), ...(d.by ? { by: d.by } : {}), ...(d.model ? { model: d.model } : {}) }))
  }

  private emitDocuments() {
    this.emit({ type: 'documents', items: this.documentViews() })
  }

  private rebuild() {
    const labs = this.facts?.record.labs ?? []
    this.clearFacts()
    this.facts.record.labs = labs
    for (const u of this.utterances) {
      this.absorb(u)
      this.replayFollowupConfirmation(u)
    }
    // documents read earlier are filed again against the (possibly corrected or switched) visit
    for (const d of this.documents) if (d.read) this.applyDocument(d)
    this.emitDocuments()
    this.recode()
    this.evaluate()
    this.emit({ type: 'transcript', utterances: this.utterances })
    this.push()
  }

  /**
   * After a doctor's line: a new follow-up asks the optional availability service about that slot;
   * otherwise, while a slot is on the lens, an explicit clock time confirms it ("9:30 then").
   */
  private followupAvailability(u: Utterance, before: string | undefined) {
    if (this.followup !== before) {
      this.availabilityRun++
      this.availabilityShown = undefined
      if (this.followup) this.lookupAvailability(this.followup)
      return
    }
    const shown = this.activeAvailability()
    if (!shown || u.id === undefined) return
    const when = confirmedFollowup(shown.day, u.text)
    if (!when) return
    this.followup = when
    this.followupConfirmation = { index: u.id, day: shown.day }
    this.availabilityRun++
    this.availabilityShown = undefined
  }

  private lookupAvailability(when: string) {
    const check = this.services.checkAvailability
    if (!check) return
    const run = this.availabilityRun
    let pending: ReturnType<typeof check>
    try {
      pending = check(when)
    } catch {
      return
    }
    void pending.then(
      result => {
        // A stale answer must never land: the follow-up changed, the visit moved on, or a newer check started.
        if (!result || run !== this.availabilityRun || this.followup !== when || !this.listening) return
        this.availabilityShown = { text: availabilityText(result), source: result.source, when, day: followupDay(when), at: this.elapsed() }
        this.push()
      },
      () => undefined,
    )
  }

  /** The slot stays on the lens for about 45 seconds of visit time, or until it is confirmed or superseded. */
  private activeAvailability() {
    const shown = this.availabilityShown
    if (!shown || shown.when !== this.followup || !this.listening || this.elapsed() - shown.at > 45) return undefined
    return shown
  }

  /** A transcript correction re-reads the visit; a confirmed time survives if its line still says it. */
  private replayFollowupConfirmation(u: Utterance) {
    const c = this.followupConfirmation
    if (!c || u.id !== c.index) return
    const when = u.speaker === 'doctor' && this.followup && followupDay(this.followup) === c.day ? confirmedFollowup(c.day, u.text) : undefined
    if (when) this.followup = when
    else this.followupConfirmation = undefined
  }

  setSpeaker(mode: SpeakerMode) {
    this.speaker = mode
  }

  get listening() {
    return this.screen === 'listen' || this.screen === 'basis' || this.screen === 'close'
  }

  /** Symptoms to ICD-10-CM, medicines (on record and said aloud) to RxNorm. */
  private recode() {
    const items: Coded[] = []
    for (const [tag] of this.facts.tags) {
      const c = terminology.icd10cm[tag]
      if (c) items.push({ text: this.symptomText.get(tag) ?? c.name, system: 'ICD-10-CM', code: c.code, name: c.name })
    }
    const seen = new Set<string>()
    const said = [...this.facts.spokenDrugs.entries()].filter(([id]) => !this.provisional.has(id)).map(([, m]) => m)
    const meds = [...this.patient.medicines.map(m => ({ id: m.drug, text: `${m.text} (record)` })), ...said.map(m => ({ id: m.drug.id, text: `${m.drug.label} (said)` }))]
    for (const m of meds) {
      if (seen.has(m.id)) continue
      seen.add(m.id)
      const r = terminology.rxnorm[m.id]
      if (r) items.push({ text: m.text, system: 'RxNorm', code: r.rxcui, name: r.name })
    }
    if (JSON.stringify(items) !== JSON.stringify(this.coded)) {
      this.coded = items
      this.emit({ type: 'coded', items })
    }
  }

  /** Scripted runs: let visit time pass to `at` (timed questions become due) without waiting for real. */
  advanceTo(at: number) {
    if (!this.listening) return
    const before = this.current?.id
    this.evaluate(at)
    if (this.current?.id !== before) this.push()
  }

  private evaluate(at?: number) {
    this.facts.now = Math.max(this.elapsed(), this.utterances.at(-1)?.at ?? 0, at ?? 0)
    // the rules' leads go to the investigator's ledger; report cues and DeepSeek's live links only compete for the lens
    const rules = candidates(this.facts).filter(c => this.checklistOn(c))
    const all = [...rules, ...this.reportCandidates()]
    const pending = all.filter(c => !this.handled.has(c.id) && !isResolved(c, this.facts.doctor))
    const next = choose(pending, this.current, this.facts.now, this.currentSince)
    if (this.current && next?.id !== this.current.id && this.screen === 'basis') this.screen = 'listen'
    if (next?.id !== this.current?.id) this.currentSince = this.facts.now
    this.current = next
    if (next) {
      this.shown.add(next.id)
      this.shownLines.set(next.id, `${next.verb} · ${next.text}`)
    }
    this.correlateReports()
    this.updateLedger(rules)
  }

  /**
   * Ties DeepSeek's possibilities to the report values and record they rest on, and to what the patient has said.
   * Sent to the studio only when it changes. True when it emitted.
   */
  private correlateReports(): boolean {
    const r = this.reports
    if (!r || (!r.insight && !this.liveLinks.length)) return false
    const view: CaseView = r.insight ? correlate(r.insight, this.patient, r.files, this.utterances, this.handled) : { lines: [], cues: [] }
    if (this.liveLinks.length) view.live = this.liveLinks.map(l => ({ ...l, state: this.liveAsked(l) ? 'asked' : 'heard' }))
    const json = JSON.stringify(view)
    if (json === this.caseJson) return false
    this.caseJson = json
    this.reports = { ...r, case: view }
    this.emit({ type: 'reports', reports: this.reports })
    return true
  }

  /**
   * The consultation checklist ("Any medicines, even over the counter?", "Any breathlessness?") asks what is missing.
   * CHECKLIST=off keeps it off the lens for a doctor who finds it obvious; the one always kept is allergies before a
   * prescription when none are recorded, which guards a prescription. Interactions and red flags are untouched.
   */
  private checklistOn(c: Candidate) {
    if (c.basis.source !== 'Consultation checklist') return true
    return this.services.env.CHECKLIST !== 'off' || c.id === 'ask-allergies'
  }

  /** A live connection from DeepSeek: shown above the pre-visit cues, below every rule-based safety prompt. */
  addLiveLink(draft: LiveDraft, ms: number) {
    if (!this.listening) return
    // one connection per patient sentence: a second wording of the same link is a repeat
    if (this.liveLinks.some(l => l.quote === draft.quote && l.at === draft.at)) return
    this.liveLinks.push({ ...draft, id: `live-${++this.liveSeq}`, ms, state: 'heard' })
    this.evaluate()
    this.push()
  }

  /** What the lens shows now, and every report or live line shown this visit, so nothing repeats. */
  lensLines() {
    const now = this.current ? `${this.current.verb} · ${this.current.text}` : undefined
    return { now, shown: [...this.shownLines.values()] }
  }

  private liveAsked(l: LiveLink) {
    return this.handled.has(l.id) || handledByDoctor(l.resolve, l.at, this.utterances)
  }

  /** Report cues the patient has triggered, ranked below every rule-based Ask, Check and Note. */
  private reportCandidates(): Candidate[] {
    if (this.screen === 'brief' || this.screen === 'close' || this.screen === 'sent') return []
    const live: Candidate[] = this.liveLinks
      .filter(l => !this.liveAsked(l))
      .map(l => ({
        id: l.id,
        verb: l.verb,
        text: l.text,
        basis: { heard: `“${l.quote.replace(/[.?!]+$/, '').slice(0, 60)}”`, at: clock(l.at), record: l.evidence.join(' · '), risk: l.why, source: `${aiName(this.services.env)} live · ${(l.ms / 1000).toFixed(1)} s` },
        priority: 0.85,
        createdAt: l.at,
        resolve: l.resolve,
      }))
    const cues = cueCandidates(this.reports?.insight, this.utterances).map(c => ({
      id: c.id,
      verb: c.verb,
      text: c.text,
      basis: { heard: `“${c.basis.heard.replace(/[.?!]+$/, '').slice(0, 60)}”`, at: clock(c.basis.at), record: c.basis.record, risk: c.basis.risk, source: c.basis.source },
      priority: c.verb === 'Check' ? 0.8 : 0.5,
      createdAt: c.createdAt,
      resolve: c.resolve,
    }))
    // The partner follows the conversation: of everything tied to the reports, only the newest unhandled
    // connection competes for the lens (a live link wins a tie). Rule-based safety prompts still outrank it.
    const newest = [...live, ...cues].sort((a, b) => b.createdAt - a.createdAt || (b.id.startsWith('live-') ? 1 : 0) - (a.id.startsWith('live-') ? 1 : 0))[0]
    return newest ? [{ ...newest, priority: 0.85 }] : []
  }

  /** Every lead, for the studio's investigator panel and the note. Provisional (partial-only) leads are left out. */
  private updateLedger(all: Candidate[]) {
    // a running guess that the finished sentence has not confirmed yet stays off the list
    if (this.provisional.size) return
    const seen = new Set<string>()
    const items: Insight[] = []
    for (const c of [...all].sort((a, b) => a.createdAt - b.createdAt)) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      const state: Insight['state'] = this.handled.has(c.id) ? 'handled' : isResolved(c, this.facts.doctor) ? 'resolved' : this.current?.id === c.id ? 'showing' : 'waiting'
      items.push({ id: c.id, verb: c.verb, text: c.text, basis: c.basis, state, at: clock(c.createdAt), ...(c.plan ? { plan: c.plan } : {}), ...(c.safetynet ? { safetynet: c.safetynet } : {}) })
    }
    const json = JSON.stringify(items)
    if (json === this.ledgerJson) return
    this.ledgerJson = json
    this.ledger = items
    this.emit({ type: 'insights', items })
  }

  /** Every lead raised so far (read by the note writer and the tests). */
  insights(): Insight[] {
    return this.ledger
  }

  /**
   * The note's points for the PDF: what the patient reported (with timing), the results out of range, the reading
   * tied to the values it rests on, the plan, and what is still to cover. Short points, never quoted sentences.
   */
  noteData(when: Date): NoteData {
    const point = (t: string) => t.replace(/ · /g, ' — ')
    const heard: string[] = []
    for (const b of this.bullets) {
      if (b.id === 'b0' || /^Welcome/.test(b.text) || heard.some(h => sameSymptom(h, b.text))) continue
      // the history's own words carry timing and triggers: prefer them for the same symptom
      const f = this.findings.find(x => sameSymptom(x.finding, b.text) && x.detail)
      heard.push(point(f ? `${f.finding} · ${f.detail}` : b.text))
    }
    for (const f of this.findings) if (!heard.some(h => sameSymptom(h, f.finding))) heard.push(point(f.detail ? `${f.finding} · ${f.detail}` : f.finding))
    const files = usable(this.reports?.files ?? [])
    const printed = files.find(f => f.ageOnReport || f.sexOnReport)
    const age = this.patient.age || printed?.ageOnReport
    const sex = this.patient.sex ?? printed?.sexOnReport
    const lines = this.reports?.case?.lines ?? []
    const assessment = this.closeAssessment
      ? [{ condition: this.closeAssessment }]
      : [
          ...lines.map(l => {
            const values = l.links.filter(x => x.kind === 'report').map(x => x.text)
            const off = values.filter(v => /\b(?:low|high|critical)\b/i.test(v))
            return { condition: l.condition, likelihood: l.likelihood, rests: (off.length ? off : values.slice(0, 2)).slice(0, 4).join(' · ') || undefined }
          }),
          ...this.ledger.filter(i => i.verb === 'Consider' && !lines.some(l => sameSymptom(l.condition, i.text))).map(i => ({ condition: point(i.text) })),
        ]
    return {
      patient: this.patient.full || this.patient.name,
      detail: [age ? `Age ${age}` : '', sex === 'M' ? 'Male' : sex === 'F' ? 'Female' : ''].filter(Boolean).join(' · ') || undefined,
      when,
      reports: files.map(f => `${f.title}${f.date ? ` · ${shortDay(f.date)}` : ''}`),
      heard,
      results: files.flatMap(f => f.values.filter(v => v.flag && v.flag !== 'normal').map(v => ({ name: v.name, value: `${v.value}${v.unit ? ` ${v.unit}` : ''}`, range: v.range, flag: v.flag! }))),
      assessment,
      plan: [...this.plans, ...this.orders.map(o => `${o} today`)],
      open: this.ledger.filter(i => i.verb === 'Ask' && i.state !== 'handled' && i.state !== 'resolved').map(i => i.text.replace(/\?$/, '')),
    }
  }

  private tick() {
    if (this.screen === 'paused' || this.screen === 'sent') return
    const before = this.current?.id
    this.evaluate()
    if (this.screen === 'listen' || this.screen === 'basis' || this.current?.id !== before) this.push()
  }

  gesture(g: Gesture) {
    switch (this.screen) {
      case 'brief':
        if (g === 'tap') this.start()
        break
      case 'listen':
        if (g === 'tap' && this.current) this.handle()
        else if (g === 'down' && this.current) this.go('basis')
        else if (g === 'long') this.pause()
        break
      case 'basis':
        if (g === 'tap') {
          this.handle()
          this.go('listen')
        } else if (g === 'double' || g === 'up') this.go('listen')
        break
      case 'paused':
        if (g === 'tap' || g === 'long') this.resume()
        break
      case 'close':
        if (g === 'tap') this.send()
        else if (g === 'double') this.go(this.returnTo)
        break
      case 'sent':
        if (g === 'up') this.retryFailed()
        else if (g === 'tap') {
          this.reset(this.nextPatient().id)
          this.push()
        }
        break
    }
  }

  menu(a: MenuAction) {
    if (a === 'start') this.start()
    else if (a === 'why' && this.current && this.screen === 'listen') this.go('basis')
    else if (a === 'pause') this.screen === 'paused' ? this.resume() : this.pause()
    else if (a === 'end') this.toClose()
    else if (a === 'strike') this.strike()
    else if (a === 'verbal-consent') this.verbalConsent()
  }

  private handle() {
    if (!this.current) return
    const c = this.current
    this.handled.add(c.id)
    this.current = undefined
    // "Is this J. Okafor?" — a tap says yes: switch to their record and re-read everything heard
    const other = c.id.startsWith('id:other:') ? c.id.slice('id:other:'.length) : undefined
    // "New patient: Rayan? · tap to open": a tap takes them in and the visit becomes theirs
    const heard = c.id.startsWith('id:unknown:') && this.facts.inv.identity?.kind === 'unknown' ? this.facts.inv.identity.heard : undefined
    const target = other ?? (heard ? this.takeIn(heard).id : undefined)
    if (target) {
      const handled = new Set(this.handled)
      const p = patients.find(x => x.id === target)
      if (p) this.greet(p)
      this.switchPatient(target)
      this.handled = handled
      this.idConfirmed = true
    }
    this.evaluate()
    this.push()
  }

  private go(s: Screen) {
    this.screen = s
    this.push()
  }

  private pause() {
    if (this.screen !== 'listen') return
    this.pausedAt = Date.now()
    this.screen = 'paused'
    this.push()
  }

  private resume() {
    this.pausedTotal += Date.now() - this.pausedAt
    this.screen = 'listen'
    this.push()
  }

  private toClose() {
    if (this.screen === 'sent' || this.screen === 'close' || this.screen === 'brief') return
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
    if (this.screen === 'paused') this.resume()
    this.returnTo = 'listen'
    this.screen = 'close'
    this.emitClosePreview()
    this.startLetter()
    this.push()
  }

  /**
   * "Can I have that in Hindi too?": the letter goes in that language, with the English beneath it. Said by either
   * side, during the visit or on the close screen; the record keeps the patient's own language untouched.
   */
  private letterIn?: string
  private hearLanguage(text: string) {
    const m = text.match(/\b(?:in|into)\s+(hindi|arabic|urdu|malayalam|tamil|bengali|bangla|punjabi|gujarati|marathi|telugu|spanish|french|german|portuguese|russian|chinese|mandarin|tagalog|filipino|persian|farsi|turkish)\b/i)
    if (!m) return
    const lang = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()
    if (lang === this.letterIn) return
    this.letterIn = lang
    if (this.screen === 'close') this.emitClosePreview()
  }

  /** The clinic's time zone, for follow-up dates. */
  clinicTz() {
    return this.services.env.CLINIC_TZ || 'Asia/Dubai'
  }

  /** The doctor approves the exact wording that can be sent; Claude may only revise the preview before approval. */
  private emitClosePreview() {
    const base = { ...buildOutputs(this), preview: true }
    this.outputs = base
    this.audit({ type: 'close-preview', writer: base.writer ?? 'deterministic' })
    this.emit({ type: 'outputs', outputs: base })
    const run = ++this.closeWriteRun
    const facts = {
      transcript: this.utterances.map(u => `${u.speaker}: ${u.text}`).join('\n'),
      medicines: this.patient.medicines.map(m => drugById.get(m.drug)?.label ?? m.drug),
      // the patient's own letter is already in their language: Claude rewrites the note, not the letter
      language: this.letterIn ?? (this.personalLetter ? 'English' : this.patient.language),
    }
    // a letter asked for in another language gets a second try if a guard held the first one back
    void rewriteOutputs(base, this.services.env, fetch, facts)
      .then(first => (first.detail === 'claude' || !this.letterIn ? first : rewriteOutputs(base, this.services.env, fetch, facts)))
      .then(rewritten => {
      if (run !== this.closeWriteRun || this.screen !== 'close' || this.outputs !== base || rewritten.detail !== 'claude') return
      this.outputs = { ...rewritten.outputs, preview: true }
      // asked for another language: theirs first, the English beneath, in one letter
      const letter = this.outputs.letter
      if (this.letterIn && letter && base.letter && letter.language !== 'English') {
        this.outputs.letter = { ...letter, language: `${letter.language} + English`, body: `${letter.body}

———
English

${base.letter.body}` }
      }
      this.audit({ type: 'close-preview', writer: 'claude' })
      this.emit({ type: 'outputs', outputs: this.outputs })
      this.push()
    })
  }

  /** Whether a close-screen output is still wanted after a voice edit. */
  closeWanted(id: CloseItem['id']) {
    return !this.closeOmissions.has(id)
  }

  /**
   * Voice edits allowed on the close screen. The command gate is deliberately narrow:
   * only sentences beginning with move/change/no/skip/add/cancel are treated as commands,
   * and command sentences never become transcript facts or lens bullets.
   */
  private closeCommand(text: string) {
    const assessment = dictatedAssessment(text)
    if (assessment !== undefined) {
      this.closeAssessment = assessment
      this.audit({ type: 'voice-edit', detail: 'assessment' })
      return true
    }
    const lower = text.trim().toLowerCase()
    if (!/^(move|change|no|skip|add|cancel)\b/.test(lower)) return false

    if (!looksLikeCloseCommand(lower)) return false
    const moved = moveCommandWhen(lower)
    if (moved) {
      this.followup = moved
      this.closeFollowup = moved
      this.followupConfirmation = undefined
      this.closeOmissions.delete('followup')
      this.audit({ type: 'voice-edit', detail: 'followup' })
      return true
    }

    const targets = closeTargets(lower)
    if (/^(no|skip|cancel)\b/.test(lower)) {
      if (targets.letter) this.closeOmissions.add('letter')
      if (targets.followup) this.closeOmissions.add('followup')
      if (targets.orders) this.closeOmissions.add('orders')
      if (targets.note) this.closeOmissions.add('note')
      this.audit({ type: 'voice-edit', detail: 'omit outputs' })
      return true
    }

    if (/^add\b/.test(lower)) {
      if (targets.order) {
        this.closeAddedOrders.add(targets.order)
        if (!this.orders.includes(targets.order)) this.orders.push(targets.order)
        this.closeOmissions.delete('orders')
      }
      if (targets.letter) this.closeOmissions.delete('letter')
      if (targets.followup) this.closeOmissions.delete('followup')
      this.audit({ type: 'voice-edit', detail: 'restore or add outputs' })
      return true
    }
    return false
  }

  private closeItems(): CloseItem[] {
    const items: CloseItem[] = [
      // name only where the note really goes: Notion alone until mail is set up
      { id: 'note', label: 'Visit note', app: this.services.env.NOTION_TOKEN && !(this.services.env.SMTP_PASS || this.services.env.GOOGLE_CLIENT_ID) ? 'Notion' : 'Notion + Gmail' },
      ...(this.followup ? [{ id: 'followup' as const, label: `Follow-up ${this.followup.replace(' morning', ' am').replace(' afternoon', ' pm')}`, app: 'Calendar' }] : []),
      { id: 'letter', label: `Letter in ${this.letterLanguage()}`, app: 'Gmail' },
      ...(this.orders.length ? [{ id: 'orders' as const, label: `${this.orders.join(', ')} order`, app: 'Gmail · nurse' }] : []),
    ]
    return items.filter(item => this.closeWanted(item.id))
  }

  /**
   * Whether Claude will translate the plain letter (a key is set, the patient's language is not English and
   * no personal letter was written). The translated letter keeps main's validated summary format.
   */
  claudeTranslatesLetter(): boolean {
    return !!this.services.env.ANTHROPIC_API_KEY && ((this.letterIn ?? this.patient.language).trim().toLowerCase() !== 'english') && !this.personalLetter
  }

  /** The language the letter will really be in: theirs when a personal letter is being written, else English. */
  letterLanguage(): string {
    if (this.letterIn && !this.personalLetter) return this.outputs?.letter?.language?.includes('+') ? this.outputs.letter.language : `${this.letterIn} + English`
    return this.personalLetter?.language ?? (this.letterPending ? this.patient.language : this.outputs?.letter?.language ?? letterLanguage())
  }

  /** At the close screen: the patient's own letter starts being written, from what the visit decided. */
  private startLetter() {
    const facts = letterFactsFrom({
      name: firstName(this.patient),
      language: this.patient.language,
      bullets: this.bullets.map(b => b.text),
      plans: this.plans,
      orders: this.orders,
      followup: this.followup,
      safetynet: this.insights().flatMap(i => (i.safetynet && i.state !== 'handled' ? [i.safetynet] : [])),
    })
    const key = JSON.stringify(facts)
    if (key === this.letterKey) return
    this.letterKey = key
    this.personalLetter = undefined
    this.letterNote = undefined
    const writer = this.opts.writeLetter ?? (this.services.env.OPENROUTER_API_KEY && this.services.env.LETTERS !== 'off' ? writeLetter : undefined)
    if (!writer) return
    this.letterPending = true
    const job = writer(facts).then(r => {
      if (this.letterJob !== job) return
      this.letterPending = false
      if (r.ok) this.personalLetter = { ...r.letter, language: facts.language, model: r.model, usd: r.usd }
      else this.letterNote = r.error
      // the doctor approves what is sent: the preview now shows the letter that will go
      if (this.screen === 'close') {
        this.emitClosePreview()
        this.push()
      }
    })
    this.letterJob = job
  }

  /** One tap sends: if the letter is still being written, wait for it (a few seconds at most). */
  private send() {
    if (this.sending) return
    if (this.letterPending && this.letterJob) {
      this.sending = true
      this.push()
      void Promise.race([this.letterJob, new Promise(r => setTimeout(r, 8000))]).then(() => {
        this.sending = false
        if (this.screen === 'close') this.finishSend()
      })
      return
    }
    this.finishSend()
  }

  private finishSend() {
    this.closeWriteRun++
    const previewed = this.outputs?.preview ? this.outputs : buildOutputs(this)
    this.outputs = { ...previewed }
    delete this.outputs.preview
    this.emit({ type: 'outputs', outputs: this.outputs })
    this.remember()
    this.clearTimers()
    this.activeSinks = this.opts.sinks ?? this.services.sinks?.() ?? this.services.demoSinks?.() ?? demoSinks()
    this.deliveries = this.closeItems().map(item => ({ id: item.id, label: item.label, apps: item.app, status: 'pending' as const }))
    this.audit({ type: 'approve', writer: this.outputs.writer ?? 'deterministic', ids: this.deliveries.map(d => d.id) })
    this.screen = 'sent'
    this.emit({ type: 'deliveries', items: this.deliveries })
    this.push()
    this.delivering = (async () => {
      await this.runSinks(this.deliveries.map(d => d.id))
    })()
  }

  private async runSinks(ids: Delivery['id'][]) {
    const run = ++this.deliveryRun
    const outputs = this.outputs
    if (!outputs) return
    const sinks = (this.activeSinks ?? []).filter(sink => ids.includes(sink.id) && this.deliveries.some(d => d.id === sink.id))
    await Promise.allSettled(
      sinks.map(async sink => {
        let next: Omit<Delivery, 'id' | 'label' | 'apps'>
        try {
          next = await sink.deliver(outputs, this.patient)
        } catch (error) {
          next = { status: 'failed', detail: error instanceof Error ? error.message : String(error) }
        }
        if (run !== this.deliveryRun || this.screen !== 'sent') return
        const d = this.deliveries.find(x => x.id === sink.id)
        if (!d) return
        d.status = next.status
        d.detail = next.detail
        d.url = next.url
        this.audit({ type: 'delivery', delivery: d.id, status: d.status, detail: auditDeliveryDetail(d.detail) })
        this.emit({ type: 'deliveries', items: this.deliveries })
        this.push()
      }),
    )
  }

  private retryFailed() {
    if (!this.outputs) return
    const failed = this.deliveries.filter(d => d.status === 'failed')
    if (!failed.length || this.deliveries.some(d => d.status === 'pending')) return
    for (const d of failed) {
      d.status = 'pending'
      d.detail = undefined
    }
    this.emit({ type: 'deliveries', items: this.deliveries })
    this.audit({ type: 'retry', ids: failed.map(d => d.id) })
    this.push()
    this.delivering = this.runSinks(failed.map(d => d.id))
  }

  private sentTitle() {
    const ds = this.deliveries
    if (!ds.length) return 'Nothing selected'
    if (ds.some(d => d.status === 'pending')) return 'Sending…'
    const demo = ds.filter(d => d.status === 'demo').length
    if (ds.length && demo === ds.length) return 'Demo · nothing sent'
    const ok = ds.filter(d => d.status === 'sent' || d.status === 'drafted').length
    const failed = ds.filter(d => d.status === 'failed').length
    if (failed) return `${ok} sent · ${failed} failed`
    if (demo) return `${ok} sent · ${demo} demo`
    return `${ok} sent`
  }

  /** At close: write the visit to the patient's memory, and learn how this doctor handles suggestions. */
  private remember() {
    const today = new Date().toISOString().slice(0, 10)
    const said = this.bullets.filter(b => !/ · was |^Welcome|^.+ read$/.test(b.text)).map(b => b.text)
    // someone we took in: what they told us today is their record next time
    const person = this.services.memory.people().find(p => p.id === this.patient.id)
    if (person) {
      const inv = this.facts.inv
      const stopped = (id: string) => inv.stopped.has(id) || this.plans.some(p => /^(Stop|Avoid) /.test(p) && planKey(p) === drugById.get(id)?.label.toLowerCase())
      person.lastSeen = today
      person.medicines = [...new Set([...person.medicines, ...inv.taking.keys(), ...inv.prescribed.keys()])].filter(id => !stopped(id))
      for (const a of inv.saidAllergies.values()) if (!person.allergies.includes(a.shown)) person.allergies.push(a.shown)
      this.services.memory.savePerson(person)
      Object.assign(this.patient, personPatient(person))
    }
    this.services.memory.addVisit(this.patient.id, {
      date: today,
      reason: this.patient.reason === 'Walk-in' ? said[0] ?? 'Walk-in' : this.patient.reason,
      said,
      obs: [...this.obs],
      plans: [...this.plans],
      orders: [...this.orders],
      followup: this.followup,
      notes: [...this.ledger.filter(i => i.verb !== 'Ask' && !i.id.startsWith('id:')).map(i => `${i.verb}: ${i.text}`), ...(this.consentOk === true ? ['Consent given'] : [])],
    })
    for (const a of askRules) {
      if (![...this.shown].includes(a.id)) continue
      const h = this.services.memory.habit(a.id)
      h.shown++
      const asked = this.facts.doctor.some(d => a.asked.some(k => d.quote.toLowerCase().includes(k)))
      if (asked) h.acted++
      else if (this.handled.has(a.id)) h.dismissed++
    }
    this.services.memory.saveDoctor()
    this.emit({ type: 'memory', memory: this.memoryView() })
  }

  private clearTimers() {
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = undefined
    this.startedAt = 0
  }

  /** What the clinic knew before anyone spoke, beyond the record: lab results (a lab email) and the last visit. */
  knownFacts(): string[] {
    const labs = this.facts.record.labs.map(l => `${l.name} ${l.value} on ${shortDate(l.date)} (lab result)`)
    const last = this.lastVisitLine()
    return [...labs, ...(last ? [`Last visit: ${last.line}`] : [])]
  }

  /** One short line for the brief: when, the reading, what changed, dropping right-side parts to fit. */
  private lastVisitLine(): { line: string; source: 'Notion' | 'Memory' } | undefined {
    const remote = this.services.readLastVisit?.(this.patient)
    const v = remote?.active ? remote.visit : this.services.memory.lastVisit(this.patient.id)
    if (!v) return
    const started = v.plans.find(p => /^start /i.test(p))
    const parts = [shortDate(v.date), v.obs.find(o => o.startsWith('BP ')), started ? started.replace(/^start /i, '').replace(/ \d+\s*mg.*$/i, '') + ' started' : v.plans[0]].filter(Boolean) as string[]
    while (parts.length > 1 && parts.join(' · ').length > 30) parts.pop()
    return { line: parts.join(' · '), source: remote?.active ? 'Notion' : 'Memory' }
  }

  memoryView(): MemoryView {
    return {
      patient: this.patient.name,
      visits: this.services.memory
        .patient(this.patient.id)
        .visits.slice(-5)
        .reverse()
        .map(v => ({ date: shortDate(v.date), line: [v.reason, ...v.obs, ...v.plans].filter(Boolean).join(' · ') })),
      learned: this.services.memory.doctor.corrections.slice(-12).reverse(),
      terms: this.services.memory.doctor.terms.slice(-20).reverse(),
      habits: { ...this.services.memory.doctor.habits },
    }
  }

  /** Tell Whisper which words to expect: this patient's medicines and allergies, and the doctor's own words. */
  private writeSttPrompt() {
    const meds = this.patient.medicines.map(m => drugById.get(m.drug)?.label ?? m.drug)
    const extra = [
      `${this.patient.full ? `Patient: ${this.patient.full}. ` : ''}Today's list: ${patients.map(p => p.full).filter(Boolean).join(', ')}.`,
      `This patient takes ${meds.join(', ')}.`,
      this.patient.allergies.length ? `Allergic to ${this.patient.allergies.join(', ')}.` : '',
      this.services.memory.doctor.terms.length ? `Also: ${this.services.memory.doctor.terms.slice(-20).join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    this.services.writeSttPrompt(extra)
  }

  state(): LensState {
    const s: LensState = { screen: this.screen, status: '', clock: clock(this.elapsed()), bullets: this.bullets.slice(-3) }
    switch (this.screen) {
      case 'brief': {
        s.status = this.consentOk === false ? 'Consent declined' : this.consentOk === true ? 'Consent given' : this.opts.requireConsent ? 'Consent needed' : 'Next patient'
        s.consent = this.consentOk === false ? 'declined' : this.consentOk === true ? 'given' : this.opts.requireConsent ? 'needed' : undefined
        const schedule = this.services.readSchedule?.(this.patient) ?? { slot: this.patient.slot, reason: this.patient.reason, source: 'Record' as const }
        s.clock = schedule.slot
        const last = this.lastVisitLine()
        const lab = labLine(this.facts.record.labs)
        s.brief = {
          name: briefName(this.patient),
          rows: [
            ['When', `${schedule.slot} · ${schedule.reason}`, schedule.source],
            ['Takes', takesLine(this.patient.medicines.map(m => drugById.get(m.drug)?.label ?? m.drug)), 'Record'],
            ...(lab ? [['Lab', lab[0], lab[1]?.startsWith('Gmail') ? 'Gmail' : 'Record'] as [string, string, string]] : []),
            ...this.reportRow(),
            ...(last ? [['Last', last.line, last.source] as [string, string, string]] : []),
          ].slice(0, 4) as [string, string, string][],
        }
        break
      }
      case 'listen': {
        const available = this.activeAvailability()
        // the name appears once the person in the room has said it (G2's font has no tick glyph)
        s.status = available ? fit(`● ${available.text}`, 30) : this.idConfirmed ? `● Listening · ${this.patient.name}` : '● Listening'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      }
      case 'paused':
        s.status = '○ Paused'
        break
      case 'basis':
        s.status = this.current?.verb === 'Note' ? 'Why this note' : this.current?.verb === 'Check' ? 'Why this check' : this.current?.verb === 'Consider' ? 'Why consider this' : 'Why this question'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      case 'close': {
        // before anything is sent: how many leads were raised and never acted on (they are in the note's plan)
        const open = openLeads(this)
        s.status = this.sending ? 'Writing the letter…' : open ? `Close visit? · ${open} open` : 'Close visit?'
        s.close = this.closeItems()
        if (this.closeAssessment) s.assessment = true
        break
      }
      case 'sent':
        s.status = 'Visit closed'
        s.sentTitle = this.sentTitle()
        s.sent = this.deliveries.slice(0, 4).map(d => fit(`${compactSentLabel(d.label)} · ${d.apps} · ${deliveryState(d)}`, 36))
        break
    }
    const available = this.activeAvailability()
    if (available) s.availability = { text: available.text, source: available.source }
    return s
  }

  /** One brief row for the reports: a name that does not match comes first, then the reading. */
  private reportRow(): [string, string, string][] {
    const r = this.reports
    if (!r?.files.length) return []
    if (r.files.some(f => f.nameMatches === false)) return [['Report', 'Name differs · check it', 'Report']]
    if (r.insight) return [['Report', r.insight.headline, r.insight.by === 'deepseek' ? (r.insight.model?.startsWith('claude') ? 'Claude' : 'DeepSeek') : 'Report']]
    if (r.files.some(f => f.status === 'reading')) return [['Report', 'Reading…', 'Report']]
    return []
  }

  get replaying() {
    return this.replayName
  }
}
