// Decides which suggestion may appear. Fixed, reviewable rules only:
// the model never decides safety. Priority: identity > Note > Check > Consider > Ask.
import type { Basis, Verb } from '../../../../packages/protocol/index'
import { allergyClasses, allergyRules, askRules, drugById, labRules, pairs, redflags, type Drug } from './rules-data'
import type { LabResult } from './labs'
import { SYMPTOM_TAGS, allergenKey, short, type Allergy, type Speaker } from './extract'
import { investigate, isTeratogen, stopRisk, type Investigation } from './investigate'

export interface Mention {
  quote: string
  at: number
}

export interface VisitLab extends LabResult {
  /** Visit time when this lab became known; 0 when it was already known at the brief. */
  knownAt: number
}

export interface VisitFacts {
  now: number
  record: { drugs: Drug[]; texts: Map<string, string>; allergies: string[]; conditions: string[]; age: number; sex?: 'F' | 'M'; labs: VisitLab[] }
  /** medicines in play from speech: what the patient takes or asks about, and what the doctor starts */
  spokenDrugs: Map<string, Mention & { drug: Drug; speaker?: Speaker }>
  /** record medicines the patient says they are not on (never started, took in the past) */
  noncurrentDrugs: Map<string, Mention & { drug: Drug }>
  /** record allergies the patient denies */
  deniedAllergies: Map<string, Mention & Allergy>
  /** "No known allergies" */
  noKnownAllergies?: Mention
  tags: Map<string, Mention>
  /** how long each symptom has lasted, in days, as the patient said it */
  durations: Map<string, number>
  /** documents that name someone else: nothing from them was used */
  docAlerts: { id: string; label: string; named: string; at: number }[]
  prescribingAt?: number
  doctor: Mention[]
  /** Learned per doctor: checklist questions they keep dismissing come later (safety notes never do). */
  askDelay?: Record<string, number>
  inv: Investigation
}

export interface Candidate {
  id: string
  verb: Verb
  text: string
  basis: Basis
  priority: number
  createdAt: number
  resolve: string[]
  /** phrases that settle it because they carry a negation: "not allergic", "no longer" */
  resolveNegative?: string[]
  /** next steps for the plan of action, and what to tell the patient to watch for */
  plan?: string
  safetynet?: string
}

export const PRIORITY: Record<Verb, number> = { Note: 3, Check: 2, Consider: 1.5, Ask: 1 }
/** An allergy to what is being given outranks an interaction note: it harms on the first dose. */
const ALLERGY_FIRST = 0.05

export function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function quote(q: string) {
  return `“${short(q.trim().replace(/[.?!]+$/, ''), 30)}”`
}

function source(f: VisitFacts, cls: string): { drug: Drug; fromRecord: boolean; mention?: Mention } | undefined {
  const rec = f.record.drugs.find(d => d.classes.includes(cls))
  if (rec) return { drug: rec, fromRecord: true }
  for (const m of f.spokenDrugs.values()) if (m.drug.classes.includes(cls)) return { drug: m.drug, fromRecord: false, mention: m }
}

function spoken(f: VisitFacts, cls: string, requireId?: string) {
  for (const m of f.spokenDrugs.values()) {
    if (m.drug.classes.includes(cls) && (!requireId || m.drug.id === requireId)) return m
  }
}

function shortIsoDate(iso: string) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [, m, d] = iso.split('-')
  return `${Number(d)} ${months[Number(m) - 1] ?? ''}`.trim()
}

function latestLab(f: VisitFacts, name: VisitLab['name']): VisitLab | undefined {
  return [...f.record.labs]
    .filter(l => l.name === name)
    .sort((a, b) => (a.date === b.date ? a.knownAt - b.knownAt : a.date < b.date ? -1 : 1))
    .at(-1)
}

