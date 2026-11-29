// Shared between the server, the glasses app and the web try-it page.
// The server owns the visit; the glasses only draw `LensState` and send gestures.

export type Screen = 'idle' | 'brief' | 'listen' | 'paused' | 'basis' | 'close' | 'sent'

/** Note: a safety problem. Check: an exam or test. Consider: a possible cause to rule out (the doctor decides). Ask: a missing question. */
export type Verb = 'Ask' | 'Consider' | 'Check' | 'Note'

export interface Bullet {
  id: string
  text: string
}

export interface Basis {
  heard?: string // quote from the conversation
  at?: string // visit clock when it was heard, e.g. "04:09"
  record?: string // what the patient record says
  risk?: string // plain-language reason
  source?: string // where the rule comes from
}

export interface Suggestion {
  id: string
  verb: Verb
  text: string
  basis: Basis
}

/** Every lead the investigator has raised this visit, for the studio's panel. */
export interface Insight extends Suggestion {
  state: 'showing' | 'waiting' | 'handled' | 'resolved'
  at: string
  /** next steps for the plan of action, from the rule's source */
  plan?: string
  /** what to tell the patient to watch for */
  safetynet?: string
}

export interface BriefView {
  name: string
  rows: [label: string, value: string, source?: string][]
}

export interface CloseItem {
  id: 'note' | 'followup' | 'letter' | 'orders'
  label: string
  app: string
}

export type DeliveryStatus = 'pending' | 'sent' | 'drafted' | 'demo' | 'failed'

export interface Delivery {
  id: CloseItem['id']
  label: string
  apps: string
  status: DeliveryStatus
  detail?: string
  url?: string
}

export interface LensState {
  screen: Screen
  status: string
  clock: string
  brief?: BriefView
  /** Present on the brief screen when live mode requires a decision before listening. */
  consent?: 'needed' | 'given' | 'declined'
  bullets: Bullet[] // oldest first; the lens shows the last three
  suggestion?: Suggestion
  close?: CloseItem[]
  sent?: string[]
  sentTitle?: string
  /** Close screen only: the doctor dictated an assessment, so the note row reads "Visit note + assessment". */
  assessment?: boolean
  /** Opt-in follow-up slot check ("Tue 09:00 busy · 09:30 free") and where it came from. Never a bullet. */
  availability?: { text: string; source: 'Calendar' | 'Demo' }
}

export type Gesture = 'tap' | 'double' | 'up' | 'down' | 'long' | 'long_release'

export type MenuAction = 'why' | 'pause' | 'end' | 'start' | 'strike' | 'verbal-consent'

export type SpeakerMode = 'patient' | 'doctor' | 'auto'

export interface Coded {
  text: string // what the lens shows
  system: 'ICD-10-CM' | 'RxNorm'
  code: string
  name: string // official name in that system
}

export interface LiveInfo {
  stt: 'off' | 'loading' | 'ready'
  device?: string
  speaker: SpeakerMode
  replay: boolean
  /** Test mode: a voiced doctor answers the person speaking as the patient. */
  doctorBot?: boolean
  /** The test doctor's voice: Kokoro on this machine, or the browser's own when Kokoro is not installed. */
  voice?: 'elevenlabs' | 'kokoro' | 'browser'
  /** today's clinic list, for the studio's patient picker */
  patients?: { id: string; name: string; reason: string }[]
}

export type ClientMsg =
  | { type: 'hello'; role: 'glasses' | 'viewer' | 'studio' }
  | { type: 'speaker'; mode: SpeakerMode }
  | { type: 'mic'; on: boolean }
  | { type: 'gesture'; gesture: Gesture }
  | { type: 'menu'; action: MenuAction }
  | { type: 'consent'; ok: boolean; language?: string }
  | { type: 'replay'; visit: string; speed?: number }
  | { type: 'hear'; text: string; speaker?: 'doctor' | 'patient' }
  | { type: 'reset'; patient?: string }
  | { type: 'correct'; index: number; text?: string; speaker?: 'doctor' | 'patient' }
  | { type: 'strike' }
  | { type: 'doctorbot'; on: boolean }
  | { type: 'patient'; id: string }

