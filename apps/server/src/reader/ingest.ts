// From a reading to facts the engine already understands: results become readings (the same rules
// that read "INR was 5.4" aloud), medicines and allergies are filed as if the patient had said them,
// and every fact keeps where it came from. A document that names someone else is not used at all.
import type { DocKind } from '../../../../packages/protocol/index'
import { RANGE, allergyFromTerm, findDrugs, obsOf, type Allergy, type Vital } from '../engine/extract'
import { matchPatient } from '../engine/identity'
import { patients, type Drug, type Patient } from '../engine/rules-data'
import type { ReadResult } from './read'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "27 Nov" from "2026-11-27". */
export function shortDay(iso?: string | null): string | undefined {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : undefined
}

/** How the lens and the note name a document: "Lab report 27 Nov". */
export function docLabel(kind: DocKind, date?: string | null): string {
  const d = shortDay(date)
  const base = { lab_report: 'Lab report', letter: 'Letter', medicine_box: 'Medicine box', medicine_list: 'Medicine list', clinical_photo: 'Photo', other: 'Document' }[kind]
  return d && (kind === 'lab_report' || kind === 'letter' || kind === 'other') ? `${base} ${d}` : base
}

export function daysOld(date: string | null | undefined, today: string): number | undefined {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
  return Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000)
}

type Measure = Vital['measure'] | 'bp'
const MEASURES: [RegExp, Measure][] = [
  [/\binr\b|international normali[sz]ed/, 'inr'],
  [/\bpotassium\b|^k\+?$/, 'potassium'],
  [/\bsodium\b|^na\+?$/, 'sodium'],
  [/\bhba1c\b|\bh(a)?emoglobin a1c\b|\bglycated h/, 'hba1c'],
  [/\bglucose\b|\bblood sugar\b/, 'glucose'],
  [/\begfr\b|glomerular filtration/, 'egfr'],
  [/\bneutrophils?\b|^neut/, 'neutrophils'],
  [/\bblood pressure\b|^bp$/, 'bp'],
  [/\bpulse\b|\bheart rate\b/, 'hr'],
  [/\btemp(erature)?\b/, 'temp'],
  [/\bspo2\b|\bsaturation/, 'spo2'],
  [/\brespiratory rate\b|^rr$/, 'rr'],
]

export function measureOf(name: string): Measure | undefined {
  const n = name.toLowerCase().trim()
  return MEASURES.find(([re]) => re.test(n))?.[1]
}

/** A printed result as readings, in the units the rules use (mmol/L glucose, mmol/mol HbA1c, ×10⁹/L neutrophils). */
export function toVitals(r: ReadResult['results'][number]): Vital[] | undefined {
  const m = measureOf(r.name)
  if (!m) return
  const unit = (r.unit ?? '').toLowerCase().replace(/\s/g, '')
  if (m === 'bp') {
    if (r.value2 === null || r.value2 === undefined) return
    const [sys, dia] = [Math.round(r.value), Math.round(r.value2)]
    if (sys < RANGE.bp_sys[0] || sys > RANGE.bp_sys[1] || dia < RANGE.bp_dia[0] || dia > RANGE.bp_dia[1]) return
    return [{ measure: 'bp_sys', value: sys, shown: `${sys}/${dia}` }, { measure: 'bp_dia', value: dia, shown: `${sys}/${dia}` }]
  }
  let v = r.value
  if (m === 'glucose' && /mg\/?dl/.test(unit)) v = Math.round((v / 18) * 10) / 10
  if (m === 'hba1c' && (unit === '%' || (v < 15 && !unit))) v = Math.round((v - 2.15) * 10.929)
  if (m === 'neutrophils' && (/(\/ul|\/µl|\/mm3|cells)/.test(unit) || v > 50)) v = Math.round((v / 1000) * 10) / 10
  if (m === 'temp' && /f/.test(unit)) v = Math.round(((v - 32) * 5) / 9 * 10) / 10
  const [lo, hi] = RANGE[m]
  if (!Number.isFinite(v) || v < lo || v > hi) return
  return [{ measure: m, value: v, shown: String(v), ...(m === 'temp' ? { unit: '°C' } : {}) }]
}

const CONDITIONS: [RegExp, string][] = [
  [/\bpregnan/, 'pregnant'],
  [/\basthma/, 'asthma'],
  [/\bchronic kidney disease\b|\bckd\b|\brenal (impairment|failure)\b/, 'ckd'],
  [/\bheart failure\b|\bhfref\b|\bhfpef\b/, 'heart_failure'],
  [/\b(peptic|gastric|duodenal) ulcer\b/, 'ulcer'],
  [/\bepilep/, 'epilepsy'],
]

