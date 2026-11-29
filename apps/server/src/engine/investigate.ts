// The investigator: connects what is said to what is on the record.
//   side effects      a symptom one of the patient's medicines is known to cause ("ankle swelling · amlodipine?")
//   allergies         a new allergy said aloud, and stopping a medicine that matters
//   duplicates        two medicines with the same ingredient or class
//   conditions        pregnancy, asthma, kidney disease… against what is taken or prescribed
//   vitals            readings and results said aloud, against fixed thresholds
//   consider          patterns of symptoms worth ruling out, with the evidence; the doctor decides
//   identity          the name or birth date heard against the brief
// Every line comes from a reviewable row in packages/rules; nothing here is generated text.
import type { Verb } from '../../../../packages/protocol/index'
import { allergyClasses, conditionLabels, conditionRules, considerRules, drugById, duplicateRules, effectRules, vitalRules, type Alt, type Drug, type Patient, type PlanText, type When } from './rules-data'
import { CONDITION_TAGS, labelOf, short, type Vital } from './extract'
import type { Heard } from './identity'
import { PRIORITY, clock, quote, type Candidate, type Mention, type VisitFacts } from './safety'

export interface DrugMention extends Mention {
  drug: Drug
  /** written in a letter with its reason, not said by the patient */
  documented?: boolean
}

export interface Investigation {
  /** the patient says they take it */
  taking: Map<string, DrugMention>
  stopped: Map<string, DrugMention>
  /** drug ids the patient linked a symptom to starting */
  started: Map<string, Mention>
  /** allergies said aloud this visit, keyed by allergen */
  saidAllergies: Map<string, Mention & { shown: string }>
  vitals: Map<Vital['measure'], Mention & Vital>
  negated: Set<string>
  identity?: { heard: Heard; at: number; kind: 'other' | 'unknown' | 'dob'; match?: Patient; current: Patient }
  /** first time the doctor prescribed a medicine that can harm a pregnancy */
  teratogenAt?: number
  /** medicines the doctor is starting or switching to (a mention alone is not a prescription) */
  prescribed: Map<string, DrugMention>
}

/** Medicines that are risky to stop on one's own, and what stopping risks. */
const STOP_RISK: [string, string][] = [
  ['anticoagulant', 'clot risk'],
  ['antiplatelet', 'clot risk'],
  ['steroid', 'adrenal risk'],
  ['insulin', 'ketone risk'],
  ['beta_blocker', 'rebound risk'],
  ['lithium', 'relapse risk'],
  ['valproate', 'seizure risk'],
]

/** What stopping this medicine risks ("clot risk"), if it is one that should not be stopped unplanned. */
export function stopRisk(d: Drug): string | undefined {
  return STOP_RISK.find(([c]) => d.classes.includes(c))?.[1]
}

export function emptyInvestigation(): Investigation {
  return { taking: new Map(), stopped: new Map(), started: new Map(), saidAllergies: new Map(), vitals: new Map(), negated: new Set(), prescribed: new Map() }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const fill = (t: string, v: Record<string, string>) => cap(t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''))

/** Medicines the patient is actually on: the record (minus any they stopped) and any they say they take. */
export function takenDrugs(f: VisitFacts): { drug: Drug; mention?: Mention; fromRecord: boolean }[] {
  const out = new Map<string, { drug: Drug; mention?: Mention; fromRecord: boolean }>()
  for (const d of f.record.drugs) if (!f.inv.stopped.has(d.id)) out.set(d.id, { drug: d, fromRecord: true })
  for (const [id, m] of f.inv.taking) if (!out.has(id)) out.set(id, { drug: m.drug, mention: m, fromRecord: false })
  return [...out.values()]
}

/** Everything in play: taken, plus anything the doctor is prescribing or discussing. */
function inPlay(f: VisitFacts) {
  const out = new Map(takenDrugs(f).map(x => [x.drug.id, x]))
  for (const [id, m] of f.spokenDrugs) if (!out.has(id)) out.set(id, { drug: m.drug, mention: m, fromRecord: false })
  return [...out.values()]
}

