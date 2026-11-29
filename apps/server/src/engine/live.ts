// Live: the partner beside the doctor while they talk, and, for testing, a voiced doctor to talk to.
// The partner does not give advice. It catches the one connection a talking doctor cannot hold in their head:
// what the patient just said, tied to a specific printed value, a medicine on the record, or something said earlier.
// Isomorphic: no fs, no network.
import type { LiveLink, ReportFile, ReportInsight, Utterance } from '../../../../packages/protocol/index'
import type { Patient } from './rules-data'
import { groundingSets, reportSummary, ungrounded, usable } from './reports'

export const LIVE_SYSTEM = `You sit beside a doctor during a live consultation, on their smart glasses. You see the record, the clinic's known results (known), the reports the patient sent, and the conversation so far. The doctor is talking and has not memorised any of it.
Two jobs, on the patient's latest sentence only (latest). Earlier sentences are context, never findings.
1. took: every clinical finding in latest, as a doctor would write it in the history: symptoms, their timing, severity and pattern, triggers, habits, worries, what they deny, and their own idea of the cause ("Thinks it is AGA"). Short clinical words (e.g. "Thirst · constant", "Nocturia", "Low back pain · worse at night", "Pain after dairy", "No fever"). Each one quotes the words of latest it comes from. Only what latest says; nothing from earlier sentences, nothing inferred, no diagnosis. Empty when latest holds none (a question, a greeting, a repeat).
2. link: when the patient's latest words connect to something specific that the doctor cannot hold in their head right now (a printed value or finding in the reports, a known result, a medicine or allergy on the record, or something the patient said earlier in this visit), show that connection.
The connection must be clinically real: the symptom is a recognised effect or sign of that value, finding or medicine (thirst and passing urine at night with a high calcium; confusion with a low sodium; bone or back pain with a high ALP and calcium; a dry cough with an ACE inhibitor; new or frequent headaches, or any bleeding, on warfarin, more so with a raised INR). A loose association is not a connection.
link is null unless there is such a connection. Most sentences need none; but when latest names a symptom that a printed out-of-range value can cause or worsen, that is the link to show (hair thinning with a low vitamin D or ferritin; tiredness with a low haemoglobin), and expected lists the connections the reports were already read for.
Never state the obvious. Never generic advice or textbook questions (ask about smoking, consider a CT, check for anaemia, take a history). Never the reason for the visit itself. Never what the report already recommends. Never repeat lens_now or anything in already_shown. Never what the doctor has just asked about.
Return:
{"took":[{"finding":"1 to 4 words","detail":"timing, severity or pattern as said, or null","words":"the patient's exact words in latest"}],
"link":null or {"verb":"Ask|Check","text":"2 to 6 words for the lens: their symptom · the value or fact it ties to, e.g. Thirst · Ca 2.71 high","why":"one plain sentence for the doctor","quote":"the patient's exact words you are reacting to","evidence":["each value, medicine or earlier statement it rests on, as printed"],"resolve":["single keywords the doctor would say when acting on it"]}}
Use only numbers printed in the reports, the known results, the record or the conversation.
JSON only.`

export const DOCTOR_SYSTEM = `You are the doctor in a live consultation at a family practice, speaking out loud to the patient. Talk like an experienced, warm GP: short turns of one or two sentences and under 30 words, exactly one question at a time, plain words, no lists, no markdown.
Listen first: follow the patient's story, and acknowledge what they said in a few natural words, varied; do not thank them every turn.
You read the brief before they came in (brief). You wear smart glasses whose lens shows one quiet line (lens_now). When it helps, act on it in your own words; never read it aloud and never mention the glasses.
Work like a real consultation: understand the problem, ask what matters, say what you are doing when you examine, then explain what you think and agree a plan, honestly and kindly. Never invent results or doses.
Return JSON {"say":"what you say next"}.`

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9.' ]+/g, ' ').replace(/\s+/g, ' ').trim()
const text = (s: unknown, max: number) => {
  if (typeof s !== 'string') return ''
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:(–-]+$/, '')}…`
}
const numbersIn = (s: string): string[] => s.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []

function record(patient: Patient) {
  return { age: patient.age, reason: patient.reason, medicines: patient.medicines.map(m => m.text), allergies: patient.allergies }
}

/** What the partner sees. No name, no email: the record, the reports, the last minutes of conversation. */
export function liveInput(patient: Patient, files: ReportFile[], insight: ReportInsight | undefined, said: Utterance[], lensNow: string | undefined, shown: string[], known: string[] = []) {
  const last = [...said].reverse().find(u => u.speaker === 'patient')
  return {
    record: record(patient),
    known,
    reports: usable(files).map(f => ({
      summary: reportSummary(f),
      values: f.values.map(v => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ''}${v.flag && v.flag !== 'normal' ? ` (${v.flag})` : ''}`),
    })),
    reading: insight?.possibilities.map(p => `${p.condition} (${p.likelihood})`) ?? [],
    expected: insight?.cues.map(c => `${c.text}: if they mention ${c.words.slice(0, 4).join(', ')}`) ?? [],
    conversation: said.slice(-16).map(u => `${clock(u.at)} ${u.speaker}: ${u.text}`),
    latest: last?.text ?? null,
    lens_now: lensNow ?? null,
    already_shown: shown,
  }
}

