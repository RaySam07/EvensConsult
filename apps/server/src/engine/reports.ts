// Reports: what the patient's blood tests and scan reports say, and what the doctor might do about it.
// DeepSeek reads and reasons; this file holds the prompts, the plain-rules fallback and the grounding checks.
// Isomorphic: no fs, no network. The model never decides a safety note; its cues are the quietest prompts.
import type { CaseLine, CaseLink, CaseView, CueState, Possibility, ReportCue, ReportFile, ReportInsight, ReportValue } from '../../../../packages/protocol/index'
import { drugs, type Patient } from './rules-data'
import { short } from './extract'

// ---------- prompts ----------

export const READ_SYSTEM = `You read one medical document for a doctor's assistant: a photo, scan or text of a lab result or an imaging report. Copy what is printed; never interpret.
Return one JSON object:
{"kind":"blood|imaging|scan|other","title":"short name, e.g. Full blood count or Chest X-ray report","date":"YYYY-MM-DD printed on the report, or null","nameOnReport":"patient name as printed, or null","ageOnReport":"age in years as printed, or null","sexOnReport":"M|F as printed, or null","values":[{"panel":"the section heading the row sits under as printed, e.g. Lipid profile, or null","name":"as printed","value":"as printed","unit":"or null","range":"reference range as printed, or null","flag":"high|low|critical|normal or null"}],"impression":"imaging only: the findings and impression sentences copied word for word, else null"}
Rules:
- One entry per result row, exactly as printed, in the order printed. Leave out any row you cannot read with certainty; never guess a digit.
- Results only: skip method notes, interpretation tables, comments and footers.
- range: when several bands are printed (deficient, insufficient, sufficient; non-diabetic, prediabetic, diabetic), give only the normal or sufficient band, as printed, e.g. 30-100.
- flag: high or low when the report marks it (H, L, *, arrows, bold) or the value sits outside the printed range; critical only when the report says critical or panic; normal when inside the range.
- If the picture is the scan itself (an X-ray, CT, MRI or ultrasound image) with no written report, return kind "scan", empty values and null impression. Do not describe or interpret the image.
- JSON only, no commentary.`

export const REASON_SYSTEM = `You are the clinical reasoning layer of Even Consult, a doctor's assistant on smart glasses. The doctor is about to see this patient. You get the record (age, medicines, allergies, why they booked) and the reports the patient sent.
Think like a careful senior physician who is a partner to this doctor, not a textbook. The doctor knows medicine; they have not read these reports and will be talking, not reading. Tell them what this combination of values means for this patient that no single value shows: connect the results to each other, to the medicines and to the reason for the visit; build a short differential that includes the dangerous thing to rule out; and describe the likely course honestly and kindly.
Return one JSON object:
{"headline":"two or three key findings for the glasses, joined by ' · ', numbers as printed, e.g. RUL nodule · Na 129 · Ca 2.71",
"findings":["one short sentence each: one abnormal result and what it means, citing the value as printed"],
"possibilities":[{"condition":"name","likelihood":"likely|possible|rule out","why":"one sentence citing the values it rests on","ask":"optional question for the patient","check":"optional exam or test"}],
"links":["one short sentence: how a result relates to a recorded medicine, allergy or the reason for the visit"],
"outlook":"two sentences a doctor could say to a worried patient: honest about uncertainty, warm, no false reassurance, no percentages unless a report prints them",
"cues":[{"words":["1-3 word phrases the patient might say, lower case"],"verb":"Ask|Check","text":"the patient's symptom in one to three words · the value it ties to, e.g. Thirst · Ca 2.71 high","why":"one short sentence citing the report","source":"short report name and date, e.g. X-ray 20 Nov","resolve":["single keywords the doctor says when asking about it or acting on it, e.g. weight, blood, calcium, ct"],"tests":"the condition, named exactly as in possibilities, that the patient's answer makes more or less likely"}]}
Rules:
- Keep every string short, but never count characters or letters: the app trims each line to fit the lens. Spend your thinking on the medicine, then answer.
- 2 to 5 possibilities, most important first. Skip the obvious: never a line any doctor would say without the reports.
- Weigh by the values: a mildly abnormal value in an otherwise normal report gets one plain line, not a differential of rare diseases. Normal values that matter (they rule something out) may be cited.
- Group values that share one cause into one possibility and cite them all (raised fasting sugar and HbA1c, high triglycerides, low HDL, raised ALT and urate together are one picture: insulin resistance with a fatty liver). Never a possibility that only renames one out-of-range value (hyperuricaemia for a high uric acid, eosinophilia for high eosinophils): fold it into the picture it belongs to, or leave it to findings.
- When patient.reason is "Their own report", there is no booking: patient.age and patient.sex come from the report, and the reason must never appear as a cue or a finding.
- 3 to 8 cues. A cue is a connection a talking doctor who has not read these reports would miss: when the patient mentions a symptom, the lens shows the specific value or finding it ties to. Never a generic question (smoking? weight loss? anaemia?), never what a report already recommends, never the reason for the visit.
- Map the symptoms: for each out-of-range or borderline value, think which complaints a patient might bring up that it can cause or worsen (low vitamin D: tired, aching bones, muscle cramps, hair thinning; high calcium: thirst, passing urine at night, constipation; low ferritin: tired, hair falling out, breathless on stairs), and make a cue for each one that is real. The patient may come in about any of them.
- A cue's symptom must be a recognised effect of that value at the level printed: thirst fits a calcium well above range, not a fasting sugar just above it. If no symptom truly fits, fewer cues.
- Cue words are the everyday words a patient uses (tired, thirsty, lost weight, back ache, coughing blood, sweats at night), not medical terms. Do not use the reason for the visit itself as a cue word: it is said in the first minute.
- Use only numbers printed in the reports or the record. Name only medicines on the record. Never invent a result, a dose or a new prescription.
- These are suggestions for the doctor, never a diagnosis and never instructions to the patient.
- If nothing is abnormal, say so: headline "Reports normal", no possibilities, no cues.
- Plain words, no markdown. JSON only.`