function recordText(f: VisitFacts, d: Drug, mention?: Mention) {
  return f.record.texts.get(d.id) ?? (mention ? `Said: ${short(mention.quote.trim(), 26)}` : d.label)
}

function latest(ms: (Mention | undefined)[]): Mention | undefined {
  return ms.filter(Boolean).reduce<Mention | undefined>((a, b) => (!a || b!.at > a.at ? b : a), undefined)
}

function has(f: VisitFacts, tag: string) {
  return f.tags.has(tag)
}

/** Allergy classes the patient has, on the record or said today. */
function allergyClassSet(f: VisitFacts): Set<string> {
  return new Set([...f.record.allergies, ...f.inv.saidAllergies.keys()].flatMap(a => allergyClasses(a)))
}

interface Patientwise {
  f: VisitFacts
  takenClass: (c: string) => boolean
  allergies: Set<string>
  conditions: Set<string>
}

/** Does this patient's record change the advice? Any one condition is enough. */
function applies(w: When, p: Patientwise, value?: number): boolean {
  return (!!w.allergy && p.allergies.has(w.allergy))
    || !!w.class?.some(p.takenClass)
    || !!w.condition?.some(c => p.conditions.has(c))
    || (w.gt !== undefined && value !== undefined && value > w.gt)
    || (w.gte !== undefined && value !== undefined && value >= w.gte)
    || (w.lt !== undefined && value !== undefined && value < w.lt)
    || !!w.anyTag?.some(t => p.f.tags.has(t))
}

function pick<T extends { text: string } & PlanText>(r: T & { alts?: Alt[] }, p: Patientwise, value?: number): { text: string } & PlanText {
  const alt = r.alts?.length ? r.alts.find(a => applies(a.when, p, value)) : undefined
  return { text: alt?.text ?? r.text, plan: alt?.plan ?? r.plan, safetynet: alt?.safetynet ?? r.safetynet }
}

