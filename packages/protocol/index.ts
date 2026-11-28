// Shared between the server, the glasses app and the web try-it page.
// The server owns the visit; the glasses only draw `LensState` and send gestures.

export type Screen = 'idle' | 'brief' | 'listen' | 'paused' | 'basis' | 'close' | 'sent'

export type Verb = 'Ask' | 'Check' | 'Note'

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
}

export interface MemoryView {
  patient: string
  visits: { date: string; line: string }[]
  learned: { heard: string; correct: string; count: number }[]
  terms?: string[]
  habits?: Record<string, { shown: number; dismissed: number; acted: number }>
}

export interface VisitOutputs {
  /** Which writer produced the previewed wording that the doctor approved. */
  writer?: 'deterministic' | 'claude'
  note: { title: string; soap: { s: string; o: string; a: string; p: string }; codes: string[] }
  followup?: { title: string; when: string }
  letter?: { language: string; to: string; subject: string; body: string }
  orders: string[]
  /** Present only while the doctor is reviewing the close screen; removed when outputs are final. */
  preview?: boolean
  /** Present only when consent was explicitly given during this visit: on the patient's phone or spoken and doctor-confirmed. */
  consent?: { method: 'phone' | 'verbal'; at: string }
}

export type ServerMsg =
  | { type: 'state'; state: LensState }
  | { type: 'live'; info: LiveInfo }
  | { type: 'hearing'; speaking: boolean; partial?: string }
  | { type: 'coded'; items: Coded[] }
  | { type: 'utterance'; utterance: Utterance }
  | { type: 'transcript'; utterances: Utterance[] }
  | { type: 'memory'; memory: MemoryView }
  | { type: 'outputs'; outputs: VisitOutputs }
  | { type: 'deliveries'; items: Delivery[] }
  | { type: 'error'; message: string }