/** What the test doctor sees: the record, the brief line, the lens line now, and the conversation. */
export function doctorInput(patient: Patient, insight: ReportInsight | undefined, said: Utterance[], lensNow: string | undefined, known: string[] = []) {
  return {
    record: record(patient),
    known,
    brief: insight?.headline ?? null,
    lens_now: lensNow ?? null,
    conversation: said.slice(-20).map(u => `${u.speaker}: ${u.text}`),
  }
}

const wordsOf = (s: string) => new Set(norm(s).split(' ').filter(w => w.length > 2 && !/^\d/.test(w)))
function overlaps(a: string, b: string) {
  const x = wordsOf(a)
  const y = wordsOf(b)
  if (!x.size || !y.size) return false
  let same = 0
  for (const w of x) if (y.has(w)) same++
  return same / Math.min(x.size, y.size) >= 0.6
}

export type LiveDraft = Omit<LiveLink, 'id' | 'ms' | 'state'>

/**
 * Keeps a live link only when it is anchored and new: the quote is the patient's own words, every number is in the
 * reports, record or conversation, it names no medicine off the record, it rests on at least one specific piece of
 * evidence, its lens line carries that anchor, and it repeats nothing already shown. Returns why it was refused.
 */
export function groundLiveLink(raw: Record<string, unknown>, patient: Patient, files: ReportFile[], said: Utterance[], shown: string[], known: string[] = []): { link?: LiveDraft; refused?: string } {
  const l = raw.link as Record<string, unknown> | null | undefined
  if (!l || typeof l !== 'object') return {}
  const quote = text(l.quote, 200)
  const lens = text(l.text, 40)
  const why = text(l.why, 220)
  if (!quote || !lens || !why) return { refused: 'incomplete' }
  const from = said.filter(u => u.speaker === 'patient').reverse().find(u => norm(u.text).includes(norm(quote).replace(/\.+$/, '')) || norm(quote).includes(norm(u.text).replace(/\.+$/, '')))
  if (!from) return { refused: 'the quote is not something the patient said' }
  const talk = said.map(u => u.text).join(' ')
  const sets = groundingSets(patient, files)
  for (const n of numbersIn(`${talk} ${known.join(' ')}`)) sets.numbers.add(n)
  for (const s of [lens, why]) {
    const bad = ungrounded(s, sets)
    if (bad) return { refused: bad }
  }
  const meds = patient.medicines.map(m => m.text.split(/\s+/)[0].toLowerCase())
  const talkNorm = norm(talk)
  const evidence = (Array.isArray(l.evidence) ? l.evidence : [])
    .map(e => text(e, 80))
    .filter(e => e && (numbersIn(e).some(n => sets.numbers.has(n)) || meds.some(m => e.toLowerCase().includes(m)) || (norm(e).length > 6 && talkNorm.includes(norm(e)))))
    .slice(0, 4)
  if (!evidence.length) return { refused: 'nothing specific to tie it to' }
  const anchored = numbersIn(lens).some(n => sets.numbers.has(n)) || meds.some(m => lens.toLowerCase().includes(m)) || evidence.some(e => overlaps(lens, e))
  if (!anchored) return { refused: 'the lens line names no value, medicine or earlier words' }
  // what they booked for is the one thing the doctor is already thinking about: never lead with it
  const booked = patient.reason.split(/[\s,]+/)[0].toLowerCase()
  if (booked.length > 3 && lens.toLowerCase().startsWith(booked)) return { refused: 'the reason for the visit' }
  if (shown.some(s => overlaps(lens, s))) return { refused: 'already shown' }
  const resolve = (Array.isArray(l.resolve) ? l.resolve : []).map(r => norm(String(r))).filter(r => r.length > 2 && r.split(' ').length <= 2).slice(0, 6)
  return {
    link: {
      verb: l.verb === 'Check' ? 'Check' : 'Ask',
      text: lens,
      why,
      quote: from.text,
      at: from.at,
      evidence,
      resolve: resolve.length ? resolve : [...wordsOf(lens)].filter(w => w.length > 3).slice(0, 4),
    },
  }
}

