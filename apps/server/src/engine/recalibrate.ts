// Recalibration: fix what speech-to-text mishears before anything reads it.
// Two layers, both instant and offline:
//   1. learned fixes: corrections the doctor made before ("war far in" → "warfarin"), applied first
//   2. sounds-like: words that sound like a medicine on the list ("ibu profane" → "ibuprofen"),
//      with the patient's own medicines favoured
// Every change is reported, so the transcript can show what was heard and what it became.
import { drugs } from './rules-data'

export interface Fix {
  from: string
  to: string
  why: 'learned' | 'sounds-like'
}

export interface Learned {
  heard: string
  correct: string
  count: number
}

// Everyday words that must never be "corrected" on their own, however close they sound.
const COMMON = new Set(
  `the a an and or but if so to of in on at for with from by about into over after before under again then once here there when where why how all any both each few more most other some such no nor not only own same than too very can will just don should now i me my we our you your he him his she her it its they them their what which who whom this that these those am is are was were be been being have has had having do does did doing would could ought im youre hes shes its were theyre ive youve weve theyve id youd hed shed wed theyd ill youll hell shell well theyll isnt arent wasnt werent hasnt havent hadnt doesnt dont didnt wont wouldnt shant shouldnt cant cannot couldnt mustnt lets thats whos whats heres theres whens wheres whys hows okay yes yeah doctor patient pain chest week weeks day days month months year years time times little bit lot morning night home work stairs rest better worse pressure blood heart head arm jaw breath breathing tablet tablets pill pills medicine take taking took taken stop stopped start started feel feeling felt sick tired fine good bad back come came today yesterday tomorrow tuesday monday wednesday thursday friday saturday sunday prefer profane warfare forming dipping formin cable parent`.split(
    /\s+/,
  ),
)

const MED_CONTEXT = /\b(take|takes|taking|took|taken|on|tablets?|pills?|mg|milligrams?|prescribed?|prescription|medicine|medication|meds|dose|started|stopped|using|used|course|spray|inhaler|injection|instead|gave|give|given|bottle|box|packet|strip|chemist|pharmacy|painkillers?|allergic|allergy|tried|try)\b/i

/** A rough sound key: spelling variants collapse, inner vowels drop. */
export function soundKey(s: string): string {
  let x = s.toLowerCase().replace(/[^a-z]/g, '')
  if (!x) return ''
  x = x
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/dg/g, 'j')
    .replace(/th/g, '0')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1')
  return x[0] + x.slice(1).replace(/[aeiouwh]/g, '')
}