export interface TranscriptFix {
  from: string
  to: string
  why: 'learned' | 'sounds-like' | 'doctor'
}

export interface Utterance {
  id?: number
  speaker: 'doctor' | 'patient'
  text: string // after recalibration
  at: number // seconds since the visit started
  heard?: string // what speech-to-text produced, when it was corrected
  fixes?: TranscriptFix[]
  /** What Consult took from this sentence: lens lines, coded findings, medicines, allergies. */
  took?: string[]
}

export interface MemoryView {
  patient: string
  visits: { date: string; line: string }[]
  learned: { heard: string; correct: string; count: number }[]
  terms?: string[]
  habits?: Record<string, { shown: number; dismissed: number; acted: number }>
}

export interface NotePoints {
  patient: string
  detail?: string
  reports: string[]
  heard: string[]
  results: { name: string; value: string; range?: string; flag: string }[]
  assessment: { condition: string; likelihood?: string; rests?: string }[]
  plan: string[]
  open: string[]
}

export interface VisitOutputs {
  /** Which writer produced the previewed wording that the doctor approved. */
  writer?: 'deterministic' | 'claude'
  note: {
    title: string
    soap: { s: string; o: string; a: string; p: string }
    codes: string[]
    /** How Consult reached the assessment: each possibility with the report values, record and words it rests on. */
    trail?: string[]
    /** The note as short points (PDF and Notion): reported, results out of range, assessment, plan, still to cover. */
    points?: NotePoints
  }
  followup?: { title: string; when: string; label?: string; calendarUrl?: string }
  letter?: { language: string; to: string; subject: string; body: string }
  orders: string[]
  /** Present only while the doctor is reviewing the close screen; removed when outputs are final. */
  preview?: boolean
  /** Present only when consent was explicitly given during this visit: on the patient's phone or spoken and doctor-confirmed. */
  consent?: { method: 'phone' | 'verbal'; at: string }
}


// ---------- Reports: blood tests and scan reports the patient (or the clinic) sends before the visit ----------

export type ReportKind = 'blood' | 'imaging' | 'scan' | 'other'

export interface ReportValue {
  name: string // as printed, e.g. "Sodium"
  value: string // as printed, e.g. "129"
  unit?: string
  range?: string // reference range as printed, e.g. "135-145"
  flag?: 'high' | 'low' | 'critical' | 'normal'
  /** The section heading the row sits under, as printed, e.g. "Lipid profile". */
  panel?: string
}

export interface ReportFile {
  id: string
  patient: string
  title: string // e.g. "Chest X-ray report"
  kind: ReportKind
  date?: string // ISO day printed on the report
  from: 'telegram' | 'studio' | 'demo'
  mime: string
  status: 'reading' | 'read' | 'scan-only' | 'failed'
  readBy?: 'deepseek' | 'text' | 'fixture'
  values: ReportValue[]
  /** Imaging: the radiologist's findings and impression, copied as written. */
  impression?: string
  nameOnReport?: string
  /** Age and sex as printed on the report: a walk-in has no record, so the report says who they are. */
  ageOnReport?: number
  sexOnReport?: 'M' | 'F'
  /** False when the name printed on the report is not the booked patient. */
  nameMatches?: boolean
  error?: string
}

/** A question or check that waits for the patient to mention something the reports make important. */
export interface ReportCue {
  id: string
  words: string[] // what the patient might say, lower case
  verb: 'Ask' | 'Check'
  text: string // lens text, short
  why: string // one plain sentence that cites the report
  source: string // e.g. "X-ray 20 Nov"
  resolve: string[] // doctor words that close it
  /** The possibility the patient's answer bears on, named as in the insight. */
  tests?: string
}

export interface Possibility {
  condition: string
  likelihood: 'likely' | 'possible' | 'rule out'
  why: string // cites the report values it rests on
  ask?: string
  check?: string
}