export function candidates(f: VisitFacts): Candidate[] {
  const out: Candidate[] = []

  for (const p of pairs) {
    for (const [x, y] of [[p.a, p.b], [p.b, p.a]] as const) {
      const said = spoken(f, y, y === p.b ? p.requireB : undefined)
      if (!said) continue
      const other = source(f, x)
      if (!other || other.drug.id === said.drug.id) continue
      // "On sertraline · bleeding risk" reads wrong when the record medicine is the pair's second half
      const reversedPair = x === p.b
      const lead = other.fromRecord
        ? reversedPair
          ? `${other.drug.label} + ${said.drug.label.toLowerCase()}`
          : `On ${other.drug.label.toLowerCase()}`
        : `${other.drug.label} + ${said.drug.label.toLowerCase()}`
      // a lab known before or during the visit makes the interaction concrete ("INR 3.8 · on warfarin")
      const labRule = other.fromRecord
        ? labRules.find(r => other.drug.classes.includes(r.recordClass) && said.drug.classes.includes(r.spokenClass))
        : undefined
      const lab = labRule ? latestLab(f, labRule.lab) : undefined
      if (labRule && lab && lab.value > labRule.above) {
        out.push({
          id: `${labRule.id}:${other.drug.id}:${said.drug.id}`,
          verb: 'Note',
          text: `${lab.name} ${lab.value} · on ${other.drug.label.toLowerCase()} · ${labRule.say}`,
          basis: {
            heard: quote(said.quote),
            at: clock(said.at),
            record: `${other.drug.label} · ${lab.name} ${lab.value} · ${shortIsoDate(lab.date)}`,
            risk: labRule.risk,
            source: `${labRule.source.split(',')[0]} · Gmail ${lab.name}`,
          },
          priority: PRIORITY.Note + 0.1,
          createdAt: Math.max(said.at, other.mention?.at ?? 0, lab.knownAt),
          resolve: p.resolve,
        })
      } else {
        out.push({
          id: `${p.id}:${other.drug.id}:${said.drug.id}`,
          verb: 'Note',
          text: `${lead} · ${p.say}`,
          basis: {
            heard: quote(said.quote),
            at: clock(said.at),
            record: other.fromRecord ? f.record.texts.get(other.drug.id) ?? other.drug.label : `Also said: ${other.drug.label.toLowerCase()}`,
            risk: p.risk,
            source: p.source,
          },
          priority: PRIORITY.Note,
          createdAt: Math.max(said.at, other.mention?.at ?? 0),
          resolve: p.resolve,
        })
      }
      break
    }
  }

  // allergies: the record's, plus any said aloud this visit, by the class they cover
  const allergens = new Map<string, { shown: string; said?: Mention }>()
  for (const a of f.record.allergies) for (const c of allergyClasses(a)) allergens.set(c, { shown: a })
  for (const [a, m] of f.inv.saidAllergies) for (const c of allergyClasses(a)) if (!allergens.has(c)) allergens.set(c, { shown: m.shown, said: m })
  // the sentence that declared the allergy is not a prescription
  const declared = (q: string) => [...f.inv.saidAllergies.values()].some(m => m.quote === q)
  // the very medicine they are allergic to ("allergic to doxycycline" … "I'll prescribe Vibramycin")
  const exact = new Set<string>()
  const exactKeys = new Map<string, { shown: string; said?: Mention }>()
  for (const a of f.record.allergies) exactKeys.set(allergenKey(a) ?? a, { shown: a })
  for (const [a, m] of f.inv.saidAllergies) if (!exactKeys.has(a)) exactKeys.set(a, { shown: m.shown, said: m })
  for (const [key, al] of exactKeys) {
    const d = key === 'penicillin' ? undefined : drugById.get(key)
    const said = d && f.spokenDrugs.get(d.id)
    if (!d || !said || declared(said.quote)) continue
    exact.add(d.id)
    out.push({
      id: `exact-allergy:${d.id}`,
      verb: 'Note',
      text: `${d.label} allergy · same medicine`,
      basis: { heard: quote(said.quote), at: clock(said.at), record: al.said ? `Said: allergic to ${al.shown}` : `Allergy: ${al.shown}`, risk: al.said ? 'Allergy said this visit' : `Recorded ${d.label.toLowerCase()} allergy`, source: al.said ? 'Patient statement this visit' : 'Patient record, allergies' },
      priority: PRIORITY.Note + ALLERGY_FIRST,
      createdAt: Math.max(said.at, al.said?.at ?? 0),
      resolve: ['instead', 'different', 'allergy', 'stop', 'avoid'],
    })
  }
  for (const r of allergyRules) {
    const al = allergens.get(r.allergen)
    if (!al) continue
    const said = [...f.spokenDrugs.values()].find(m => m.drug.classes.includes(r.class) && !exact.has(m.drug.id) && !declared(m.quote))
    if (!said) continue
    out.push({
      id: `${r.id}:${said.drug.id}`,
      verb: r.verb,
      text: `${said.drug.label} · ${r.say}`,
      basis: { heard: quote(said.quote), at: clock(said.at), record: al.said ? `Said: allergic to ${al.shown}` : `Allergy: ${al.shown}`, risk: al.said ? 'Allergy said this visit' : r.risk, source: al.said ? 'Patient statement this visit' : r.source },
      priority: PRIORITY[r.verb] + (r.verb === 'Note' ? ALLERGY_FIRST : 0),
      createdAt: Math.max(said.at, al.said?.at ?? 0),
      resolve: r.resolve,
    })
  }

  // a document for someone else: as serious as the wrong record, and nothing from it was used
  for (const d of f.docAlerts) {
    out.push({
      id: `doc-other:${d.id}`,
      verb: 'Check',
      text: `${d.label.split(' ')[0] === 'Lab' ? 'Report' : d.label.split(' ')[0]} names ${short(d.named, 16)} · not used`,
      basis: { heard: quote(`${d.label}: ${d.named}`), at: clock(d.at), risk: 'The name on the document is not this patient; nothing from it was filed', source: 'Patient identification, NHS England' },
      priority: 4,
      createdAt: d.at,
      resolve: ['right patient', 'wrong patient', 'not theirs'],
    })
  }

  // the record says one thing, the patient another: settle it before anything else is decided on it
  for (const [id, m] of f.noncurrentDrugs) {
    const recordText = f.record.texts.get(id)
    if (!recordText || f.inv.taking.has(id)) continue
    out.push({
      id: `med-reconcile:${id}`,
      verb: 'Ask',
      text: `Confirm ${m.drug.label.toLowerCase()} use`,
      basis: { heard: quote(m.quote), at: clock(m.at), record: recordText, risk: stopRisk(m.drug) ? `Record and patient statement differ; stopping it is a ${stopRisk(m.drug)}` : 'Record and patient statement differ', source: 'Medicines reconciliation, NICE NG5' },
      // an anticoagulant (or another medicine risky to stop) the patient says they stopped is not a question to leave waiting
      priority: stopRisk(m.drug) ? PRIORITY.Check + 0.2 : PRIORITY.Ask + 0.2,
      createdAt: m.at,
      resolve: ['stop', 'stopped', 'continue', 'restart', 'still taking', 'keep taking', 'are you taking', 'do you take'],
      resolveNegative: ['no longer', 'not taking'],
    })
  }
  for (const [key, m] of f.deniedAllergies) {
    out.push({
      id: `allergy-reconcile:${key}`,
      verb: 'Ask',
      text: `Confirm ${m.shown} allergy`,
      basis: { heard: quote(m.quote), at: clock(m.at), record: `Allergy: ${m.shown}`, risk: 'Record and patient statement differ', source: 'Allergy reconciliation, NICE CG183' },
      priority: PRIORITY.Ask + 0.3,
      createdAt: m.at,
      resolve: ['is allergic', 'still allergic', 'allergy confirmed', 'what happened', 'reaction'],
      resolveNegative: ['not allergic', 'no allergy'],
    })
  }
  if (f.noKnownAllergies && f.record.allergies.length && !f.deniedAllergies.size) {
    const a = f.record.allergies
    out.push({
      id: 'allergy-reconcile:no-known',
      verb: 'Ask',
      text: a.length === 1 ? `Confirm ${a[0]} allergy` : 'Confirm recorded allergies',
      basis: { heard: quote(f.noKnownAllergies.quote), at: clock(f.noKnownAllergies.at), record: `Allergies: ${a.join(', ')}`, risk: 'Record and patient statement differ', source: 'Allergy reconciliation, NICE CG183' },
      priority: PRIORITY.Ask + 0.2,
      createdAt: f.noKnownAllergies.at,
      resolve: ['is allergic', 'still allergic', 'allergy confirmed', 'what happened', 'reaction'],
      resolveNegative: ['not allergic', 'no allergy'],
    })
  }

  for (const r of redflags) {
    const all = r.all ?? []
    if (!all.every(t => f.tags.has(t))) continue
    if (r.any && !r.any.some(t => f.tags.has(t))) continue
    // on it by the record, or by the patient's own words ("I take warfarin every day")
    if (r.record && !f.record.drugs.some(d => d.classes.includes(r.record!)) && ![...f.inv.taking.values()].some(m => m.drug.classes.includes(r.record!))) continue
    const involved = [...all, ...(r.any ?? []).filter(t => f.tags.has(t))].map(t => f.tags.get(t)!).filter(Boolean)
    if (!involved.length) continue
    const latest = involved.reduce((a, b) => (b.at > a.at ? b : a))
    out.push({
      id: r.id,
      verb: r.verb,
      text: r.text,
      basis: { heard: quote(latest.quote), at: clock(latest.at), risk: r.risk, source: r.source },
      priority: PRIORITY[r.verb] + (r.verb === 'Ask' ? 1 : 0),
      createdAt: latest.at,
      resolve: r.resolve,
    })
  }

  for (const a of askRules) {
    let trigger: number | undefined
    if (a.after === 'any_symptom') {
      for (const [t, m] of f.tags) if (SYMPTOM_TAGS.has(t)) trigger = trigger === undefined ? m.at : Math.min(trigger, m.at)
    } else if (a.after === 'plan_prescribe') trigger = f.prescribingAt
    else if (a.after === 'prescribe_teratogen') trigger = f.inv.teratogenAt
    else trigger = f.tags.get(a.after)?.at
    if (trigger === undefined) continue
    if (a.noRecord === 'allergies' && (f.record.allergies.length || f.inv.saidAllergies.size || f.noKnownAllergies)) continue
    if (a.sex && f.record.sex !== a.sex) continue
    if (a.minAge !== undefined && f.record.age < a.minAge) continue
    if (a.maxAge !== undefined && f.record.age > a.maxAge) continue
    if (a.id === 'ask-pregnancy' && (f.tags.has('pregnant') || f.tags.has('trying') || f.inv.negated.has('pregnant'))) continue
    // the patient already said it ("it's going down my left arm", "my breathing is fine", "I took ibuprofen")
    if (a.covers === 'medicines' ? f.inv.taking.size + f.inv.stopped.size > 0 : a.covers && (f.tags.has(a.covers) || f.inv.negated.has(a.covers))) continue
    if (a.minDays && (f.durations.get(a.after) ?? 0) < a.minDays) continue
    // "Any blood or weight loss?": ask only the half not yet answered
    let text = a.text
    if (a.id === 'ask-cough-redflags') {
      const blood = f.tags.has('coughing_blood') || f.inv.negated.has('coughing_blood')
      const weight = f.tags.has('weight_loss') || f.inv.negated.has('weight_loss')
      if (blood && weight) continue
      if (blood) text = 'Any weight loss?'
      else if (weight) text = 'Any blood?'
    }
    const due = trigger + a.delay + (f.askDelay?.[a.id] ?? 0)
    if (f.now < due) continue
    if (f.doctor.some(d => a.asked.some(k => d.quote.toLowerCase().includes(k)))) continue
    out.push({
      id: a.id,
      verb: 'Ask',
      text,
      basis: { risk: a.risk ?? (a.id === 'ask-pregnancy' ? 'Prescribing a medicine that can harm a pregnancy' : 'Not asked yet'), source: a.source ?? (a.id === 'ask-pregnancy' ? 'MHRA, medicines in pregnancy' : 'Consultation checklist') },
      priority: a.id === 'ask-pregnancy' ? PRIORITY.Check : PRIORITY.Ask,
      createdAt: due,
      resolve: a.asked,
    })
  }

  // a record medicine the patient says they stopped is first a record to settle ("Confirm warfarin use");
  // what stopping it risks comes once the doctor has settled it, and "why did you stop?" is part of settling it
  const unsettled = new Set(out.filter(c => c.id.startsWith('med-reconcile:') && !isResolved(c, f.doctor)).map(c => c.id.slice('med-reconcile:'.length)))
  const reconciled = new Set(out.filter(c => c.id.startsWith('med-reconcile:')).map(c => c.id.slice('med-reconcile:'.length)))
  for (const lead of investigate(f)) {
    const stopped = lead.id.startsWith('stopped:') ? lead.id.slice('stopped:'.length) : undefined
    if (stopped && (unsettled.has(stopped) || (reconciled.has(stopped) && lead.verb === 'Ask'))) continue
    out.push(lead)
  }
  // in an emergency ("Heart attack? · 999"), checklist questions are noise; allergy and pregnancy checks stay
  if (out.some(c => /\b999\b/.test(c.text))) return out.filter(c => !['ask-radiation', 'ask-breath', 'ask-meds', 'ask-cough-redflags'].includes(c.id))
  return out
}