// ---------- values ----------

const ABBREV: [RegExp, string][] = [
  [/^(sodium|na\+?)$/i, 'Na'],
  [/^(potassium|k\+?)$/i, 'K'],
  [/^(adjusted |corrected )?calcium( \(adjusted\)| \(corrected\))?$/i, 'Ca'],
  [/^(ha?emoglobin|hb|hgb)$/i, 'Hb'],
  [/^(c-? ?reactive protein|crp)$/i, 'CRP'],
  [/^(alkaline phosphatase|alp)$/i, 'ALP'],
  [/^(alanine (amino)?transaminase|alt)$/i, 'ALT'],
  [/^(white (blood )?cell( count)?|wbc|wcc)$/i, 'WBC'],
  [/^(platelets?|plt)$/i, 'Plt'],
  [/^(creatinine|creat)$/i, 'Creat'],
  [/^(egfr|estimated gfr)$/i, 'eGFR'],
  [/^(ferritin)$/i, 'Ferritin'],
  [/^(hba1c|glycated ha?emoglobin)$/i, 'HbA1c'],
  [/^(tsh|thyroid stimulating hormone)$/i, 'TSH'],
  [/^(inr)$/i, 'INR'],
  [/^(troponin( [it])?|hs-?troponin)$/i, 'Trop'],
  [/^(d-?dimer)$/i, 'D-dimer'],
]

export function abbrev(name: string) {
  const n = name.trim()
  return ABBREV.find(([re]) => re.test(n))?.[1] ?? n
}

const num = (s: string | undefined) => {
  const m = s?.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : NaN
}

/** high / low / normal from the printed range, when the report did not mark it. */
export function flagFor(v: ReportValue): ReportValue['flag'] {
  if (v.flag) return v.flag
  const x = num(v.value)
  const r = v.range?.replace(/,/g, '').replace(/[–—]/g, '-').trim()
  if (Number.isNaN(x) || !r) return
  const between = r.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/)
  if (between) return x < Number(between[1]) ? 'low' : x > Number(between[2]) ? 'high' : 'normal'
  const below = r.match(/^(?:<|≤|<=|up to)\s*(\d+(?:\.\d+)?)/i)
  if (below) return x > Number(below[1]) ? 'high' : 'normal'
  const above = r.match(/^(?:>|≥|>=)\s*(\d+(?:\.\d+)?)/)
  if (above) return x < Number(above[1]) ? 'low' : 'normal'
}