export function conditionTag(name: string): string | undefined {
  const n = name.toLowerCase()
  return CONDITIONS.find(([re]) => re.test(n))?.[1]
}

/** Is this document about the patient in the room? A different name, or a different birth date, says no. */
export function whose(r: ReadResult, patient: Patient): { ok: true } | { ok: false; named: string } {
  if (!r.patient_name && !r.patient_dob) return { ok: true }
  const words = (r.patient_name ?? '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(w => w && !/^(mr|mrs|ms|miss|dr|mx)$/.test(w))
  // who on today's list it names, for the lens ("J. Okafor")
  const m = matchPatient({ name: words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || undefined, dob: r.patient_dob ?? undefined, quote: r.patient_name ?? '' }, patients)
  const named = m && m.patient.id !== patient.id ? m.patient.name : r.patient_name ?? `born ${r.patient_dob}`
  if (r.patient_dob && patient.dob && r.patient_dob !== patient.dob) return { ok: false, named }
  if (!words.length) return { ok: true }
  const surname = patient.full.split(/\s+/).slice(1).join(' ').toLowerCase()
  if (words.includes(surname) || words.join(' ').includes(surname) || m?.patient.id === patient.id) return { ok: true }
  return { ok: false, named }
}

export interface DocFacts {
  readings: { vitals: Vital[]; quote: string }[]
  medicines: { drug: Drug; stopped: boolean; quote: string }[]
  allergies: (Allergy & { quote: string })[]
  conditions: { tag: string; quote: string }[]
  /** what the note says was taken from the document */
  lines: string[]
}

/** Every fact in a reading, each with "where it came from" as its quote ("Lab report 27 Nov: INR 5.4"). */
export function factsFrom(r: ReadResult, label: string, today: string): DocFacts {
  const out: DocFacts = { readings: [], medicines: [], allergies: [], conditions: [], lines: [] }
  const from = (q: string) => `${label}: ${q.trim()}`
  const older: string[] = []
  const other: string[] = []
  for (const res of r.results) {
    const printed = `${res.name} ${res.value}${res.value2 !== null && res.value2 !== undefined ? `/${res.value2}` : ''}${res.unit ? ` ${res.unit}` : ''}`
    const vitals = toVitals(res)
    const age = daysOld(res.date ?? r.date, today)
    if (!vitals) other.push(printed)
    // a result from weeks ago is history for the note, not today's reading for the rules
    else if (age !== undefined && age > 14) older.push(`${printed} (${shortDay(res.date ?? r.date)})`)
    else {
      out.readings.push({ vitals, quote: from(res.quote || printed) })
      out.lines.push(...obsOf(vitals))
    }
  }
  const unknown: string[] = []
  for (const m of r.medicines) {
    const found = findDrugs(`${m.name} ${m.dose ?? ''}`.toLowerCase())
    if (!found.length) unknown.push([m.name, m.dose].filter(Boolean).join(' '))
    for (const d of found) {
      if (out.medicines.some(x => x.drug.id === d.id)) continue
      out.medicines.push({ drug: d, stopped: m.status === 'stopped', quote: from(m.quote || m.name) })
      out.lines.push(`${m.status === 'stopped' ? 'Stopped' : m.status === 'new' ? 'Started' : 'Takes'} ${d.label.toLowerCase()}${m.dose ? ` ${m.dose}` : ''}`)
    }
  }
  for (const a of r.allergies) {
    const al = allergyFromTerm(a.term)
    if (!al || out.allergies.some(x => x.allergen === al.allergen)) continue
    out.allergies.push({ ...al, quote: from(a.quote || a.term) })
    out.lines.push(`Allergy: ${al.shown}${a.reaction ? ` (${a.reaction})` : ''}`)
  }
  for (const c of r.conditions) {
    const tag = conditionTag(c.name)
    if (tag && !out.conditions.some(x => x.tag === tag)) out.conditions.push({ tag, quote: from(c.quote || c.name) })
    out.lines.push(`Condition: ${c.name}`)
  }
  if (older.length) out.lines.push(`Older results: ${older.join(', ')}`)
  if (other.length) out.lines.push(`Also printed: ${other.join(', ')}`)
  if (unknown.length) out.lines.push(`Medicines not in Consult's list: ${unknown.join(', ')}`)
  if (r.unreadable) out.lines.push('Mostly unreadable: check the original')
  return out
}
