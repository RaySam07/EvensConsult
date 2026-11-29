// Who is in the room: the name or date of birth the patient says, checked against today's list.
// Speech-to-text spells names freely ("Okafo", "Menen"), so names are matched by sound as well as letters.
import { soundKey } from './recalibrate'
import type { Patient } from './rules-data'

export interface Heard {
  /** as said, cleaned up: "Joseph Okafor" */
  name?: string
  dob?: string // ISO yyyy-mm-dd
  age?: number
  quote: string
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NOT_NAMES = new Set(
  'Not Sure Fine Good Okay Doctor Here Just Really Very Well Feeling Having Going Getting Taking Trying Worried Sorry Afraid Still Also Always Never Yes No The This That Mr Mrs Ms Miss Dr Thank Thanks There Everyone Everybody Again Back Come Please Sir Madam Nurse Morning Afternoon Evening Hello Hi'.split(' '),
)

function lev(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}

function like(a: string, b: string): number {
  const x = a.toLowerCase().replace(/[^a-z]/g, '')
  const y = b.toLowerCase().replace(/[^a-z]/g, '')
  if (!x || !y) return 0
  const s1 = 1 - lev(x, y) / Math.max(x.length, y.length)
  const kx = soundKey(x)
  const ky = soundKey(y)
  const s2 = 1 - lev(kx, ky) / Math.max(kx.length, ky.length, 1)
  return 0.5 * s1 + 0.5 * s2
}

const NAME = String.raw`([A-Z][a-zA-Z'-]+)`

/** A name, date of birth or age in one line. `answering`: the doctor just asked for the name. */
export function hearIdentity(text: string, speaker: 'doctor' | 'patient', answering: boolean): Heard | undefined {
  const t = text.trim()
  const h: Heard = { quote: t }
  if (speaker === 'patient') {
    // A first name alone counts only where it can't be anything else: "my name is", "call me", a greeting
    // ("Hi, I'm Rayan"), or the answer to the doctor's name question. "I'm British" is not a name.
    const said =
      t.match(new RegExp(String.raw`\b[Mm]y name(?:'s| is)\s+${NAME}(?:\s+${NAME})?`)) ??
      t.match(new RegExp(String.raw`\b(?:[Cc]all me|[Pp]eople call me)\s+${NAME}(?:\s+${NAME})?`)) ??
      t.match(new RegExp(String.raw`^(?:Hi|Hello|Hey|Hiya|Morning|Good (?:morning|afternoon|evening))[,.!]?\s+(?:doctor[,.!]?\s+)?(?:I'm|I am|it's|It's|this is|This is)\s+${NAME}(?:\s+${NAME})?`)) ??
      t.match(new RegExp(String.raw`\b(?:I'm|I am|It's|it's|This is|this is)\s+${NAME}\s+${NAME}\b`)) ??
      (answering ? t.match(new RegExp(String.raw`^(?:(?:Yes|Yeah|Sure|Hi|Hello|Of course)[,.]?\s+)?(?:(?:it's|It's|I'm|I am)\s+)?${NAME}(?:\s+${NAME})?\b`)) : null)
    if (said) {
      const parts = [said[1], said[2]].filter(Boolean).filter(w => !NOT_NAMES.has(w))
      if (parts.length) h.name = parts.join(' ')
    }
    const lower = t.toLowerCase()
    const dob =
      lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+(january|february|march|april|may|june|july|august|september|october|november|december),?\s+((?:19|20)\d{2})\b/) ??
      lower.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+((?:19|20)\d{2})\b/)
    if (dob && /\b(born|birth|birthday|dob)\b|^\D{0,20}\d/.test(lower)) {
      const [day, month] = /^\d/.test(dob[1]) ? [dob[1], dob[2]] : [dob[2], dob[1]]
      h.dob = `${dob[3]}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`
    }
    // "I'm 41", "41 years old"; never "I'm 20 weeks pregnant" or "I'm 70 kilos"
    const age = lower.match(/\b(?:i'm|i am)\s+(\d{2})(?!\s*(?:weeks?|days?|months?|hours?|minutes?|kg|kilos?|stone|pounds|percent|%|mg|times))\b|\b(\d{2}) years? old\b/)
    if (age) h.age = Number(age[1] ?? age[2])
  } else {
    // the doctor greets the patient by name: "Good morning Mr Okafor", "Hi Rayan, come in"
    const m =
      t.match(new RegExp(String.raw`\b(?:Mr|Mrs|Ms|Miss|Mister|Missus|Mx)\.?\s+${NAME}`)) ??
      t.match(new RegExp(String.raw`^(?:Hi|Hello|Hey|Morning|Good (?:morning|afternoon|evening)|Welcome(?: back)?|Nice to meet you)[,!]?\s+${NAME}\b(?![-'])`))
    if (m && !NOT_NAMES.has(m[1])) h.name = m[1]
  }
  return h.name || h.dob || h.age ? h : undefined
}

export interface Match {
  patient: Patient
  score: number
}

/** The best patient on today's list for what was heard. Surname carries the match; a first name or birth date firms it up. */
export function matchPatient(h: Heard, list: Patient[]): Match | undefined {
  let best: Match | undefined
  for (const p of list) {
    let score = 0
    if (h.name) {
      const words = h.name.split(/\s+/)
      const [first, ...rest] = p.full.split(/\s+/)
      const last = rest.join(' ') || first
      const sLast = Math.max(...words.map(w => like(w, last)))
      const sFirst = words.length > 1 ? like(words[0], first) : 0
      score = words.length > 1 ? 0.65 * sLast + 0.35 * sFirst : sLast
    }
    if (h.dob) score = Math.max(score, h.dob === p.dob ? 1 : 0)
    if (!best || score > best.score) best = { patient: p, score }
  }
  return best && best.score >= 0.72 ? best : undefined
}
