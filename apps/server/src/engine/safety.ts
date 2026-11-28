// Decides which suggestion may appear. Fixed, reviewable rules only:
// the model never decides safety. Priority: Note > Check > Ask.
import type { Basis, Verb } from '../../../../packages/protocol/index'
import { allergyClasses, allergyRules, askRules, drugById, labRules, pairs, redflags, type Drug } from './rules-data'
import type { LabResult } from './labs'
import { SYMPTOM_TAGS, short } from './extract'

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
  record: { drugs: Drug[]; texts: Map<string, string>; allergies: string[]; labs: VisitLab[] }
  spokenDrugs: Map<string, Mention & { drug: Drug; speaker?: string }>
  noncurrentDrugs: Map<string, Mention & { drug: Drug }>
  spokenAllergies: Map<string, Mention>
  deniedAllergies: Map<string, Mention>
  /** Patient says they have no known allergies; exact positives or corrections can supersede it. */
  noKnownAllergies?: Mention
  tags: Map<string, Mention>
  /** Symptom questions the patient explicitly denied or said resolved this visit. */
  negatedTags: Map<string, Mention>
  prescribingAt?: number
  doctor: Mention[]
  /** Learned per doctor: checklist questions they keep dismissing come later (safety notes never do). */
  askDelay?: Record<string, number>
}

export interface Candidate {
  id: string
  verb: Verb
  text: string
  basis: Basis
  priority: number
  createdAt: number
  resolve: string[]
  /** Resolution phrases that are affirmative because they contain a clinical negation, such as "not allergic". */
  resolveNegative?: string[]
}

const PRIORITY: Record<Verb, number> = { Note: 3, Check: 2, Ask: 1 }

export function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function quote(q: string) {
  return `“${short(q.trim().replace(/[.?!]+$/, ''), 24)}”`
}

function shortIsoDate(iso: string) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [, m, d] = iso.split('-')
  return `${Number(d)} ${months[Number(m) - 1] ?? ''}`.trim()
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
      const reversedPair = x === p.b
      const lead = other.fromRecord
        ? reversedPair
          ? `${other.drug.label} + ${said.drug.label.toLowerCase()}`
          : `On ${other.drug.label.toLowerCase()}`
        : `${other.drug.label} + ${said.drug.label.toLowerCase()}`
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

  for (const [id, mention] of f.noncurrentDrugs) {
    const recordText = f.record.texts.get(id)
    if (!recordText) continue
    out.push({
      id: `med-reconcile:${id}`,
      verb: 'Ask',
      text: `Confirm ${mention.drug.label.toLowerCase()} use`,
      basis: {
        heard: quote(mention.quote),
        at: clock(mention.at),
        record: recordText,
        risk: 'Record and patient statement differ',
        source: 'Medication reconciliation',
      },
      priority: PRIORITY.Ask + 0.2,
      createdAt: mention.at,
      resolve: ['stop', 'stopped', 'continue', 'restart', 'still taking'],
      resolveNegative: ['no longer', 'not taking'],
    })
  }

  for (const [allergy, mention] of f.deniedAllergies) {
    if (!f.record.allergies.includes(allergy)) continue
    out.push({
      id: `allergy-reconcile:${allergy}`,
      verb: 'Ask',
      text: `Confirm ${allergy} allergy`,
      basis: {
        heard: quote(mention.quote),
        at: clock(mention.at),
        record: `Allergy: ${allergy}`,
        risk: 'Record and patient statement differ',
        source: 'Allergy reconciliation',
      },
      priority: PRIORITY.Ask + 0.3,
      createdAt: mention.at,
      resolve: ['is allergic', 'still allergic', 'allergy confirmed'],
      resolveNegative: ['not allergic', 'no allergy'],
    })
  }

  if (f.noKnownAllergies && f.record.allergies.length && !f.record.allergies.some(allergy => f.deniedAllergies.has(allergy))) {
    const labels = f.record.allergies.map(allergy => allergy === 'penicillin' ? 'penicillin' : allergyClasses.find(c => c.key === allergy)?.label ?? drugById.get(allergy)?.label.toLowerCase() ?? allergy)
    out.push({
      id: 'allergy-reconcile:no-known',
      verb: 'Ask',
      text: labels.length === 1 ? `Confirm ${labels[0]} allergy` : 'Confirm recorded allergies',
      basis: {
        heard: quote(f.noKnownAllergies.quote),
        at: clock(f.noKnownAllergies.at),
        record: `Allergies: ${f.record.allergies.join(', ')}`,
        risk: 'Record and patient statement differ',
        source: 'Allergy reconciliation',
      },
      priority: PRIORITY.Ask + 0.2,
      createdAt: f.noKnownAllergies.at,
      resolve: ['is allergic', 'still allergic', 'allergy confirmed'],
      resolveNegative: ['not allergic', 'no allergy'],
    })
  }

  const exactAllergyKeys = new Set([...f.record.allergies, ...f.spokenAllergies.keys()])
  for (const key of exactAllergyKeys) {
    if (key === 'penicillin') continue
    const allergyClass = allergyClasses.find(c => c.key === key)
    const drug = drugById.get(key)
    if (!allergyClass && !drug) continue
    const said = allergyClass
      ? [...f.spokenDrugs.values()].find(m => m.drug.classes.includes(allergyClass.key))
      : f.spokenDrugs.get(drug!.id)
    if (!said) continue
    const fromRecord = f.record.allergies.includes(key)
    const spokenAllergy = f.spokenAllergies.get(key)
    const label = allergyClass?.label ?? drug!.label
    const relation = allergyClass ? `${said.drug.label.toLowerCase()} is an ${allergyClass.label}` : 'same medicine'
    out.push({
      id: `exact-allergy:${key}:${said.drug.id}`,
      verb: 'Note',
      text: `${label} allergy · ${relation}`,
      basis: {
        heard: quote(said.quote),
        at: clock(said.at),
        record: fromRecord ? `Allergy: ${label}` : `Allergy said ${clock(spokenAllergy?.at ?? 0)}`,
        risk: fromRecord ? `Recorded ${label.toLowerCase()} allergy` : 'Allergy said this visit',
        source: fromRecord ? 'Patient record, allergies' : 'Patient statement this visit',
      },
      priority: PRIORITY.Note,
      createdAt: Math.max(said.at, spokenAllergy?.at ?? 0),
      resolve: ['instead', 'different', 'allergy', 'stop'],
    })
  }

  for (const a of allergyRules) {
    const fromRecord = f.record.allergies.includes(a.allergy)
    const spokenAllergy = f.spokenAllergies.get(a.allergy)
    if (!fromRecord && !spokenAllergy) continue
    const said = spoken(f, a.class)
    if (!said) continue
    out.push({
      id: `${a.id}:${said.drug.id}`,
      verb: 'Note',
      text: `${a.allergy[0].toUpperCase()}${a.allergy.slice(1)} allergy · ${said.drug.label.toLowerCase()} ${a.say}`,
      basis: { heard: quote(said.quote), at: clock(said.at), record: fromRecord ? `Allergy: ${a.allergy}` : `Allergy said ${clock(spokenAllergy!.at)}`, risk: fromRecord ? a.risk : 'Allergy said this visit', source: fromRecord ? a.source : 'Patient statement this visit' },
      priority: PRIORITY.Note,
      createdAt: said.at,
      resolve: a.resolve,
    })
  }

  for (const r of redflags) {
    const all = r.all ?? []
    if (!all.every(t => f.tags.has(t))) continue
    if (r.any && !r.any.some(t => f.tags.has(t))) continue
    if (r.record && !f.record.drugs.some(d => d.classes.includes(r.record!)) && ![...f.spokenDrugs.values()].some(m => m.drug.classes.includes(r.record!))) continue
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
    else trigger = f.tags.get(a.after)?.at
    if (trigger === undefined) continue
    if (a.noRecord === 'allergies' && (f.record.allergies.length || f.spokenAllergies.size || f.noKnownAllergies)) continue
    if (a.id === 'ask-radiation' && (f.tags.has('radiation_arm_jaw') || f.negatedTags.has('radiation_arm_jaw'))) continue
    if (a.id === 'ask-breath' && (f.tags.has('breathless') || f.negatedTags.has('breathless'))) continue
    let text = a.text
    if (a.id === 'ask-cough-redflags') {
      const bloodAnswered = f.tags.has('coughing_blood') || f.negatedTags.has('coughing_blood')
      const weightAnswered = f.tags.has('weight_loss') || f.negatedTags.has('weight_loss')
      if (bloodAnswered && weightAnswered) continue
      if (bloodAnswered) text = 'Any weight loss?'
      else if (weightAnswered) text = 'Any blood?'
    }
    const due = trigger + a.delay + (f.askDelay?.[a.id] ?? 0)
    if (f.now < due) continue
    if (f.doctor.some(d => a.asked.some(k => d.quote.toLowerCase().includes(k)))) continue
    out.push({
      id: a.id,
      verb: 'Ask',
      text,
      basis: { risk: 'Not asked yet', source: 'Consultation checklist' },
      priority: PRIORITY.Ask,
      createdAt: due,
      resolve: a.asked,
    })
  }

  return out
}

