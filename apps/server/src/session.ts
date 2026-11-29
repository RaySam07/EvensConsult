// One consultation, from brief to sent. The glasses only draw what this emits.
//
// Three loops keep it right:
//   recalibration  every sentence is corrected before it is read (learned fixes, sounds-like medicines),
//                  and a doctor's edit rebuilds the whole visit from the corrected transcript
//   memory         the patient's past visits feed the brief and the lens; the visit is written at close;
//                  the doctor's fixes and habits are kept between visits
//   instant        a safety note can fire from the live partial, before the sentence ends
import type { Bullet, CaseView, CloseItem, Coded, Delivery, Gesture, LensState, LiveLink, MemoryView, MenuAction, ReportsView, Screen, ServerMsg, SpeakerMode, TranscriptFix, Utterance, VisitOutputs } from '../../../packages/protocol/index'
import { Extractor, SYMPTOM_TAGS, findDrugs, lineIsAbout, parseFollowup, type Speaker } from './engine/extract'
import { candidates, choose, clock, isResolved, type Candidate, type VisitFacts } from './engine/safety'
import type { LabResult } from './engine/labs'
import { correlate, cueCandidates, handledByDoctor } from './engine/reports'
import type { Finding, LiveDraft } from './engine/live'
import { allergyClasses, askRules, drugById, loadVisit, patients, terminology, type Patient } from './engine/rules-data'
import { Lexicon, learnFromEdit, recalibrate } from './engine/recalibrate'
import { shortDate } from './memory-core'
import { buildOutputs, letterLanguage } from './outputs'
import { demoSinks, type Sink } from './delivery'
import { rewriteOutputs } from './integrations/writer'
import { availabilityText, confirmedFollowup, followupDay } from './engine/availability'
import { defaultServices } from '#platform-services'
import type { SessionServices } from './services'

const DOCTOR_LINE =
  /\?\s*$|^(so|okay|ok|right|alright|good)\b[, ]|^(let's|let me|i'd like|i would like|i will|i'll|we'll|we will|you should|please|take|stop|come back|your (blood pressure|bp|pulse|heart rate)|have you|do you|does it|did you|are you|is it|any|how|when|where|what|which|can you)\b/i