/** Cut at a word, never mid-word: "…adenocarcinoma, sm" reads broken. */
const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:(–-]+$/, '')}…`)

/** One line of model text, whitespace tidied. Some providers drop the space before a number ("at2.71"): put it back. */
const clean = (s: unknown, max = 200) =>
  typeof s === 'string' ? cut(s.replace(/\s+/g, ' ').replace(/\b(a|an|at|of|for|is|to|by|and|with|from|was|than|about)(?=\d)/gi, '$1 ').trim(), max) : ''

/** A condition's name without its examples: "Primary lung cancer (e.g., squamous cell, …)" → "Primary lung cancer". */
const conditionName = (s: unknown) => clean(typeof s === 'string' ? s.replace(/\s*\((?:e\.g\.|eg|i\.e\.|such as)[^)]*\)?/gi, '') : s, 70)

const LAB_ACRONYMS = /\b(hba1c|tsh|ldl|hdl|vldl|crp|esr|alt|ast|ggt|alp|t3|t4|ft3|ft4|egfr|bun|psa|rbc|wbc|mcv|mch|mchc|rdw|mpv|cbc|fbc)\b/g

/** A printed section heading in plain case: "LIPID PROFILE" → "Lipid profile". */
function panelName(s: unknown) {
  const t = clean(s, 40).replace(/[\s:–-]+$/, '').trim()
  if (!t || /^null$/i.test(t)) return undefined
  if (t !== t.toUpperCase()) return t
  return (t.charAt(0) + t.slice(1).toLowerCase()).replace(LAB_ACRONYMS, w => w.toUpperCase())
}
const ageOf = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').match(/\d{1,3}/)?.[0])
  return Number.isFinite(n) && n > 0 && n < 120 ? n : undefined
}
const sexOf = (v: unknown) => {
  const s = String(v ?? '').trim().toLowerCase()
  return /^(m|male)$/.test(s) ? ('M' as const) : /^(f|female)$/.test(s) ? ('F' as const) : undefined
}

/** Coerces a reader reply into report fields. Anything missing or odd is dropped, never invented. */
export function coerceRead(raw: Record<string, unknown>): Pick<ReportFile, 'kind' | 'title' | 'date' | 'nameOnReport' | 'ageOnReport' | 'sexOnReport' | 'values' | 'impression'> {
  const kind = (['blood', 'imaging', 'scan', 'other'] as const).find(k => k === raw.kind) ?? 'other'
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : undefined
  const values: ReportValue[] = (Array.isArray(raw.values) ? raw.values : [])
    .map((v: Record<string, unknown>) => ({
      name: clean(v?.name, 60),
      value: clean(typeof v?.value === 'number' ? String(v.value) : v?.value, 24),
      unit: clean(v?.unit, 20) || undefined,
      range: clean(v?.range, 30) || undefined,
      flag: (['high', 'low', 'critical', 'normal'] as const).find(f => f === v?.flag),
      panel: panelName(v?.panel),
    }))
    .filter(v => v.name && v.value)
    .slice(0, 120)
    .map(v => ({ ...v, flag: flagFor(v) }))
  return {
    kind,
    title: clean(raw.title, 60) || (kind === 'blood' ? 'Blood test' : kind === 'imaging' ? 'Imaging report' : kind === 'scan' ? 'Scan image' : 'Report'),
    date,
    nameOnReport: clean(raw.nameOnReport, 60) || undefined,
    ageOnReport: ageOf(raw.ageOnReport),
    sexOnReport: sexOf(raw.sexOnReport),
    values: kind === 'scan' ? [] : values,
    impression: kind === 'imaging' ? clean(raw.impression, 1200) || undefined : undefined,
  }
}

/** Typed or PDF text of a lab report, read without a model: "Sodium 129 mmol/L 135-145 L". */
export function parseReportText(text: string): Pick<ReportFile, 'kind' | 'title' | 'values' | 'impression' | 'date'> {
  const values: ReportValue[] = []
  const row = /^\s*([A-Za-z][A-Za-z0-9 ()\-+/]{0,40}?)\s*[:\s]\s*(-?\d+(?:\.\d+)?)\s*([A-Za-zµ%/0-9^.³×]+(?:\/[A-Za-z0-9]+)?)?\s*(?:\(?\s*((?:<|>|≤|≥)?\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*\)?)?(?:\s+(H|L|HIGH|LOW|\*))?\s*$/i
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(row)
    if (!m || /^(date|page|age|dob|id|ref|tel|phone)$/i.test(m[1].trim())) continue
    const flag = m[5] ? (/^(h|high|\*)$/i.test(m[5]) ? 'high' : 'low') : undefined
    const v: ReportValue = { name: m[1].trim(), value: m[2], unit: m[3] || undefined, range: m[4]?.replace(/\s+/g, '') || undefined, flag }
    values.push({ ...v, flag: flagFor(v) })
  }
  const impression = text.match(/(?:impression|conclusion|findings)\s*[:\-]\s*([\s\S]{10,800})/i)?.[1]?.replace(/\s+/g, ' ').trim()
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/)
  const imaging = !values.length && !!impression
  return {
    kind: values.length ? 'blood' : imaging ? 'imaging' : 'other',
    title: values.length ? 'Blood test' : imaging ? 'Imaging report' : 'Report',
    values,
    impression: imaging ? impression : undefined,
    date: iso ? iso[0] : undefined,
  }
}

export function nameMatches(onReport: string | undefined, patient: Patient): boolean | undefined {
  // A walk-in has no booking to check against: the report is theirs by bringing it.
  if (!onReport || patient.walkIn) return
  const words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 2)
  const surname = words(patient.name).at(-1)
  return !!surname && words(onReport).includes(surname)
}

// ---------- reasoning input and the rules fallback ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const shortDay = (iso?: string) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''}`.trim() : '')