export function investigate(f: VisitFacts): Candidate[] {
  const out: Candidate[] = []
  const taken = takenDrugs(f)
  const takenClass = (c: string) => taken.some(t => t.drug.classes.includes(c))
  const pw: Patientwise = { f, takenClass, allergies: allergyClassSet(f), conditions: new Set([...f.record.conditions, ...[...f.tags.keys()].filter(t => CONDITION_TAGS.has(t))]) }

  // the patterns worth ruling out, worked out first: a symptom one of them explains
  // ("feels sick" with crushing chest pain) is not also put down to a medicine
  const fired: { r: (typeof considerRules)[number]; hit: string[]; ev: Mention }[] = []
  for (const r of considerRules) {
    if (r.all && !r.all.every(t => has(f, t))) continue
    const hit = r.any ? r.any.filter(t => has(f, t)) : []
    if (r.any && !hit.length) continue
    if (r.none?.some(t => has(f, t))) continue
    if (r.class && !takenClass(r.class)) continue
    if (r.notClass?.some(c => takenClass(c))) continue
    if (r.minAge && f.record.age < r.minAge) continue
    const ev = latest([...(r.all ?? []), ...hit].map(t => f.tags.get(t)))
    if (ev) fired.push({ r, hit, ev })
  }
  const explained = new Set(fired.flatMap(({ r, hit }) => [...(r.all ?? []), ...hit, ...(r.explains ?? [])]))

  // ---- side effects: a symptom explained by a medicine they take
  const merged = new Map<string, Candidate & { drugs: string[] }>()
  for (const r of effectRules) {
    const classes = r.classes ?? [r.class!]
    if (r.all && !r.all.every(t => has(f, t))) continue
    const hit = r.any ? r.any.filter(t => has(f, t)) : []
    if (r.any && !hit.length) continue
    if (r.none?.some(t => has(f, t))) continue
    if (r.notClass && takenClass(r.notClass)) continue
    if (r.verb === 'Consider' && [...(r.all ?? []), ...hit].every(t => explained.has(t))) continue
    const tags = [...(r.all ?? []), ...hit]
    const symptom = latest(tags.map(t => f.tags.get(t)))
    if (!symptom) continue
    for (const t of taken) {
      if (!t.drug.classes.some(c => classes.includes(c))) continue
      if (r.takenOnly && t.fromRecord) continue
      const started = f.inv.started.get(t.drug.id)
      if (r.needStart && !started) continue
      // an allergy already said aloud covers "rash after amoxicillin"
      if (r.id === 'fx-abx-rash' && [...f.inv.saidAllergies.keys(), ...f.record.allergies].some(a => allergyClasses(a).some(c => t.drug.classes.includes(c)) || a === t.drug.label.toLowerCase())) continue
      const label = labelOf(hit[0] ?? tags[0])
      const key = `${r.id}:${label}`
      const at = Math.max(symptom.at, t.mention?.at ?? 0)
      const prev = merged.get(key)
      if (prev) {
        prev.drugs.push(t.drug.label.toLowerCase())
        continue
      }
      merged.set(key, {
        id: `${r.id}:${t.drug.id}`,
        verb: r.verb as Verb,
        text: '',
        drugs: [t.drug.label.toLowerCase()],
        basis: {
          heard: quote(symptom.quote),
          at: clock(symptom.at),
          record: recordText(f, t.drug, t.mention),
          risk: started ? `Began after starting ${t.drug.label.toLowerCase()}. ${r.risk}` : r.risk,
          source: r.source,
        },
        priority: PRIORITY[r.verb as Verb],
        createdAt: at,
        resolve: r.resolve,
        ...(({ text: template, ...rest }) => ({ ...rest, template }))(pick(r, pw)),
        // keep the template for the merge below
        ...({ label } as object),
      })
    }
  }
  for (const c of merged.values()) {
    const { template, label } = c as unknown as { template: string; label: string }
    const drug = c.drugs.length > 1 ? `${c.drugs[0]} or ${c.drugs[1]}` : c.drugs[0]
    out.push({ id: c.id, verb: c.verb, text: fill(template, { drug, label }), basis: c.basis, priority: c.priority, createdAt: c.createdAt, resolve: c.resolve, plan: c.plan, safetynet: c.safetynet })
  }

  // ---- a new allergy said aloud, not on the record
  for (const [allergen, m] of f.inv.saidAllergies) {
    const rec = f.record.allergies.map(a => a.toLowerCase())
    const cls = allergyClasses(allergen)
    // "allergic to amoxicillin" when the record already says penicillin: nothing new
    const covered = rec.includes(allergen) || rec.includes(m.shown) || (cls.length > 0 && cls.every(c => rec.some(a => allergyClasses(a).includes(c))))
    if (covered) continue
    out.push({
      id: `allergy-new:${allergen}`,
      verb: 'Check',
      text: `Allergy: ${m.shown} · not on record`,
      basis: { heard: quote(m.quote), at: clock(m.at), record: f.record.allergies.length ? `Allergies: ${f.record.allergies.join(', ')}` : 'No allergies recorded', risk: 'Add it to the record before anything is prescribed', source: 'NICE CG183 drug allergy' },
      priority: PRIORITY.Check,
      createdAt: m.at,
      resolve: ['record', 'add', 'note it', 'noted', 'write that down', 'update'],
    })
  }

  // ---- stopping a medicine that matters
  for (const [id, m] of f.inv.stopped) {
    if (!f.record.drugs.some(d => d.id === id)) continue
    const risk = STOP_RISK.find(([c]) => m.drug.classes.includes(c))
    // a letter that says why it was stopped needs no "why did you stop?"; a risky stop still does
    if (m.documented && !risk) continue
    out.push(
      risk
        ? {
            id: `stopped:${id}`,
            verb: 'Note',
            text: `Stopped ${m.drug.label.toLowerCase()} · ${risk[1]}`,
            basis: { heard: quote(m.quote), at: clock(m.at), record: f.record.texts.get(id), risk: `Stopping ${m.drug.label.toLowerCase()} has a ${risk[1].replace(' risk', '')} risk`, source: `BNF ${m.drug.label.toLowerCase()}` },
            priority: PRIORITY.Note,
            createdAt: m.at,
            resolve: ['restart', 'start again', 'back on', 'why', 'stop', 'keep taking', 'carry on', 'continue'],
          }
        : {
            id: `stopped:${id}`,
            verb: 'Ask',
            text: `Why did you stop the ${m.drug.label.toLowerCase()}?`,
            basis: { heard: quote(m.quote), at: clock(m.at), record: f.record.texts.get(id), risk: 'A record medicine the patient no longer takes', source: 'Medicines reconciliation, NICE NG5' },
            priority: PRIORITY.Ask,
            createdAt: m.at,
            resolve: ['why', 'side effect', 'restart', 'back on'],
          },
    )
  }

  // ---- two of the same
  const play = inPlay(f)
  // two of the same: what is taken, plus what the doctor is actually starting ("stick to paracetamol" instead of co-codamol is not both)
  const onBoth = [...takenDrugs(f), ...[...f.inv.prescribed.values()].filter(m => !taken.some(t => t.drug.id === m.drug.id)).map(m => ({ drug: m.drug, mention: m as Mention, fromRecord: false }))]
  for (const r of duplicateRules) {
    const same = onBoth.filter(x => x.drug.classes.includes(r.class))
    if (same.length < 2 || same.every(x => x.fromRecord)) continue
    const [a, b] = same
    const m = latest([a.mention, b.mention])
    out.push({
      id: `${r.id}:${a.drug.id}:${b.drug.id}`,
      verb: 'Note',
      text: fill(r.text, { a: a.drug.label.toLowerCase(), b: b.drug.label.toLowerCase() }),
      basis: { heard: m && quote(m.quote), at: m && clock(m.at), record: [a, b].map(x => recordText(f, x.drug, x.mention)).join(' + '), risk: r.risk, source: r.source },
      priority: PRIORITY.Note,
      createdAt: m?.at ?? 0,
      resolve: r.resolve,
    })
  }

  // ---- conditions: what is safe for this patient
  const conditions = new Map<string, Mention | undefined>()
  for (const c of f.record.conditions) conditions.set(c, undefined)
  for (const [t, m] of f.tags) if (CONDITION_TAGS.has(t)) conditions.set(t, m)
  for (const r of conditionRules) {
    if (!conditions.has(r.condition)) continue
    const cm = conditions.get(r.condition)
    for (const x of play) {
      if (!x.drug.classes.includes(r.class) || (r.requireId && x.drug.id !== r.requireId)) continue
      if (!cm && x.fromRecord) continue // both already known before the visit: not news
      const m = latest([cm, x.mention])
      const name = x.drug.label.toLowerCase()
      out.push({
        id: `${r.id}:${x.drug.id}`,
        verb: r.verb as Verb,
        text: fill(r.text, { drug: name }),
        basis: {
          heard: m && quote(m.quote),
          at: m && clock(m.at),
          record: cm ? recordText(f, x.drug, x.mention) : `Condition: ${conditionLabels[r.condition] ?? r.condition}`,
          risk: fill(r.risk, { drug: x.drug.label }),
          source: r.source,
        },
        priority: PRIORITY[r.verb as Verb],
        createdAt: m?.at ?? 0,
        resolve: r.resolve,
      })
    }
  }

  // ---- readings and results
  for (const r of vitalRules) {
    const v = f.inv.vitals.get(r.measure as Vital['measure'])
    if (!v) continue
    const x = v.value
    if ((r.gt !== undefined && !(x > r.gt)) || (r.gte !== undefined && !(x >= r.gte)) || (r.lt !== undefined && !(x < r.lt)) || (r.lte !== undefined && !(x <= r.lte))) continue
    if (r.record && !taken.some(t => t.drug.classes.includes(r.record!))) continue
    // name this patient's medicines that commonly cause the reading ("Pulse 46 · on bisoprolol, digoxin")
    const causes = r.cause ? taken.filter(t => t.drug.classes.some(c => r.cause!.includes(c))).map(t => t.drug.label.toLowerCase()) : []
    const meds = causes.length > 2 ? `${causes[0]}, ${causes[1]} +${causes.length - 2}` : causes.join(', ')
    const chosen = pick(r, pw, x)
    const text = chosen.text === r.text && causes.length && r.textCause ? fill(r.textCause, { value: v.shown, meds }) : fill(chosen.text, { value: v.shown })
    out.push({
      id: r.id,
      verb: r.verb as Verb,
      text: text.length <= 40 ? text : fill(chosen.text, { value: v.shown }),
      basis: { heard: quote(v.quote), at: clock(v.at), record: causes.length ? `Takes ${causes.join(', ')}` : undefined, risk: r.risk, source: r.source },
      priority: PRIORITY[r.verb as Verb],
      createdAt: v.at,
      resolve: r.resolve,
      plan: chosen.plan && causes.length ? `${chosen.plan}; review ${causes.join(', ')}` : chosen.plan,
      safetynet: chosen.safetynet,
    })
  }

  // ---- possible causes to rule out
  for (const { r, hit, ev } of fired) {
    const evidence = [...(r.all ?? []), ...hit].filter(t => !CONDITION_TAGS.has(t) || t === 'pregnant').map(t => labelOf(t).toLowerCase())
    const verb = (r.verb ?? 'Consider') as Verb
    const drug = r.class ? taken.find(t => t.drug.classes.includes(r.class!)) : undefined
    const chosen = pick(r, pw)
    out.push({
      id: r.id,
      verb,
      text: chosen.text,
      plan: chosen.plan,
      safetynet: chosen.safetynet,
      basis: {
        heard: quote(ev.quote),
        at: clock(ev.at),
        record: drug ? recordText(f, drug.drug, drug.mention) : undefined,
        risk: `${r.why}. Heard: ${evidence.join(', ')}`,
        source: r.source,
      },
      priority: PRIORITY[verb],
      createdAt: ev.at,
      resolve: r.resolve,
    })
  }

  // ---- who is in the room
  const id = f.inv.identity
  if (id) {
    const text =
      id.kind === 'other' && id.match
        ? `Is this ${id.match.name}? · brief ${id.current.name}`
        : id.kind === 'dob'
          ? 'Birth date differs · confirm ID'
          : `New patient: ${short(id.heard.name ?? '', 16)}? · tap to open`
    out.push({
      id: `id:${id.kind}:${id.match?.id ?? id.heard.name ?? id.heard.dob}`,
      verb: 'Check',
      text,
      basis: {
        heard: quote(id.heard.quote),
        at: clock(id.at),
        record: `Brief: ${id.current.full}, born ${id.current.dob}`,
        risk: id.kind === 'other' ? `Matches ${id.match!.full} on today's list. Tap to switch the record` : id.kind === 'unknown' ? 'Not on today\'s list. Tap to open a record in their name; what was said so far moves with it' : 'Does not match the patient on the brief',
        source: 'Patient identification, NHS England',
      },
      priority: 4, // the wrong record makes every other line wrong
      createdAt: id.at,
      resolve: ['date of birth', 'confirm', 'spell'],
    })
  }

  return out
}

/** A pregnancy question is due when a medicine that can harm a pregnancy is prescribed to a woman who might be pregnant. */
export function isTeratogen(d: Drug) {
  return d.classes.includes('teratogen')
}

export { drugById }
