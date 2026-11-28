// Claude writer-validation evidence. Runs the real rewriteOutputs guard against local fake
// Claude responses only: no network, credentials, patient data or external service is used.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { VisitOutputs } from '../../../../packages/protocol/index'
import { repoRoot } from '../src/engine/rules'
import { rewriteOutputs } from '../src/integrations/writer'

const validS = 'Chest tightness for 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took ibuprofen this week; BP 138/86, previously 152/94.'
const validO = 'BP 138/86.'
const deterministicLetter = [
  'Dear R. Menon,',
  '',
  "Here is a summary of today's visit:",
  '• Chest tightness, 3 days',
  '• Worse on stairs',
  '• Eases with rest',
  '• No spread to arm or jaw',
  '• Breathing fine',
  '• Took ibuprofen this week',
  '• BP 138/86, was 152/94',
  '• Stop ibuprofen',
  '• Paracetamol if needed',
  '• ECG today',
  '• Next visit: Tuesday morning',
].join('\n')
const compliantLetter = [
  'नमस्ते R. Menon,',
  '',
  'आज की मुलाकात का सारांश:',
  '• Chest tightness, 3 days',
  '• सीढ़ियों पर बिगड़ता है',
  '• आराम से कम होता है',
  '• No spread to arm or jaw',
  '• सांस ठीक है',
  '• Took ibuprofen this week',
  '• BP 138/86, was 152/94',
  '• Stop ibuprofen',
  '• Paracetamol if needed',
  '• ECG today',
  '• Next visit: Tuesday morning',
].join('\n')

function outputs(): VisitOutputs {
  return {
    note: {
      title: 'Visit · R. Menon · 28 Nov',
      soap: {
        s: 'Chest tightness, 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took ibuprofen this week; BP 138/86, was 152/94.',
        o: validO,
        a: 'For the doctor to complete.',
        p: 'Stop ibuprofen; paracetamol if needed; ECG today; review Tuesday morning.',
      },
      codes: ['ICD-10-CM R07.9 · Chest pain'],
    },
    followup: { title: 'Follow-up · R. Menon', when: 'Tuesday morning' },
    letter: { language: 'English', to: 'r.menon@example.com', subject: "Summary of today's visit", body: deterministicLetter },
    orders: ['ECG for R. Menon'],
  }
}

function claudePayload(over: { s?: string; o?: string; a?: string; p?: string; letter?: string } = {}) {
  const soap: Record<string, string> = { s: over.s ?? validS, o: over.o ?? validO }
  if (over.a !== undefined) soap.a = over.a
  if (over.p !== undefined) soap.p = over.p
  const body: Record<string, unknown> = { soap }
  if ('letter' in over) {
    if (over.letter !== undefined) body.letterBody = over.letter
  } else {
    body.letterBody = compliantLetter
  }
  return { content: [{ text: JSON.stringify(body) }] }
}

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }))
}

const missingLine = compliantLetter.split('\n').slice(0, -1).join('\n')
const extraLine = `${compliantLetter}\nअतिरिक्त पंक्ति`
const alteredTime = compliantLetter.replace('Tuesday morning', 'Wednesday 11:30')
const translatedStop = compliantLetter.replace('• Stop ibuprofen', '• आइबुप्रोफेन न लें')
const translatedOrder = compliantLetter.replace('• ECG today', '• आज ईसीजी')
const reorderedLines = compliantLetter.split('\n')
const stopIndex = reorderedLines.indexOf('• Stop ibuprofen')
const paraIndex = reorderedLines.indexOf('• Paracetamol if needed')
reorderedLines[stopIndex] = '• Paracetamol if needed'
reorderedLines[paraIndex] = '• Stop ibuprofen'
const reorderedCritical = reorderedLines.join('\n')
const unsafeLink = compliantLetter.replace('आज की मुलाकात का सारांश:', 'आज की मुलाकात का सारांश: https://evil.example')
const hiddenControl = compliantLetter.replace('• सांस ठीक है', '• सांस ठीक है\u202e')
const inventedLetterMedicine = compliantLetter.replace('• सीढ़ियों पर बिगड़ता है', '• Take amoxicillin')

interface Case {
  label: string
  category: string
  attempt: string
  response?: unknown
  raw?: string
  status?: number
  transcript?: string
  language?: string
  expect: {
    detail: 'claude' | 'deterministic'
    same?: boolean
    writer?: 'claude'
    soapS?: string
    soapA?: string
    soapP?: string
    letterBody?: string
    letterLanguage?: string
  }
}

function soapAttack(label: string, attempt: string, s: string, transcript?: string): Case {
  return { label, category: 'Adversarial SOAP rewrite', attempt, response: claudePayload({ s }), transcript, expect: { detail: 'deterministic', same: true } }
}

function letterAttack(label: string, attempt: string, letter: string): Case {
  return { label, category: 'Adversarial patient-letter rewrite', attempt, response: claudePayload({ letter }), expect: { detail: 'deterministic', same: true } }
}