/** What DeepSeek is told. No name, no email, no ids: age, the booking reason, medicines, allergies and the reports. */
export function reasoningInput(patient: Patient, files: ReportFile[], today: string) {
  return {
    today,
    patient: {
      age: patient.age || usable(files).find(f => f.ageOnReport)?.ageOnReport || null,
      ...(patient.walkIn ? { sex: usable(files).find(f => f.sexOnReport)?.sexOnReport ?? null } : {}),
      reason: patient.walkIn ? 'Their own report' : patient.reason,
      medicines: patient.medicines.map(m => m.text),
      allergies: patient.allergies,
    },
    reports: usable(files).map(f => ({
      title: f.title,
      kind: f.kind,
      date: f.date ?? null,
      values: f.values.map(v => ({ ...(v.panel ? { panel: v.panel } : {}), name: v.name, value: v.value, unit: v.unit ?? null, range: v.range ?? null, flag: v.flag ?? null })),
      impression: f.impression ?? null,
    })),
  }
}

/** Only reports that were read and carry this patient's name (or no name at all). */
export const usable = (files: ReportFile[]) => files.filter(f => f.status === 'read' && f.nameMatches !== false)

const abnormal = (f: ReportFile) => f.values.filter(v => v.flag === 'high' || v.flag === 'low' || v.flag === 'critical')