/** Who said it, when one microphone hears both: questions and instructions are the doctor's. */
export function guessSpeaker(text: string): Speaker {
  return DOCTOR_LINE.test(text.trim()) ? 'doctor' : 'patient'
}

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
  const base = p.age ? `${p.name}, ${p.age}` : p.name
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

  constructor(private opts: { replay?: string; speed?: number; sinks?: Sink[]; requireConsent?: boolean } = {}, private services: SessionServices = defaultServices()) {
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
    return () => this.listeners.delete(fn)
  }

  private emit(msg: ServerMsg) {
    for (const fn of this.listeners) fn(msg)
  }

  private audit(event: Omit<Parameters<NonNullable<SessionServices['audit']>>[0], 'patient'>) {
    this.services.audit?.({ ...event, patient: this.patient.id })
  }

  private push() {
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
    this.lexicon = new Lexicon([...this.services.memory.doctor.terms])
    this.reports = this.services.readReports?.(this.patient.id)
    this.caseJson = ''
    this.liveLinks = []
    this.findings = []
    this.clearFacts()
    this.writeSttPrompt()
    this.emit({ type: 'memory', memory: this.memoryView() })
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

  /** Everything derived from the transcript. Rebuilt from scratch after a correction. */
  private clearFacts() {
    this.bullets = []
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
        allergies: [...this.patient.allergies],
        labs,
      },
      spokenDrugs: new Map(),
      noncurrentDrugs: new Map(),
      spokenAllergies: new Map(),
      deniedAllergies: new Map(),
      tags: new Map(),
      negatedTags: new Map(),
      doctor: [],
      askDelay,
    }
    if (this.closeFollowup) this.followup = this.closeFollowup
    for (const order of this.closeAddedOrders) if (!this.orders.includes(order)) this.orders.push(order)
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

  private recordNames() {
    return this.patient.medicines.flatMap(m => drugById.get(m.drug)?.names ?? [m.drug])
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
    const onLens = new Set(this.bullets.map(b => b.text.split(' · ')[0].toLowerCase()))
    for (const f of fresh) {
      if (onLens.has(head(f))) continue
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

  /** What this sentence added: new lens lines, coded findings, medicines and allergies, in plain words. */
  private tookFrom(u: Utterance, before: Set<string>): string[] {
    const out = this.bullets.filter(b => !before.has(b.text)).map(b => b.text)
    for (const [tag, m] of this.facts.tags) {
      if (m.at !== u.at || m.quote !== u.text) continue
      const c = terminology.icd10cm[tag]
      if (c) out.push(`${c.name} · ICD-10 ${c.code}`)
    }
    for (const [, m] of this.facts.spokenDrugs) if (m.at === u.at && m.quote === u.text) out.push(`${m.drug.label} · ${m.speaker === 'doctor' ? 'plan' : 'taking'}`)
    for (const [a, m] of this.facts.spokenAllergies) if (m.at === u.at && m.quote === u.text) out.push(`Allergy · ${a}`)
    for (const [tag, m] of this.facts.negatedTags) {
      if (m.at !== u.at || m.quote !== u.text) continue
      const c = terminology.icd10cm[tag]
      out.push(`No ${(c?.name ?? tag.replace(/_/g, ' ')).toLowerCase()}`)
    }
    return [...new Set(out)]
  }

  /** Read one corrected sentence into the visit's facts and the lens. */
  private absorb(u: Utterance) {
    const { speaker, text, at } = u
    const x = this.extractor.run(text, speaker)
    const confirmedDrugs = new Set<string>()
    for (const d of x.drugs) {
      // A doctor's question or avoidance instruction is not patient use. Positive doctor plans
      // (start/continue/PRN) do count because they create or confirm exposure.
      const label = d.label.toLowerCase()
      const doctorUse = x.prescribedDrugs.some(p => p.id === d.id) || x.plans.some(plan => {
        const p = this.planParts(plan)
        return (p.action === 'start' || p.action === 'continue' || p.action === 'prn' || p.action === 'increase' || p.action === 'reduce') && p.key === label
      })
      if (speaker === 'doctor' && !doctorUse) continue
      confirmedDrugs.add(d.id)
      if (!this.facts.spokenDrugs.has(d.id) || this.provisional.has(d.id)) {
        this.facts.spokenDrugs.set(d.id, { drug: d, quote: text, speaker, at: this.provisional.has(d.id) ? this.facts.spokenDrugs.get(d.id)!.at : at })
        this.provisional.delete(d.id)
      }
    }
    // A later patient correction can retract earlier use: "Sorry, I mean I stopped it last month."
    if (speaker === 'patient') {
      for (const d of x.negatedDrugs) {
        if (!confirmedDrugs.has(d.id)) this.facts.spokenDrugs.delete(d.id)
      }
      for (const d of x.drugs) {
        this.facts.noncurrentDrugs.delete(d.id)
        this.removeBullet(`Not taking ${d.label.toLowerCase()}`)
      }
      for (const d of x.noncurrentDrugs) {
        this.removeBullet(`Took ${d.label.toLowerCase()}`)
        this.removeBullet(`Takes ${d.label.toLowerCase()}`)
        if (!confirmedDrugs.has(d.id) && this.facts.record.drugs.some(recorded => recorded.id === d.id)) {
          this.facts.noncurrentDrugs.set(d.id, { drug: d, quote: text, at })
        }
      }
    }
    // A live partial is provisional: if the finished sentence does not confirm that medicine
    // as use, the early fact must not survive as a false interaction alert.
    for (const id of [...this.provisional]) {
      if (confirmedDrugs.has(id)) continue
      this.facts.spokenDrugs.delete(id)
      this.provisional.delete(id)
    }
    const allergyLabel = (key: string) => key === 'penicillin' ? 'Penicillin' : allergyClasses.find(c => c.key === key)?.label ?? drugById.get(key)?.label ?? `${key.charAt(0).toUpperCase()}${key.slice(1)}`
    for (const allergy of x.allergies) {
      this.facts.noKnownAllergies = undefined
      this.removeBullet('No known allergies')
      this.facts.spokenAllergies.set(allergy, { quote: text, at })
      this.facts.deniedAllergies.delete(allergy)
      this.removeBullet(`No ${allergy} allergy`)
    }
    for (const allergy of x.negatedAllergies) {
      this.facts.spokenAllergies.delete(allergy)
      this.removeBullet(`${allergyLabel(allergy)} allergy`)
      if (speaker === 'patient' && this.facts.record.allergies.includes(allergy)) {
        this.facts.deniedAllergies.set(allergy, { quote: text, at })
        this.addBullet(`No ${allergy} allergy`)
      }
    }
    if (speaker === 'patient' && x.noKnownAllergies && !x.allergies.length) {
      for (const allergy of [...this.facts.spokenAllergies.keys()]) this.removeBullet(`${allergyLabel(allergy)} allergy`)
      this.facts.spokenAllergies.clear()
      this.facts.noKnownAllergies = { quote: text, at }
    }
    if (speaker === 'doctor') {
      this.facts.doctor.push({ quote: text, at })
      for (const d of x.cancelledDrugs) {
        this.removePlansFor(d.label.toLowerCase())
        if (this.facts.spokenDrugs.get(d.id)?.speaker === 'doctor') this.facts.spokenDrugs.delete(d.id)
      }
      this.addPlans(x.plans)
      for (const order of x.cancelledOrders) this.orders = this.orders.filter(o => o !== order)
      this.orders.push(...x.orders.filter(o => !this.orders.includes(o)))
      for (const o of x.obs.filter(o => !this.obs.includes(o))) {
        const kind = o.match(/^(BP|Pulse|Temp|SpO2|RR)\b/)?.[1]
        if (kind) this.obs = this.obs.filter(existing => !existing.startsWith(`${kind} `))
        this.obs.push(o)
        // memory on the lens: today's reading next to the last one on file
        const before = o.startsWith('BP ') ? this.services.memory.lastBp(this.patient.id) : undefined
        if (before) this.addBullet(`${o} · was ${before.value}`)
      }
      if (x.cancelledFollowup) this.followup = undefined
      if (x.followup) this.followup = x.followup
      if (x.prescribing && this.facts.prescribingAt === undefined) this.facts.prescribingAt = at
      return
    }
    for (const t of x.tags) {
      if (!this.facts.tags.has(t)) this.facts.tags.set(t, { quote: text, at })
      this.facts.negatedTags.delete(t)
      if (t === 'radiation_arm_jaw') this.removeBullet('No spread to arm or jaw')
      if (t === 'breathless') this.removeBullet('Breathing fine')
    }
    for (const t of x.negated) {
      this.facts.tags.delete(t)
      this.facts.negatedTags.set(t, { quote: text, at })
      this.removeBulletsForTag(t)
    }
    for (const b of x.bullets) {
      const id = this.addBullet(b)
      const tag = x.tags.find(t => SYMPTOM_TAGS.has(t) && !this.symptomText.has(t) && lineIsAbout(t, b))
      if (tag && id) {
        this.symptomText.set(tag, b)
        this.symptomBullet = id
      }
    }
    // "Actually, more like a week": revise the line in place instead of adding a new one
    if (x.revise && this.symptomBullet) {
      const bl = this.bullets.find(b => b.id === this.symptomBullet)
      if (bl) {
        const old = bl.text
        bl.text = `${bl.text.split(' · ')[0]} · ${x.revise.duration}`
        for (const [k, v] of this.symptomText) if (v === old) this.symptomText.set(k, bl.text)
      }
    }
  }

  private planParts(plan: string) {
    const canonicalKey = (key: string) => key.replace(/\s+(?:to\s+)?\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b.*$/i, '').replace(/\s+(?:once daily|twice daily|three times daily|four times daily|every morning|every night|at night|at bedtime|every \d+ hours)(?:\s+for\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?))?\s*$/i, '')
    if (/\s+if needed$/i.test(plan)) return { action: 'prn', key: canonicalKey(plan.replace(/\s+if needed$/i, '').toLowerCase()) }
    const [action = '', ...rest] = plan.split(' ')
    return { action: action.toLowerCase(), key: canonicalKey(rest.join(' ').toLowerCase()) }
  }

  private removePlansFor(key: string) {
    this.plans = this.plans.filter(p => this.planParts(p).key !== key)
  }

  private addPlans(plans: string[]) {
    for (const plan of plans) {
      const next = this.planParts(plan)
      this.plans = this.plans.filter(existing => this.planParts(existing).key !== next.key)
      if (!this.plans.includes(plan)) this.plans.push(plan)
    }
  }

  private removeBulletsForTag(tag: string) {
    this.bullets = this.bullets.filter(b => !lineIsAbout(tag, b.text))
  }

  private removeBullet(prefix: string) {
    const index = this.bullets.findIndex(b => b.text.startsWith(prefix))
    if (index >= 0) this.bullets.splice(index, 1)
  }

  private addBullet(text: string): string | undefined {
    if (this.struck.has(text) || this.bullets.some(e => e.text === text)) return
    const id = `b${this.bullets.length + 1}`
    this.bullets.push({ id, text })
    return id
  }

  /** A finished sentence from live speech: decide whose it is, then hear it. */
  heardLive(text: string) {
    const guessed: Speaker = this.speaker === 'auto' ? guessSpeaker(text) : this.speaker
    const who: Speaker = this.speaker === 'auto' && this.screen === 'close' && looksLikeCloseCommand(text) ? 'doctor' : guessed
    this.hear(who, text)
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
    if (!found.length || /\b(never|don't|do not|not|allergic|allergy|stopped|came off|told to stop|avoid)\b/.test(lower)) return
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
      const learned = learnFromEdit(u.text, next)
      for (const l of learned) {
        this.services.memory.learn(l.heard, l.correct)
        for (const w of l.correct.split(/\s+/)) this.lexicon.add(w)
      }
      u.heard ??= u.text
      u.fixes = [...(u.fixes ?? []), ...learned.map(l => ({ from: l.heard, to: l.correct, why: 'doctor' }) as TranscriptFix)]
      u.text = next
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

  private rebuild() {
    const labs = this.facts?.record.labs ?? []
    this.clearFacts()
    this.facts.record.labs = labs
    for (const u of this.utterances) {
      this.absorb(u)
      this.replayFollowupConfirmation(u)
    }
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

  private evaluate() {
    this.facts.now = Math.max(this.elapsed(), this.utterances.at(-1)?.at ?? 0)
    const pending = [...candidates(this.facts).filter(c => this.checklistOn(c)), ...this.reportCandidates()].filter(c => !this.handled.has(c.id) && !isResolved(c, this.facts.doctor))
    const next = choose(pending, this.current)
    if (this.current && next?.id !== this.current.id && this.screen === 'basis') this.screen = 'listen'
    this.current = next
    if (next) {
      this.shown.add(next.id)
      this.shownLines.set(next.id, `${next.verb} · ${next.text}`)
    }
    this.correlateReports()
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
        basis: { heard: `“${l.quote.replace(/[.?!]+$/, '').slice(0, 60)}”`, at: clock(l.at), record: l.evidence.join(' · '), risk: l.why, source: `DeepSeek live · ${(l.ms / 1000).toFixed(1)} s` },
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
          const index = patients.findIndex(p => p.id === this.patient.id)
          this.reset(patients[(index + 1) % patients.length]?.id)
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
    this.handled.add(this.current.id)
    this.current = undefined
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
    this.push()
  }

  /** The doctor approves the exact wording that can be sent; Claude may only revise the preview before approval. */
  private emitClosePreview() {
    const base = { ...buildOutputs(this), preview: true }
    this.outputs = base
    this.audit({ type: 'close-preview', writer: base.writer ?? 'deterministic' })
    this.emit({ type: 'outputs', outputs: base })
    const run = ++this.closeWriteRun
    void rewriteOutputs(base, this.services.env, fetch, {
      transcript: this.utterances.map(u => `${u.speaker}: ${u.text}`).join('\n'),
      medicines: this.patient.medicines.map(m => drugById.get(m.drug)?.label ?? m.drug),
      language: this.patient.language,
    }).then(rewritten => {
      if (run !== this.closeWriteRun || this.screen !== 'close' || this.outputs !== base || rewritten.detail !== 'claude') return
      this.outputs = { ...rewritten.outputs, preview: true }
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
      { id: 'note', label: 'Visit note', app: 'Notion + Gmail' },
      ...(this.followup ? [{ id: 'followup' as const, label: `Follow-up ${this.followup.replace(' morning', ' am').replace(' afternoon', ' pm')}`, app: 'Calendar' }] : []),
      { id: 'letter', label: `Letter in ${this.outputs?.letter?.language ?? letterLanguage()}`, app: 'Gmail' },
      ...(this.orders.length ? [{ id: 'orders' as const, label: `${this.orders.join(', ')} order`, app: 'Gmail · nurse' }] : []),
    ]
    return items.filter(item => this.closeWanted(item.id))
  }

  private send() {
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
    this.services.memory.addVisit(this.patient.id, {
      date: new Date().toISOString().slice(0, 10),
      reason: this.patient.reason,
      said: this.bullets.filter(b => !/ · was /.test(b.text)).map(b => b.text),
      obs: [...this.obs],
      plans: [...this.plans],
      orders: [...this.orders],
      followup: this.followup,
      ...(this.consentOk === true ? { notes: ['Consent given'] } : {}),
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
        s.status = available ? fit(`● ${available.text}`, 30) : '● Listening'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      }
      case 'paused':
        s.status = '○ Paused'
        break
      case 'basis':
        s.status = this.current?.verb === 'Note' ? 'Why this note' : this.current?.verb === 'Check' ? 'Why this check' : 'Why this question'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      case 'close': {
        s.status = 'Close visit?'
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
    if (r.insight) return [['Report', r.insight.headline, r.insight.by === 'deepseek' ? 'DeepSeek' : 'Report']]
    if (r.files.some(f => f.status === 'reading')) return [['Report', 'Reading…', 'Report']]
    return []
  }

  get replaying() {
    return this.replayName
  }
}