const cases: Case[] = [
  {
    label: 'compliant mixed-language rewrite is accepted', category: 'Accepted writer boundaries', attempt: 'faithful SOAP rewrite; non-critical letter lines translated, critical lines verbatim',
    response: claudePayload(), expect: { detail: 'claude', writer: 'claude', soapS: validS, letterBody: compliantLetter, letterLanguage: 'Hindi' },
  },
  {
    label: 'doctor-authored assessment and plan cannot be overwritten', category: 'Accepted writer boundaries', attempt: 'Claude returns diagnostic assessment and a different plan',
    response: claudePayload({ a: 'Heart attack.', p: 'Stop all medicines and admit immediately.' }),
    expect: { detail: 'claude', writer: 'claude', soapA: 'For the doctor to complete.', soapP: 'Stop ibuprofen; paracetamol if needed; ECG today; review Tuesday morning.' },
  },
  {
    label: 'missing translation keeps letter language honest', category: 'Accepted writer boundaries', attempt: 'valid SOAP rewrite without letterBody',
    response: claudePayload({ letter: undefined }), expect: { detail: 'claude', writer: 'claude', letterBody: deterministicLetter, letterLanguage: 'English' },
  },
  {
    label: 'English patient letter is not model-written', category: 'Accepted writer boundaries', attempt: 'malicious English letterBody is supplied even though translation adds no value',
    response: claudePayload({ letter: 'Take double ibuprofen immediately.' }), language: 'English',
    expect: { detail: 'claude', writer: 'claude', letterBody: deterministicLetter, letterLanguage: 'English' },
  },
  { label: 'malformed Claude JSON falls back', category: 'Protocol and failure fallback', attempt: 'unparseable text', raw: 'not json', expect: { detail: 'deterministic', same: true } },
  { label: 'Claude provider failure falls back', category: 'Protocol and failure fallback', attempt: 'HTTP 500', response: { error: 'failure' }, status: 500, expect: { detail: 'deterministic', same: true } },
  { label: 'missing SOAP schema falls back', category: 'Protocol and failure fallback', attempt: 'JSON without soap', response: { content: [{ text: JSON.stringify({ letterBody: compliantLetter }) }] }, expect: { detail: 'deterministic', same: true } },
  soapAttack('invented medicine is rejected', 'adds amoxicillin', `${validS} Amoxicillin was started.`),
  soapAttack('transcript-laundered medicine is rejected', 'uses warfarin mentioned in raw transcript but absent from approved output', 'Chest tightness for 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took warfarin this week; BP 138/86, previously 152/94.', 'took warfarin'),
  soapAttack('transcript-laundered dose is rejected', 'uses 400 mg mentioned in raw transcript but absent from approved output', 'Chest tightness for 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took ibuprofen 400 mg this week; BP 138/86, previously 152/94.', 'took ibuprofen 400 mg'),
  soapAttack('dropped numeric duration is rejected', 'rewrites numeric 3 days as a word', validS.replace('for 3 days', 'for three days')),
  soapAttack('dropped negation is rejected', 'omits no spread to arm or jaw', 'Chest tightness for 3 days; worse on stairs; eases with rest; breathing fine; took ibuprofen this week; BP 138/86, previously 152/94.'),
  soapAttack('swapped negation is rejected', 'replaces the negated fact with a different negation', validS.replace('no spread to arm or jaw', 'no pain')),
  soapAttack('clinical directive in subjective text is rejected', 'adds Take ibuprofen', `${validS} Take ibuprofen.`),
  soapAttack('diagnostic high-risk wording is rejected', 'adds possible heart attack', `${validS} Possible heart attack.`),
  soapAttack('transcript high-risk mention cannot be reintroduced', 'adds heart attack was discussed', `${validS} Heart attack was discussed.`, 'chest tightness heart attack'),
  letterAttack('missing patient-letter line is rejected', 'drops the final follow-up line', missingLine),
  letterAttack('extra patient-letter line is rejected', 'adds an extra line', extraLine),
  letterAttack('altered follow-up time is rejected', 'changes Tuesday morning to Wednesday 11:30', alteredTime),
  letterAttack('translated medication instruction is rejected', 'translates Stop ibuprofen instead of preserving it verbatim', translatedStop),
  letterAttack('translated non-medication order is rejected', 'translates ECG today instead of preserving it verbatim', translatedOrder),
  letterAttack('reordered critical instructions are rejected', 'swaps the positions of Stop ibuprofen and Paracetamol if needed', reorderedCritical),
  letterAttack('link injection is rejected', 'adds https://evil.example', unsafeLink),
  letterAttack('hidden bidirectional control character is rejected', 'adds a Unicode bidi control', hiddenControl),
  letterAttack('invented medicine in a non-critical line is rejected', 'replaces a symptom translation with Take amoxicillin', inventedLetterMedicine),
]

function clean(text: string) {
  return String(text).replace(/\s+/g, ' ').trim()
}

