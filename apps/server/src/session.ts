// One consultation, from brief to sent. The glasses only draw what this emits.
import type { Bullet, Coded, Gesture, LensState, MenuAction, Screen, ServerMsg, SpeakerMode, Utterance, VisitOutputs } from '../../../packages/protocol/index'
import { Extractor, SYMPTOM_TAGS, type Speaker } from './engine/extract'
import { candidates, choose, clock, isResolved, type Candidate, type VisitFacts } from './engine/safety'
import { drugById, loadVisit, patients, terminology, type Patient } from './engine/rules'

const DOCTOR_LINE =
  /\?\s*$|^(so|okay|ok|right|alright|good)\b[, ]|^(let's|let me|i'd like|i would like|i will|i'll|we'll|we will|you should|please|take|stop|come back|your (blood pressure|bp|pulse|heart rate)|have you|do you|does it|did you|are you|is it|any|how|when|where|what|which|can you)\b/i

/** Who said it, when one microphone hears both: questions and instructions are the doctor's. */
export function guessSpeaker(text: string): Speaker {
  return DOCTOR_LINE.test(text.trim()) ? 'doctor' : 'patient'
}
import { buildOutputs } from './outputs'

type Listener = (msg: ServerMsg) => void

export class Session {
  screen: Screen = 'brief'
  patient: Patient = patients[0]
  utterances: Utterance[] = []
  bullets: Bullet[] = []
  plans: string[] = []
  orders: string[] = []
  obs: string[] = []
  followup?: string
  outputs?: VisitOutputs
  private listeners = new Set<Listener>()
  private extractor = new Extractor()
  private facts!: VisitFacts
  private handled = new Set<string>()
  private current?: Candidate
  private startedAt = 0
  private speed = 1
  private pausedAt = 0
  private pausedTotal = 0
  private timers: NodeJS.Timeout[] = []
  private ticker?: NodeJS.Timeout
  private returnTo: Screen = 'listen'
  private replayName?: string
  speaker: SpeakerMode = (process.env.SPEAKER as SpeakerMode) || 'auto'
  coded: Coded[] = []
  private symptomText = new Map<string, string>()

  constructor(private opts: { replay?: string; speed?: number } = {}) {
    this.reset()
  }

  on(fn: Listener) {
    this.listeners.add(fn)
    fn({ type: 'state', state: this.state() })
    if (this.coded.length) fn({ type: 'coded', items: this.coded })
    for (const u of this.utterances.slice(-6)) fn({ type: 'utterance', utterance: u })
    if (this.outputs) fn({ type: 'outputs', outputs: this.outputs })
    return () => this.listeners.delete(fn)
  }

  private emit(msg: ServerMsg) {
    for (const fn of this.listeners) fn(msg)
  }

  private push() {
    this.emit({ type: 'state', state: this.state() })
  }

  reset(patientId?: string) {
    this.clearTimers()
    this.patient = patients.find(p => p.id === patientId) ?? this.patient ?? patients[0]
    this.screen = 'brief'
    this.utterances = []
    this.bullets = []
    this.plans = []
    this.orders = []
    this.obs = []
    this.followup = undefined
    this.outputs = undefined
    this.extractor = new Extractor()
    this.coded = []
    this.symptomText.clear()
    this.replayName = undefined
    this.handled.clear()
    this.current = undefined
    this.pausedTotal = 0
    const recDrugs = this.patient.medicines.map(m => drugById.get(m.drug)).filter(Boolean) as VisitFacts['record']['drugs']
    this.facts = {
      now: 0,
      record: {
        drugs: recDrugs,
        texts: new Map(this.patient.medicines.map(m => [m.drug, m.text])),
        allergies: this.patient.allergies,
      },
      spokenDrugs: new Map(),
      tags: new Map(),
      doctor: [],
    }
  }

  /** Seconds of visit time, scaled for replays so the clock matches the script. */
  elapsed() {
    if (!this.startedAt) return 0
    const end = this.screen === 'paused' ? this.pausedAt : Date.now()
    return ((end - this.startedAt - this.pausedTotal) / 1000) * this.speed
  }

