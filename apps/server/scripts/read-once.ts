// One live read, to check the document reader end to end.
// Usage: node --import tsx scripts/read-once.ts <file> [kind]
// Reads with DeepSeek (OPENROUTER_API_KEY in .local/.env) or Claude (ANTHROPIC_API_KEY or `ant auth login`).
// Costs about $0.001 with DeepSeek ($0.04 with Claude) for a page or photo. Prints what was read, how it compares with the
// hand-written expected reading (eval/documents/<file>.read.json, if there is one), the lead it raises
// for the patient it names, and what the read really cost.
import '../src/env'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import type { DocKind } from '../../../packages/protocol/index'
import { estimate, mockReading, readDocument, type ReadResult } from '../src/reader/read'
import { measureOf } from '../src/reader/ingest'
import { matchPatient } from '../src/engine/identity'
import { patients } from '../src/engine/rules'
import { Session } from '../src/session'

const file = process.argv[2]
if (!file) {
  console.log('usage: node --import tsx scripts/read-once.ts <file> [lab_report|letter|medicine_box|medicine_list|other]')
  process.exitCode = 1
} else main().then(code => (process.exitCode = code))

async function main(): Promise<number> {
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' }[extname(file).toLowerCase()] ?? 'application/octet-stream'
const upload = { name: basename(file), mime, bytes: readFileSync(file), kind: process.argv[3] as DocKind | undefined }
const e = estimate(upload)
console.log(`${upload.name} · estimate ~$${e.usd.toFixed(3)} (${e.inputTokens} input tokens, ~${e.outputTokens} output)`)

const t0 = Date.now()
const out = await readDocument(upload, { mode: 'on' })
console.log(`status: ${out.status} · ${((Date.now() - t0) / 1000).toFixed(1)} s`)
if (out.status !== 'read') {
  console.log('error' in out ? out.error : 'clinical photo: attached, not read')
  return out.status === 'photo' ? 0 : 1
}
const r = out.read
console.log(`cost: $${out.usd.toFixed(4)} (from the API's usage)\n`)
console.log(`kind ${r.kind} · patient ${r.patient_name ?? '-'} · born ${r.patient_dob ?? '-'} · dated ${r.date ?? '-'}${r.unreadable ? ' · MOSTLY UNREADABLE' : ''}`)
for (const x of r.results) console.log(`  result     ${x.name} ${x.value}${x.value2 !== null ? `/${x.value2}` : ''} ${x.unit ?? ''}${x.date ? ` (${x.date})` : ''}  "${x.quote}"`)
for (const m of r.medicines) console.log(`  medicine   ${m.name} ${m.dose ?? ''} ${m.frequency ?? ''}${m.status ? ` [${m.status}]` : ''}  "${m.quote}"`)
for (const a of r.allergies) console.log(`  allergy    ${a.term}${a.reaction ? ` (${a.reaction})` : ''}  "${a.quote}"`)
for (const c of r.conditions) console.log(`  condition  ${c.name}`)

// against the hand-written expected reading
const want = mockReading(upload.name)
if (want) {
  const checks: [string, boolean][] = [
    ['kind', r.kind === want.kind],
    ['patient name', (r.patient_name ?? '').toLowerCase().includes((want.patient_name ?? '').split(' ').pop()?.toLowerCase() ?? '')],
    ['birth date', r.patient_dob === want.patient_dob],
    ['date', r.date === want.date],
    ...want.results.map(w => [`${w.name} ${w.value}`, r.results.some(x => (measureOf(x.name) ?? x.name.toLowerCase()) === (measureOf(w.name) ?? w.name.toLowerCase()) && x.value === w.value)] as [string, boolean]),
    ...want.medicines.map(w => [`medicine ${w.name}`, r.medicines.some(x => x.name.toLowerCase().includes(w.name.toLowerCase()) && (x.status ?? 'current') === (w.status ?? 'current'))] as [string, boolean]),
    ...want.allergies.map(w => [`allergy ${w.term}`, r.allergies.some(x => x.term.toLowerCase().includes(w.term.toLowerCase()))] as [string, boolean]),
  ]
  console.log(`\nagainst the expected reading: ${checks.filter(c => c[1]).length}/${checks.length}`)
  for (const [what, ok] of checks) console.log(`  ${ok ? 'ok  ' : 'MISS'} ${what}`)
}

// what the doctor would see: the reading filed for the patient it names
const named = r.patient_name ? matchPatient({ name: r.patient_name.replace(/,/g, ' ').split(/\s+/).filter(Boolean).reverse().join(' '), dob: r.patient_dob ?? undefined, quote: r.patient_name }, patients)?.patient : undefined
const s = new Session()
s.reset(named?.id ?? 'menon')
s.start()
const doc = s.addDocument(upload.name, r.kind)
s.documentRead(doc.id, out as { status: 'read'; read: ReadResult; by: 'live'; usd: number; estimate: boolean })
const g = s.state().suggestion
console.log(`\nfiled for ${s.patient.full}: ${s.documents[0].status} · lens: ${g ? `${g.verb}: ${g.text}` : 'nothing'}`)
// stop the visit clock so the script ends on its own (Windows asserts on an abrupt exit)
s.reset()
return 0
}