/**
 * Whether the doctor's words act on a keyword: "let's stop the ibuprofen" does, "should we stop it?" and
 * "I won't stop it" do not. Keywords are stems ("psychiatr" matches "psychiatrist"); why/what questions count as asked.
 */
function resolution(quoteText: string, keyword: string): 'affirmative' | 'negative' | undefined {
  const lower = quoteText.toLowerCase().replace(/[’']/g, "'")
  const re = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')
  for (const m of lower.matchAll(re)) {
    const before = lower.slice(0, m.index ?? 0)
    const after = lower.slice(m.index ?? 0)
    const end = after.search(/[.!?]/)
    const clause = before.split(/[.!?;]|\bbut\b/).pop() ?? before
    if (!/^(why|what|how|when)\b/.test(keyword)) {
      if (end >= 0 && after[end] === '?') continue
      if (/^\s*(?:should|shall|can|could|would|did|does|have|has|is|are)\b|^\s*do\s+(?:we|you|they|i)\b/.test(clause)) continue
    }
    const keywordNegated = /^(?:won't|will not|don't|do not|didn't|did not|not|never|no need|no longer|no|without)\b/.test(keyword)
    return keywordNegated || /\b(?:won't|will not|don't|do not|didn't|did not|not|never|no need|without|no)\b/.test(clause) ? 'negative' : 'affirmative'
  }
}

/**
 * A lead is settled once the doctor acts on it. For a question, asking it is acting on it;
 * a note or check needs the words said as a decision, not a question or a refusal.
 */
export function isResolved(c: Candidate, doctor: Mention[]): boolean {
  return doctor.some(d => {
    if (d.at < c.createdAt) return false
    if (c.verb === 'Ask' && !/^(med|allergy)-reconcile:/.test(c.id)) return [...c.resolve, ...(c.resolveNegative ?? [])].some(k => d.quote.toLowerCase().includes(k))
    return c.resolve.some(k => resolution(d.quote, k) === 'affirmative') || (c.resolveNegative ?? []).some(k => resolution(d.quote, k) === 'negative')
  })
}

/** A suggestion stays at least this long before a newer one of the same weight may take its place. */
export const DWELL = 6

/**
 * Keep what's on screen unless something more important arrives. A newer line of the same weight
 * (the doctor just prescribed something else) takes over once the current one has had time to be read;
 * the older one waits its turn.
 */
export function choose(pending: Candidate[], current?: Candidate, now = 0, since = 0): Candidate | undefined {
  if (!pending.length) return undefined
  const best = [...pending].sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt)[0]
  const still = current && pending.find(c => c.id === current.id)
  if (!still || still.priority < best.priority) return best
  const newer = pending.filter(c => c.priority === still.priority && c.createdAt > still.createdAt).sort((a, b) => b.createdAt - a.createdAt)[0]
  if (newer && now - since >= DWELL) return newer
  return still
}

export { isTeratogen }