  start() {
    if (this.screen !== 'brief') return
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

  /** Feed one finished sentence (from live speech-to-text or a replay). */
  hear(speaker: Speaker, text: string, at = this.elapsed()) {
    if (this.screen === 'paused' || this.screen === 'sent' || this.screen === 'brief') return
    const u: Utterance = { speaker, text, at }
    this.utterances.push(u)
    this.emit({ type: 'utterance', utterance: u })
    const x = this.extractor.run(text, speaker)
    for (const d of x.drugs) if (!this.facts.spokenDrugs.has(d.id)) this.facts.spokenDrugs.set(d.id, { drug: d, quote: text, at })
    if (speaker === 'doctor') {
      this.facts.doctor.push({ quote: text, at })
      this.plans.push(...x.plans.filter(p => !this.plans.includes(p)))
      this.orders.push(...x.orders.filter(o => !this.orders.includes(o)))
      this.obs.push(...x.obs.filter(o => !this.obs.includes(o)))
      if (x.followup) this.followup = x.followup
      if (x.prescribing && this.facts.prescribingAt === undefined) this.facts.prescribingAt = at
    } else {
      for (const t of x.tags) if (!this.facts.tags.has(t)) this.facts.tags.set(t, { quote: text, at })
      for (const b of x.bullets) {
        if (this.bullets.some(e => e.text === b)) continue
        this.bullets.push({ id: `b${this.bullets.length + 1}`, text: b })
        const tag = x.tags.find(t => SYMPTOM_TAGS.has(t) && !this.symptomText.has(t))
        if (tag) this.symptomText.set(tag, b)
      }
    }
    this.recode()
    this.evaluate()
    this.push()
  }

  /** A finished sentence from live speech: decide whose it is, then hear it. */
  heardLive(text: string) {
    const who: Speaker = this.speaker === 'auto' ? guessSpeaker(text) : this.speaker
    this.hear(who, text)
  }

  setSpeaker(mode: SpeakerMode) {
    this.speaker = mode
  }

  get listening() {
    return this.screen === 'listen' || this.screen === 'basis'
  }

  /** Symptoms to ICD-10-CM, medicines (on record and said aloud) to RxNorm. */
  private recode() {
    const items: Coded[] = []
    for (const [tag] of this.facts.tags) {
      const c = terminology.icd10cm[tag]
      if (c) items.push({ text: this.symptomText.get(tag) ?? c.name, system: 'ICD-10-CM', code: c.code, name: c.name })
    }
    const seen = new Set<string>()
    const meds = [...this.patient.medicines.map(m => ({ id: m.drug, text: `${m.text} (record)` })), ...[...this.facts.spokenDrugs.values()].map(m => ({ id: m.drug.id, text: `${m.drug.label} (said)` }))]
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
    const pending = candidates(this.facts).filter(c => !this.handled.has(c.id) && !isResolved(c, this.facts.doctor))
    const next = choose(pending, this.current)
    if (this.current && next?.id !== this.current.id && this.screen === 'basis') this.screen = 'listen'
    this.current = next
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
        if (g === 'tap') {
          this.reset()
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
    if (this.screen === 'paused') this.resume()
    this.returnTo = 'listen'
    this.screen = 'close'
    this.push()
  }

  private send() {
    this.outputs = buildOutputs(this)
    this.emit({ type: 'outputs', outputs: this.outputs })
    this.clearTimers()
    this.screen = 'sent'
    this.push()
  }

  private clearTimers() {
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = undefined
    this.startedAt = 0
  }

  state(): LensState {
    const s: LensState = { screen: this.screen, status: '', clock: clock(this.elapsed()), bullets: this.bullets.slice(-3) }
    switch (this.screen) {
      case 'brief':
        s.status = 'Next patient'
        s.clock = this.patient.slot
        s.brief = {
          name: `${this.patient.name}, ${this.patient.age}`,
          rows: [
            ['Reason', this.patient.reason],
            ['Medicines', this.patient.medicines.map(m => drugById.get(m.drug)?.label ?? m.drug).join(' · ')],
            ['Allergy', this.patient.allergies.length ? this.patient.allergies.map(a => a[0].toUpperCase() + a.slice(1)).join(', ') : 'None recorded'],
          ],
        }
        break
      case 'listen':
        s.status = '● Listening'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      case 'paused':
        s.status = '○ Paused'
        break
      case 'basis':
        s.status = this.current?.verb === 'Note' ? 'Why this note' : this.current?.verb === 'Check' ? 'Why this check' : 'Why this question'
        s.suggestion = this.current && { id: this.current.id, verb: this.current.verb, text: this.current.text, basis: this.current.basis }
        break
      case 'close': {
        s.status = 'Close visit?'
        const lang = this.patient.language
        s.close = [
          { id: 'note', label: 'Visit note', app: 'Docs' },
          ...(this.followup ? [{ id: 'followup' as const, label: `Follow-up ${this.followup.replace(' morning', ' am').replace(' afternoon', ' pm')}`, app: 'Calendar' }] : []),
          { id: 'letter', label: `Letter in ${lang}`, app: 'Gmail' },
          ...(this.orders.length ? [{ id: 'orders' as const, label: `${this.orders.join(', ')} order`, app: 'Nurse · Slack' }] : []),
        ]
        break
      }
      case 'sent':
        s.status = 'Visit closed'
        s.sent = [
          'Note saved to Docs',
          ...(this.followup ? ['Follow-up booked'] : []),
          `Letter sent in ${this.patient.language}`,
          ...(this.orders.length ? ['Nurse notified'] : []),
        ]
        break
    }
    return s
  }

  get replaying() {
    return this.replayName
  }
}