function lev(a: string, b: string): number {
  if (a === b) return 0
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

const sim = (a: string, b: string) => (a.length || b.length ? 1 - lev(a, b) / Math.max(a.length, b.length) : 1)

interface Term {
  text: string // as it should be written
  flat: string // letters only, lower case
  key: string
}

function term(text: string): Term {
  const flat = text.toLowerCase().replace(/[^a-z]/g, '')
  return { text, flat, key: soundKey(flat) }
}

/** The words Consult listens for: every medicine name, plus the doctor's own words. */
export class Lexicon {
  private terms: Term[] = []
  private known = new Set<string>()
  constructor(extra: string[] = []) {
    for (const d of drugs) for (const n of d.names) this.add(n)
    for (const e of extra) this.add(e)
  }
  add(text: string) {
    const t = term(text)
    if (t.flat.length < 4 || this.known.has(t.flat)) return
    this.known.add(t.flat)
    this.terms.push(t)
  }
  has(word: string) {
    return this.known.has(word.toLowerCase().replace(/[^a-z]/g, ''))
  }
  best(flat: string): { term: Term; score: number } | undefined {
    const key = soundKey(flat)
    let top: { term: Term; score: number } | undefined
    for (const t of this.terms) {
      if (Math.abs(t.flat.length - flat.length) > Math.max(3, t.flat.length * 0.4)) continue
      const score = 0.6 * sim(key, t.key) + 0.4 * sim(flat, t.flat)
      if (!top || score > top.score) top = { term: t, score }
    }
    return top
  }
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export interface RecalibrateOpts {
  lexicon: Lexicon
  learned: Learned[]
  /** Medicine names on this patient's record: trusted a little more. */
  record: string[]
}

/** Correct one finished sentence. Returns the corrected text and every change made. */
export function recalibrate(text: string, o: RecalibrateOpts): { text: string; fixes: Fix[] } {
  const fixes: Fix[] = []
  let out = text

  // 1 · what the doctor taught us
  for (const l of [...o.learned].sort((a, b) => b.heard.length - a.heard.length)) {
    const re = new RegExp(`(?<![\\w'])${escapeRe(l.heard)}(?![\\w'])`, 'gi')
    out = out.replace(re, m => {
      fixes.push({ from: m, to: l.correct, why: 'learned' })
      return l.correct
    })
  }

  // 2 · words that sound like a medicine
  const record = new Set(o.record.map(r => r.toLowerCase().replace(/[^a-z]/g, '')))
  const words = [...out.matchAll(/[A-Za-z][A-Za-z'-]*/g)].map(m => ({ w: m[0], i: m.index!, end: m.index! + m[0].length }))
  type Hit = { a: number; b: number; to: string; score: number }
  const hits: Hit[] = []
  for (let n = 4; n >= 1; n--) {
    for (let a = 0; a + n <= words.length; a++) {
      const gram = words.slice(a, a + n)
      // never join across punctuation
      if (n > 1 && gram.some((g, k) => k > 0 && /[.,;:!?]/.test(out.slice(gram[k - 1].end, g.i)))) continue
      const flat = gram.map(g => g.w).join('').toLowerCase().replace(/[^a-z]/g, '')
      if (flat.length < 5) continue
      if (n === 1 && (o.lexicon.has(flat) || (COMMON.has(flat) && !MED_CONTEXT.test(out)))) continue
      if (n > 1 && gram.some(g => o.lexicon.has(g.w))) continue
      const best = o.lexicon.best(flat)
      if (!best || (n === 1 && best.term.flat === flat)) continue
      const onRecord = record.has(best.term.flat)
      const clause = out.slice(Math.max(0, gram[0].i - 60), gram[n - 1].end + 30)
      const context = MED_CONTEXT.test(clause)
      const need = n === 1 ? (onRecord ? 0.74 : COMMON.has(flat) ? 0.86 : 0.8) : onRecord ? 0.8 : 0.86
      if (best.score < need) continue
      if (n > 1 && !context && !onRecord) continue
      if (n === 1 && COMMON.has(flat) && !context) continue
      hits.push({ a, b: a + n, to: best.term.text, score: best.score + n * 0.01 })
    }
  }
  hits.sort((x, y) => y.score - x.score)
  const taken = new Set<number>()
  const chosen: Hit[] = []
  for (const h of hits) {
    let free = true
    for (let k = h.a; k < h.b; k++) if (taken.has(k)) free = false
    if (!free) continue
    for (let k = h.a; k < h.b; k++) taken.add(k)
    chosen.push(h)
  }
  chosen.sort((x, y) => y.a - x.a)
  for (const h of chosen) {
    const from = out.slice(words[h.a].i, words[h.b - 1].end)
    out = out.slice(0, words[h.a].i) + h.to + out.slice(words[h.b - 1].end)
    fixes.push({ from, to: h.to, why: 'sounds-like' })
  }
  return { text: out, fixes: fixes.reverse() }
}

function plausibleLearnedFix(heard: string, correct: string) {
  const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
  const a = flat(heard)
  const b = flat(correct)
  if (!a || !b) return false
  // A day, pronoun or ordinary phrase must never become a global future replacement.
  const ordinary = (x: string) => {
    const words = x.toLowerCase().match(/[a-z0-9]+/g) ?? []
    return words.length > 0 && words.every(w => COMMON.has(w))
  }
  if ((COMMON.has(a) || ordinary(heard)) && (COMMON.has(b) || ordinary(correct))) return false
  const ak = soundKey(a)
  const bk = soundKey(b)
  if (ak.length < 2 || bk.length < 2) return false
  const sound = sim(ak, bk)
  const spelling = sim(a, b)
  return ak === bk || sound >= 0.72 || spelling >= 0.72 || (a.includes(b) || b.includes(a)) && Math.abs(a.length - b.length) <= 4
}

/**
 * What changed between what was heard and what the doctor typed: short, speech-like spans become learned fixes.
 * `keep` decides which swaps count (by default only ones that sound alike, so a rewrite is not learned as a mishearing).
 */
export function learnFromEdit(before: string, after: string, keep: (heard: string, correct: string) => boolean = plausibleLearnedFix): { heard: string; correct: string }[] {
  const tok = (s: string) => s.match(/[A-Za-z0-9][A-Za-z0-9'-]*/g) ?? []
  const a = tok(before)
  const b = tok(after)
  const low = (x: string) => x.toLowerCase()
  // longest common subsequence over words
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = low(a[i]) === low(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: { heard: string; correct: string }[] = []
  let i = 0
  let j = 0
  let da: string[] = []
  let db: string[] = []
  const flush = () => {
    if (da.length && db.length && da.length <= 4 && db.length <= 3) {
      const heard = da.join(' ')
      const correct = db.join(' ')
      if (keep(heard, correct)) out.push({ heard, correct })
    }
    da = []
    db = []
  }
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && low(a[i]) === low(b[j])) {
      flush()
      i++
      j++
    } else if (j < b.length && (i === a.length || dp[i][j + 1] >= dp[i + 1][j])) db.push(b[j++])
    else da.push(a[i++])
  }
  flush()
  return out.filter(x => x.heard.toLowerCase() !== x.correct.toLowerCase())
}