function resolutionPolarity(quoteText: string, keyword: string): 'affirmative' | 'negative' | 'question' | undefined {
  const lower = quoteText.toLowerCase()
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`\\b${escaped}\\b`, 'g')
  for (const match of lower.matchAll(re)) {
    const before = lower.slice(0, match.index ?? 0)
    const after = lower.slice(match.index ?? 0)
    const end = after.search(/[.!?]/)
    if (end >= 0 && after[end] === '?') continue
    const clause = before.split(/[.!?;]|\bbut\b/).pop() ?? before
    const questionLead = /^\s*(?:should|shall|can|could|would|did|does|have|has|is|are)\b|^\s*do\s+(?:we|you|they|i)\b/.test(clause)
    if (questionLead) continue
    const keywordNegated = /^(?:won't|will not|don't|do not|didn't|did not|not|never|no need|no longer|no|without)\b/.test(keyword)
    const negated = keywordNegated || /\b(?:won't|will not|don't|do not|didn't|did not|not|never|no need|without|no)\b/.test(clause)
    return negated ? 'negative' : 'affirmative'
  }
}

function affirmativeResolution(quoteText: string, keyword: string): boolean {
  return resolutionPolarity(quoteText, keyword) === 'affirmative'
}

function negativeResolution(quoteText: string, keyword: string): boolean {
  return resolutionPolarity(quoteText, keyword) === 'negative'
}

export function isResolved(c: Candidate, doctor: Mention[]): boolean {
  return doctor.some(d => d.at >= c.createdAt && (c.resolve.some(k => affirmativeResolution(d.quote, k)) || (c.resolveNegative ?? []).some(k => negativeResolution(d.quote, k))))
}

/** Keep what's on screen unless something more important arrives. */
export function choose(pending: Candidate[], current?: Candidate): Candidate | undefined {
  if (!pending.length) return undefined
  const best = [...pending].sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt)[0]
  const still = current && pending.find(c => c.id === current.id)
  if (still && still.priority >= best.priority) return still
  return best
}