const GENERIC = new Set(['very', 'mild', 'severe', 'some', 'really', 'constant', 'pain', 'ache', 'aches', 'feeling', 'worse', 'better'])
/** Two short symptom lines about the same thing: "Thirst" and "Very thirsty" share the stem "thirs". */
const SAME: Record<string, string> = { tired: 'fatig', tiredn: 'fatig', exhau: 'fatig', energ: 'fatig', letha: 'fatig', breat: 'breat', short: 'breat', winde: 'breat', stoma: 'abdom', tummy: 'abdom', belly: 'abdom', heada: 'heada', migra: 'heada', nause: 'nause', queas: 'nause' }
/** Two short symptom lines about the same thing: "Thirst" and "Very thirsty" share the stem "thirs"; "Tired" is "Fatigue". */
export function sameSymptom(a: string, b: string) {
  const stems = (s: string) =>
    (s.toLowerCase().split(/\s*[·(]\s*/)[0].match(/[a-z]+/g) ?? [])
      .filter(w => w.length > 3 && !GENERIC.has(w))
      .map(w => SAME[w.slice(0, 6)] ?? SAME[w.slice(0, 5)] ?? w.slice(0, 5))
  const y = new Set(stems(b))
  return stems(a).some(w => y.has(w))
}

export interface Finding {
  finding: string
  detail?: string
}

/** Words the model says it took from the sentence: there word for word, or most of their words are. */
function quotes(words: string, sentence: string) {
  const w = norm(words).replace(/\.+$/, '')
  const s = norm(sentence)
  if (!w) return false
  if (s.includes(w)) return true
  const toks = w.split(' ').filter(t => t.length > 2)
  return toks.length > 0 && toks.filter(t => s.includes(t)).length / toks.length >= 0.6
}

/**
 * The findings in the patient's latest sentence, kept short; a number counts only if the patient said it.
 * A finding that quotes words not in this sentence is an earlier sentence listed again, and is dropped.
 */
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100 }
/** Numbers the patient said, as digits or words: "four or five cans" said 4 and 5. */
const spokenNumbers = (s: string) => [...numbersIn(s), ...(s.toLowerCase().match(/[a-z]+/g) ?? []).filter(w => w in NUMBER_WORDS).map(w => String(NUMBER_WORDS[w]))]

export function groundTook(raw: Record<string, unknown>, sentence: string): Finding[] {
  const said = new Set(spokenNumbers(sentence))
  const out: Finding[] = []
  for (const t of Array.isArray(raw.took) ? raw.took : []) {
    const words = (t as Record<string, unknown>)?.words
    if (typeof words === 'string' && words.trim() && !quotes(words, sentence)) continue
    const finding = text((t as Record<string, unknown>)?.finding, 40).replace(/[.;:]+$/, '')
    const detailRaw = (t as Record<string, unknown>)?.detail
    const detail = detailRaw === null || detailRaw === 'null' ? '' : text(detailRaw, 60).replace(/[.;:]+$/, '')
    if (!finding) continue
    if ([finding, detail].some(x => numbersIn(x).some(n => !said.has(n)))) continue
    if (out.some(o => o.finding.toLowerCase() === finding.toLowerCase())) continue
    out.push(detail && detail.toLowerCase() !== finding.toLowerCase() ? { finding, detail } : { finding })
  }
  return out.slice(0, 5)
}

/** The doctor's next line, tidied for speech: one or two sentences, no markup. */
export function doctorLine(raw: Record<string, unknown>) {
  const t = text(raw.say, 260).replace(/[*_#>`]/g, '').replace(/\s*\n+\s*/g, ' ')
  return t.replace(/…$/, '.')
}