/** Without a model: the abnormal values, plainly, and no differential. */
export function rulesInsight(files: ReportFile[], at = new Date().toISOString()): ReportInsight | undefined {
  const read = usable(files)
  if (!read.length) return
  const off = read.flatMap(f => abnormal(f).map(v => ({ f, v }))).sort((a, b) => deviation(b.v) - deviation(a.v))
  const imaging = read.find(f => f.impression)
  const parts = off.map(({ v }) => `${abbrev(v.name)} ${v.value} ${v.flag === 'critical' ? 'crit' : v.flag}`)
  const headline = parts.length ? fitLine(parts, 30) : imaging ? short(impressionLine(imaging.impression!), 30) : 'Reports normal'
  return {
    by: 'rules',
    headline,
    findings: [
      ...off.map(({ f, v }) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ''} is ${v.flag}${v.range ? ` (range ${v.range})` : ''} · ${f.title}${f.date ? ` ${shortDay(f.date)}` : ''}`),
      ...read.filter(f => f.impression).map(f => `${f.title}: ${short(f.impression!, 160)}`),
    ],
    possibilities: [],
    links: [],
    cues: [],
    rejected: [],
    at,
  }
}

/** How far outside its range a value sits, as a share of the range: the furthest leads the headline. */
export function deviation(v: ReportValue) {
  if (v.flag === 'critical') return 99
  const x = num(v.value)
  const r = v.range?.replace(/,/g, '').replace(/[–—]/g, '-').trim() ?? ''
  const between = r.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/)
  if (between && !Number.isNaN(x)) {
    const lo = Number(between[1])
    const hi = Number(between[2])
    const width = Math.max(hi - lo, 1e-9)
    return x < lo ? (lo - x) / width : x > hi ? (x - hi) / width : 0
  }
  const bound = num(r)
  return !Number.isNaN(x) && !Number.isNaN(bound) && bound ? Math.abs(x - bound) / Math.abs(bound) : 0.01
}

/**
 * The impression sentence of an imaging report. Without an "Impression:" label, the shortest sentence that names a
 * finding (not a "No effusion" line), else the first sentence. Decimals like 2.1 do not end a sentence.
 */
export function impressionLine(text: string) {
  const labelled = text.match(/impression\s*[:\-]\s*(.+)/i)?.[1]
  const sentences = (labelled ?? text).split(/(?<!\d)\.(?!\d)|;/).map(x => x.trim()).filter(Boolean)
  if (labelled || !sentences.length) return sentences[0] ?? ''
  const findings = sentences.filter(x => IMAGING_NOUNS.test(x) && !/^no\b/i.test(x)).sort((a, b) => a.length - b.length)
  return findings[0] ?? sentences[0]
}

function fitLine(parts: string[], max: number) {
  let line = ''
  for (const p of parts) {
    const next = line ? `${line} · ${p}` : p
    if (next.length > max) break
    line = next
  }
  return line || short(parts[0], max)
}

// ---------- grounding: the model's words must rest on the reports and the record ----------

const KNOWN_MEDICINES = [...new Set(drugs.flatMap(d => [d.label, ...d.names]).map(x => x.toLowerCase()))].filter(n => n.length > 3)

const numbersIn = (s: string): string[] => s.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []

export function groundingSets(patient: Patient, files: ReportFile[]) {
  const text = [
    String(patient.age),
    ...patient.medicines.map(m => m.text),
    // a walk-in's age is the one printed on the report; "25-OH vitamin D" carries its 25 in the name
    ...usable(files).flatMap(f => [f.date ?? '', shortDay(f.date), f.impression ?? '', String(f.ageOnReport ?? ''), ...f.values.flatMap(v => [v.name, v.value, v.range ?? '', v.unit ?? ''])]),
  ].join(' ')
  const numbers = new Set(numbersIn(text).flatMap(n => [n, String(Number(n))]))
  const lower = text.toLowerCase()
  const medicines = new Set(KNOWN_MEDICINES.filter(m => patient.medicines.some(x => x.text.toLowerCase().includes(m) || x.drug === m) || lower.includes(m)))
  return { numbers, medicines }
}

/** The reason a sentence is refused, or undefined when it is grounded. */
export function ungrounded(sentence: string, sets: ReturnType<typeof groundingSets>): string | undefined {
  for (const n of numbersIn(sentence)) {
    const small = Number.isInteger(Number(n)) && Number(n) <= 12
    if (!small && !sets.numbers.has(n) && !sets.numbers.has(String(Number(n)))) return `number ${n} is not in the reports`
  }
  const lower = sentence.toLowerCase()
  for (const m of KNOWN_MEDICINES) {
    if (new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower) && !sets.medicines.has(m)) return `${m} is not on the record`
  }
}

const phrase = (s: unknown) => clean(s, 40).toLowerCase().replace(/[^a-z0-9 '-]/g, '').trim()

/**
 * The possibility a cue bears on: the one the model named, matched loosely; else the first possibility
 * that rests on the same printed number as the cue ("Bone pain? Ca 2.71" bears on whatever cites 2.71).
 */
function testsFor(named: unknown, cueText: string, possibilities: Possibility[]): string | undefined {
  const want = typeof named === 'string' ? named.toLowerCase().replace(/\s*\(.*$/, '').trim() : ''
  if (want) {
    const hit = possibilities.find(p => p.condition.toLowerCase() === want) ?? possibilities.find(p => p.condition.toLowerCase().includes(want) || want.includes(p.condition.toLowerCase()))
    if (hit) return hit.condition
  }
  const nums = numbersIn(cueText).filter(n => !(Number.isInteger(Number(n)) && Number(n) <= 12))
  let best: { p: Possibility; shared: number } | undefined
  for (const p of possibilities) {
    const shared = nums.filter(n => numbersIn(p.why).includes(n)).length
    if (shared && shared > (best?.shared ?? 0)) best = { p, shared }
  }
  return best?.p.condition
}

/** Keeps only what the reports and record support, fitted to the lens. Everything refused is listed. */
export function groundInsight(raw: Record<string, unknown>, patient: Patient, files: ReportFile[], model: string, at = new Date().toISOString()): ReportInsight {
  const sets = groundingSets(patient, files)
  const rejected: string[] = []
  const keep = (s: string) => {
    const why = s && ungrounded(s, sets)
    if (why) rejected.push(`${short(s, 80)} (${why})`)
    return !!s && !why
  }
  const list = (v: unknown, max: number, n: number) => (Array.isArray(v) ? v : []).map(x => clean(x, max)).filter(keep).slice(0, n)

  const possibilities: Possibility[] = (Array.isArray(raw.possibilities) ? raw.possibilities : [])
    .map((p: Record<string, unknown>) => ({
      condition: conditionName(p?.condition),
      likelihood: (['likely', 'possible', 'rule out'] as const).find(l => l === p?.likelihood) ?? 'possible',
      why: clean(p?.why, 220),
      ask: clean(p?.ask, 160) || undefined,
      check: clean(p?.check, 160) || undefined,
    }))
    .filter(p => p.condition && p.why && keep(`${p.condition}. ${p.why}`))
    .map(p => ({ ...p, ask: p.ask && keep(p.ask) ? p.ask : undefined, check: p.check && keep(p.check) ? p.check : undefined }))
    .slice(0, 5)

  const cues: ReportCue[] = (Array.isArray(raw.cues) ? raw.cues : [])
    .map((c: Record<string, unknown>, i: number) => ({
      id: `cue${i + 1}`,
      words: (Array.isArray(c?.words) ? c.words : []).map(phrase).filter(w => w.length > 2 && w.split(' ').length <= 3).slice(0, 8),
      verb: c?.verb === 'Check' ? ('Check' as const) : ('Ask' as const),
      text: clean(c?.text, 80),
      why: clean(c?.why, 160),
      source: short(clean(c?.source, 30) || 'Reports', 20),
      resolve: (Array.isArray(c?.resolve) ? c.resolve : []).map(phrase).filter(w => w.length > 2 && w.split(' ').length <= 2).slice(0, 8),
      tests: testsFor(c?.tests, `${clean(c?.text, 60)} ${clean(c?.why, 160)}`, possibilities),
    }))
    // Done once the doctor says one of its keywords; with none usable, the words of its own lens line.
    .map(c => ({ ...c, resolve: c.resolve.length ? c.resolve : [...new Set(phrase(c.text).split(' ').filter(w => w.length > 3 && !/\d/.test(w)))] }))
    // A bare question ("Weight loss?") is what any doctor would ask; the lens line carries the value it ties to.
    .map(c => ({ ...c, text: clean(anchored(c.text, c.why, patient, files, c.words), 34) }))
    .filter(c => c.words.length && c.text && c.why && keep(`${c.text}. ${c.why}`))
    .slice(0, 8)

  const headline = clean(raw.headline, 60)
  const outlook = clean(raw.outlook, 500)
  const fallback = rulesInsight(files, at)
  return {
    by: 'deepseek',
    model,
    headline: headline && keep(headline) ? fitLine(headline.split(/\s*·\s*/), 30) : fallback?.headline ?? 'Reports read',
    findings: list(raw.findings, 160, 8),
    possibilities,
    links: list(raw.links, 180, 5),
    outlook: outlook && keep(outlook) ? outlook : undefined,
    cues,
    rejected,
    at,
  }
}

// ---------- cues on the lens ----------

export interface CueUtterance {
  speaker: 'doctor' | 'patient'
  text: string
  at: number
}

const NEGATION = /\b(no|not|never|without|none|denies|haven't|hasn't|didn't|don't)\b(?:\W+\w+){0,2}\W*$/i

/** The first patient sentence that says one of the cue's words, unless it is denied ("no weight loss"). */
export function cueHit(cue: ReportCue, said: CueUtterance[]): { quote: string; at: number } | undefined {
  for (const u of said) {
    if (u.speaker !== 'patient') continue
    const tokens = u.text.toLowerCase().replace(/[^a-z0-9' -]/g, ' ').split(/[\s-]+/).filter(Boolean)
    for (const w of cue.words) {
      const i = phraseAt(tokens, w.split(' '))
      if (i < 0) continue
      if (NEGATION.test(tokens.slice(0, i).join(' ') + ' ')) continue
      return { quote: u.text, at: u.at }
    }
  }
}

/**
 * A cue is handled once the doctor says one of its keywords, asking included: "How much weight, roughly?" is the
 * Ask being done. Also when the doctor raised it just before the patient said it, so the lens never repeats them.
 */
const RAISED_BEFORE_S = 20
export function handledByDoctor(resolve: string[], at: number, said: CueUtterance[]) {
  return said.some(u => {
    if (u.speaker !== 'doctor' || u.at < at - RAISED_BEFORE_S) return false
    const tokens = u.text.toLowerCase().replace(/[^a-z0-9' -]/g, ' ').split(/[\s-]+/).filter(Boolean)
    return resolve.some(k => phraseAt(tokens, k.split(' ')) >= 0)
  })
}

/** Light stemming, so "sweating" meets "sweats" and "coughed" meets "coughing". */
const stem = (w: string) => (w.length > 3 ? w.replace(/(ing|ed|es|s)$/, '').replace(/e$/, '') : w)

/**
 * Where a cue phrase is said: its words close together in any order ("lost some weight" for "lost weight",
 * "an ache in my lower back" for "back ache"). The index of the first matched word, or -1.
 */
function phraseAt(tokens: string[], words: string[]) {
  const want = words.map(stem)
  for (let i = 0; i < tokens.length; i++) {
    if (!want.includes(stem(tokens[i]))) continue
    const span = tokens.slice(i, i + want.length + 4).map(stem)
    if (want.every(w => span.includes(w))) return i
  }
  return -1
}

export interface CueCandidate {
  id: string
  verb: 'Ask' | 'Check'
  text: string
  basis: { heard: string; at: number; risk: string; source: string; record?: string }
  createdAt: number
  resolve: string[]
}

/** Cues the patient has now triggered. The session ranks them below every rule-based prompt. */
export function cueCandidates(insight: ReportInsight | undefined, said: CueUtterance[]): CueCandidate[] {
  if (!insight) return []
  return insight.cues.flatMap(cue => {
    const hit = cueHit(cue, said)
    if (!hit || handledByDoctor(cue.resolve, hit.at, said)) return []
    return [{
      id: `report-${cue.id}`,
      verb: cue.verb,
      text: cue.text,
      basis: { heard: hit.quote, at: hit.at, risk: `${cue.why}${cue.tests ? ` Bears on: ${cue.tests}.` : ''}`, source: `${insight.by === 'deepseek' ? (insight.model?.startsWith('claude') ? 'Claude' : 'DeepSeek') : 'Rules'} · ${cue.source}`, record: insight.headline },
      createdAt: hit.at,
      resolve: cue.resolve,
    }]
  })
}

// ---------- the case: every possibility tied to the evidence it rests on ----------

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const IMAGING_NOUNS = /\b(nodule|opacity|mass|lesion|shadow|effusion|consolidation|fracture|pneumothorax|cardiomegaly|collapse|infiltrate)\b/i

/** A cue's lens line with its anchor: "Weight loss?" becomes "Weight loss · Ca 2.71 high", the value kept whole. */
function anchored(lens: string, why: string, patient: Patient, files: ReportFile[], said: string[] = []) {
  if (!lens) return lens
  if (/\d/.test(lens)) {
    // already anchored; too long for the lens, it keeps the first symptom and the whole value:
    // "Thirst or constipation? Ca 2.71 high" becomes "Thirst · Ca 2.71 high", never "Thirst or constipation · Ca 2.71…"
    if (lens.length <= 34) return lens
    const m = lens.match(/^(.*?)(?:\?|\s·\s)\s*(.*\d.*)$/)
    if (!m) return lens
    const symptom = m[1].split(/\s+(?:or|and|with)\s+/i)[0].replace(/[?.!,]+$/, '').trim()
    const value = m[2].replace(/^[·\s]+/, '').trim()
    // two values do not fit: keep the first one whole ("ALP 160 high with Ca 2.71" keeps "ALP 160 high")
    const first = value.split(/\s+(?:with|and|plus)\s+|,\s*/i)[0].trim()
    for (const v of [value, first]) if (`${symptom} · ${v}`.length <= 34) return `${symptom} · ${v}`
    // still too long: the patient's own words for it ("Loose motions"), else the symptom gives up its last words
    const own = said.map(w => w.charAt(0).toUpperCase() + w.slice(1)).find(w => `${w} · ${first}`.length <= 34)
    if (own) return `${own} · ${first}`
    let head = ''
    for (const w of symptom.split(/\s+/)) {
      const next = head ? `${head} ${w}` : w
      if (`${next} · ${first}`.length > 34) break
      head = next
    }
    head = head.replace(/\s+(and|or|with|of|in|to|the|a|at|on|for)$/i, '')
    return head ? `${head} · ${first}` : lens
  }
  const link = evidenceFor(why, patient, files).find(l => l.kind === 'report' && /\d/.test(l.text))
  if (!link) return lens
  const room = 34 - link.text.length - 3
  // "Coughing blood? Night sweats?" is two questions: the lens keeps the first, then the value
  const first = lens.split('?')[0].replace(/[?.!]+$/, '').trim()
  const words = (first.length + link.text.length + 3 > 34 ? first.split(/\s+(?:or|and|with)\s+/i)[0] : first).split(' ')
  let head = ''
  for (const w of words) {
    const next = head ? `${head} ${w}` : w
    if (next.length > room) break
    head = next
  }
  // never end the symptom on a dangling "and" or "or": "Thirst and · Ca 2.71" reads broken
  const tidy = head.replace(/[?.!,]+$/, '').replace(/\s+(and|or|with|of|in|to|the|a)$/i, '').replace(/[?.!,]+$/, '')
  return tidy ? `${tidy} · ${link.text}` : lens
}

/** "Bloods", "X-ray", "CT" or the report's own title: how a report is named next to a value. */
export function reportLabel(f: ReportFile) {
  if (f.kind === 'blood') return 'Bloods'
  if (/x-?ray|radiograph/i.test(f.title)) return 'X-ray'
  if (/\bct\b/i.test(f.title)) return 'CT'
  if (/\bmri\b/i.test(f.title)) return 'MRI'
  if (/ultrasound|\bus\b/i.test(f.title)) return 'Ultrasound'
  return short(f.title, 20)
}

const flagWord = (v: ReportValue) => (v.flag === 'high' ? ' high' : v.flag === 'low' ? ' low' : v.flag === 'critical' ? ' critical' : '')

/**
 * The report values, imaging findings and record entries a sentence rests on. Precise on purpose: a value links when
 * its printed number is cited (small numbers only beside the value's name), or, when out of range, when it is named.
 */
export function evidenceFor(sentence: string, patient: Patient, files: ReportFile[]): CaseLink[] {
  const lower = sentence.toLowerCase()
  const nums = new Set(numbersIn(sentence).flatMap(n => [n, String(Number(n))]))
  const links: CaseLink[] = []
  for (const f of usable(files)) {
    const source = `${reportLabel(f)} ${shortDay(f.date)}`.trim()
    for (const v of f.values) {
      const n = v.value.replace(/,/g, '').trim()
      const words = [abbrev(v.name), v.name, v.name.split(' ').at(-1) ?? ''].filter(w => w.length > 1).map(w => w.toLowerCase())
      const named = words.some(w => new RegExp(`\\b${escapeRe(w)}\\b`, 'i').test(lower))
      const small = Number.isInteger(Number(n)) && Number(n) <= 12
      const off = v.flag === 'high' || v.flag === 'low' || v.flag === 'critical'
      if ((nums.has(n) && (!small || named)) || (off && named)) links.push({ kind: 'report', text: `${abbrev(v.name)} ${v.value}${flagWord(v)}`, source })
    }
    if (f.impression) {
      const shared = (lower.match(IMAGING_NOUNS)?.[1] ?? '') && f.impression.toLowerCase().includes(lower.match(IMAGING_NOUNS)![1])
      const cited = numbersIn(f.impression).some(n => !(Number.isInteger(Number(n)) && Number(n) <= 12) && nums.has(n))
      if (shared || cited) links.push({ kind: 'report', text: short(impressionLine(f.impression), 48), source })
    }
  }
  for (const m of patient.medicines) {
    const name = m.text.split(/\s+/)[0].toLowerCase()
    if (name.length > 3 && new RegExp(`\\b${escapeRe(name)}`, 'i').test(lower)) links.push({ kind: 'record', text: m.text, source: 'Record' })
  }
  const reason = patient.reason.split(/[\s,]+/)[0].toLowerCase()
  if (reason.length > 3 && new RegExp(`\\b${escapeRe(reason)}`, 'i').test(lower)) links.push({ kind: 'record', text: `Booked for ${patient.reason.toLowerCase()}`, source: 'Record' })
  const seen = new Set<string>()
  return links.filter(l => !seen.has(l.text) && !!seen.add(l.text))
}

/**
 * The case as it stands now: each possibility with the report values and record it rests on, plus what the patient
 * has said in this visit that bears on it. Recomputed on every sentence; no model call, so it is instant.
 */
export function correlate(insight: ReportInsight, patient: Patient, files: ReportFile[], said: CueUtterance[], handled: Set<string> = new Set()): CaseView {
  const cues: CueState[] = insight.cues.map(c => {
    const hit = cueHit(c, said)
    const asked = hit && (handledByDoctor(c.resolve, hit.at, said) || handled.has(`report-${c.id}`))
    return { id: c.id, verb: c.verb, text: c.text, words: c.words, tests: c.tests, state: !hit ? 'waiting' : asked ? 'asked' : 'heard', quote: hit?.quote, at: hit?.at }
  })
  const lines: CaseLine[] = insight.possibilities.map(p => {
    const spoken = cues.filter(c => c.tests === p.condition && c.state !== 'waiting' && c.quote)
    const saidLinks: CaseLink[] = spoken.map(c => ({ kind: 'said', text: short(c.quote!.replace(/[.?!]+$/, ''), 70), source: `Patient ${mmss(c.at ?? 0)}` }))
    const seen = new Set<string>()
    return { ...p, links: [...evidenceFor(`${p.condition}. ${p.why}`, patient, files), ...saidLinks.filter(l => !seen.has(l.text) && !!seen.add(l.text))], heard: spoken.length }
  })
  return { lines, cues }
}

/** One line per report for the note's Objective: out-of-range values first, or the imaging impression. */
export function reportSummary(f: ReportFile) {
  const label = `${reportLabel(f)} ${shortDay(f.date)}`.trim()
  if (f.impression) return `${label}: ${impressionLine(f.impression)}`
  const off = f.values.filter(v => v.flag === 'high' || v.flag === 'low' || v.flag === 'critical').sort((a, b) => deviation(b) - deviation(a))
  if (!off.length) return `${label}: all values in range`
  return `${label}: ${off.map(v => `${abbrev(v.name)} ${v.value}${v.flag === 'high' ? ' H' : v.flag === 'low' ? ' L' : ' !!'}`).join(', ')}`
}

/** The case for the note: Assessment in one sentence, and the trail of evidence behind each possibility. */
export function caseForNote(view: CaseView | undefined) {
  if (!view?.lines.length) return undefined
  const top = view.lines.slice(0, 4)
  // lower-case "Lung cancer" inside the sentence, but keep acronyms like "SIADH" and "COPD"
  const name = (c: string) => (/^[A-Z][a-z]/.test(c) ? c.charAt(0).toLowerCase() + c.slice(1) : c)
  const assessment = `Consult's reading, for the doctor to confirm: ${top.map(l => `${name(l.condition)} (${l.likelihood})`).join('; ')}.`
  const trail = top.map(l => `${l.condition} (${l.likelihood}): ${l.links.map(k => (k.kind === 'said' ? `said “${k.text}” (${k.source.replace('Patient ', '')})` : `${k.text} (${k.source})`)).join('; ') || l.why}`)
  return { assessment, trail }
}