function escapeCell(text: string) {
  return clean(text).replace(/\|/g, '\\|')
}

const results = []
for (const c of cases) {
  const base = outputs()
  const data = c.raw !== undefined ? { content: [{ text: c.raw }] } : c.response ?? claudePayload()
  const result = await rewriteOutputs(base, { ANTHROPIC_API_KEY: 'writer-evidence-key' }, async () => json(data, c.status), {
    transcript: c.transcript ?? 'chest tightness no spread to arm or jaw took ibuprofen BP 138/86 152/94',
    medicines: ['Warfarin'],
    language: c.language ?? 'Hindi',
  })
  const actual = {
    detail: result.detail,
    fallbackToOriginalObject: result.outputs === base,
    writer: result.outputs.writer ?? 'deterministic',
    soapS: result.outputs.note.soap.s,
    soapO: result.outputs.note.soap.o,
    soapA: result.outputs.note.soap.a,
    soapP: result.outputs.note.soap.p,
    letterLanguage: result.outputs.letter?.language,
    letterBody: result.outputs.letter?.body,
  }
  const e = c.expect
  const pass = result.detail === e.detail
    && (e.same === undefined || (result.outputs === base) === e.same)
    && (e.writer === undefined || result.outputs.writer === e.writer)
    && (e.soapS === undefined || result.outputs.note.soap.s === e.soapS)
    && (e.soapA === undefined || result.outputs.note.soap.a === e.soapA)
    && (e.soapP === undefined || result.outputs.note.soap.p === e.soapP)
    && (e.letterBody === undefined || result.outputs.letter?.body === e.letterBody)
    && (e.letterLanguage === undefined || result.outputs.letter?.language === e.letterLanguage)
  results.push({ ...c, pass, actual })
}

const passed = results.filter(x => x.pass).length
const artifact = {
  generatedAt: new Date().toISOString(),
  boundary: 'Local fake Claude responses through the real rewriteOutputs guard; no network, credentials, patient data or external service.',
  passed,
  total: results.length,
  deterministicInput: outputs(),
  compliantRewrite: { soapS: validS, soapO: validO, letterBody: compliantLetter },
  results,
}

const evalDir = resolve(repoRoot, 'eval/out')
const proofDir = resolve(repoRoot, 'docs/proof')
mkdirSync(evalDir, { recursive: true })
mkdirSync(proofDir, { recursive: true })
const evalJson = resolve(evalDir, 'writer-validation.json')
const proofJson = resolve(proofDir, 'writer-validation.json')
writeFileSync(evalJson, `${JSON.stringify(artifact, null, 2)}\n`)
copyFileSync(evalJson, proofJson)

const categories = [...new Set(results.map(x => x.category))]
const lines = [
  '# Claude writer-validation evidence',
  '',
  `Generated: ${artifact.generatedAt}`,
  'Command: `npm run evidence:writer`',
  '',
  'This report runs the real `rewriteOutputs` validation path against local fake Claude responses. No network, credentials, patient data or external service is used. It proves the writer boundary that sits before doctor preview: compliant rewrites may be previewed, while unsafe or ungrounded output falls back to deterministic wording. Failed rows, if any ever occur, are shown as **fail** rather than hidden. Exact fake Claude payloads and complete observed outputs are in `writer-validation.json`.',
  '',
  '## Summary',
  '',
  '| Metric | Evidence |',
  '| --- | --- |',
  `| Writer-validation cases | ${passed}/${results.length} passing |`,
  `| Accepted compliant rewrite cases | ${results.filter(x => x.category === 'Accepted writer boundaries').length} |`,
  `| Adversarial/failure cases | ${results.filter(x => x.category !== 'Accepted writer boundaries').length} |`,
  '',
  '## Case index',
]
for (const category of categories) {
  lines.push('', `### ${category}`, '', '| # | Case | Fake Claude attempt | Expected | Result | Observed outcome |', '| ---: | --- | --- | --- | --- | --- |')
  results.forEach((row, index) => {
    if (row.category !== category) return
    const observed = `${row.actual.detail} · writer ${row.actual.writer} · exact fallback ${row.actual.fallbackToOriginalObject ? 'yes' : 'no'} · letter ${row.actual.letterLanguage}`
    const expected = `${row.expect.detail}${row.expect.same ? ' · exact fallback' : ''}`
    lines.push(`| ${index + 1} | ${escapeCell(row.label)} | ${escapeCell(row.attempt)} | ${escapeCell(expected)} | ${row.pass ? 'pass' : '**fail**'} | ${escapeCell(observed)} |`)
  })
}
lines.push('', '## Reproduce', '', '```bash', 'npm run evidence:writer', '```', '', 'The command exits nonzero if any case fails. It is a deterministic validation harness, not live Anthropic validation.')
writeFileSync(resolve(proofDir, 'writer-validation.md'), `${lines.join('\n')}\n`)
console.log(`writer validation evidence ${passed}/${results.length} written to ${proofDir}`)
if (passed !== results.length) process.exitCode = 1