export interface ReportInsight {
  by: 'deepseek' | 'rules'
  model?: string
  /** One lens line for the brief, e.g. "RUL nodule · Na 129 · Ca 2.71". */
  headline: string
  findings: string[]
  possibilities: Possibility[]
  /** Links to the record: medicines, allergies, the reason for the visit. */
  links: string[]
  /** Likely course, in words a doctor could say to a worried patient. */
  outlook?: string
  cues: ReportCue[]
  /** Model sentences the grounding checks refused (numbers or medicines that are not in the reports or record). */
  rejected: string[]
  at: string
}

export interface ReportsView {
  patient: string
  files: ReportFile[]
  insight?: ReportInsight
  ai: 'deepseek' | 'off'
  thinking?: boolean
  error?: string
  /** The reasoning tied to its evidence, updated live as the patient speaks. */
  case?: CaseView
}

// ---------- The case: every possibility tied to what it rests on ----------

/** One piece of evidence: a report value, a line of the record, or something the patient said in this visit. */
export interface CaseLink {
  kind: 'report' | 'record' | 'said'
  text: string // "Ca 2.71 high", "Ramipril 5 mg daily", "I've lost some weight"
  source: string // "Bloods 21 Nov", "Record", "Patient 00:11"
}

export interface CaseLine extends Possibility {
  links: CaseLink[]
  /** How many of its cues the patient has spoken to in this visit. */
  heard: number
}

/** Where each report cue stands in the visit. */
export interface CueState {
  id: string
  verb: 'Ask' | 'Check'
  text: string
  words: string[]
  tests?: string
  state: 'waiting' | 'heard' | 'asked'
  quote?: string
  at?: number
}

export interface CaseView {
  lines: CaseLine[]
  cues: CueState[]
  /** Connections DeepSeek made live, from what the patient just said to a value, medicine or earlier words. */
  live?: LiveLink[]
}

export interface LiveLink {
  id: string
  verb: 'Ask' | 'Check'
  text: string // lens line: what they said · what it ties to, e.g. "Thirst · Ca 2.71 high"
  why: string
  quote: string // the patient's words it reacts to
  at: number // seconds into the visit
  evidence: string[]
  resolve: string[]
  /** From the patient's sentence to the link on the lens, milliseconds. */
  ms: number
  state: 'heard' | 'asked'
}

/** What the doctor can add besides speech: a lab report, a letter, medicine packaging or list, or a clinical photo. */
export type DocKind = 'lab_report' | 'letter' | 'medicine_box' | 'medicine_list' | 'clinical_photo' | 'other'

/** A document or photo added to the visit, and what was read from it. */
export interface DocView {
  id: string
  name: string
  kind: DocKind
  /** "Lab report 27 Nov", "Medicine box", "Photo" */
  label: string
  /** reading: with Claude now · read: facts applied · photo: attached, not interpreted · other-patient: names someone else, not used · off: reading is switched off · failed */
  status: 'reading' | 'read' | 'photo' | 'other-patient' | 'off' | 'failed'
  /** what was taken from it, as the note will say it */
  lines: string[]
  error?: string
  /** US dollars: what the read cost (live), or what it would cost (estimate) */
  cost?: { usd: number; estimate: boolean }
  /** live: read by a model · mock: a recorded reading for the demo */
  by?: 'live' | 'mock'
  /** the model that read it, e.g. "deepseek/deepseek-v4.1-flash" */
  model?: string
}

export type ServerMsg =
  | { type: 'state'; state: LensState }
  | { type: 'live'; info: LiveInfo }
  | { type: 'hearing'; speaking: boolean; partial?: string }
  | { type: 'coded'; items: Coded[] }
  /** What DeepSeek heard in the patient's words, sentence by sentence: symptoms, timing, triggers, what they deny. */
  | { type: 'findings'; items: { text: string; at: number }[] }
  | { type: 'utterance'; utterance: Utterance }
  | { type: 'transcript'; utterances: Utterance[] }
  | { type: 'memory'; memory: MemoryView }
  | { type: 'outputs'; outputs: VisitOutputs }
  | { type: 'deliveries'; items: Delivery[] }
  | { type: 'reports'; reports: ReportsView }
  | { type: 'say'; text: string; ms: number; audio?: string; audioMime?: string; voiceMs?: number }
  | { type: 'insights'; items: Insight[] }
  | { type: 'documents'; items: DocView[] }
  | { type: 'error'; message: string }
