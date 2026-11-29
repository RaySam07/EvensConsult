import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ReportFile, ReportsView } from '../../../packages/protocol/index'
import { caseForNote, coerceRead, correlate, cueCandidates, evidenceFor, flagFor, groundInsight, groundingSets, impressionLine, nameMatches, parseReportText, reasoningInput, reportSummary, rulesInsight, ungrounded } from '../src/engine/reports'
import { patients } from '../src/engine/rules-data'
import { repoRoot } from '../src/engine/rules'
import { REPLIES, handleUpdate, patientFor, type TgUpdate } from '../src/integrations/telegram-intake'
import { buildOutputs } from '../src/outputs'
import { ReportDesk } from '../src/reports-desk'
import { Session } from '../src/session'
import { isolatedServices } from './isolated-services'

const okafor = patients.find(p => p.id === 'okafor')!
const fixture = (name: string) => JSON.parse(readFileSync(resolve(repoRoot, 'packages/fixtures/reports', name), 'utf8')) as ReportFile
const bloods: ReportFile = { ...fixture('okafor-bloods.json'), id: 'b', patient: 'okafor', from: 'demo', mime: 'image/png', status: 'read' }
const xray: ReportFile = { ...fixture('okafor-xray.json'), id: 'x', patient: 'okafor', from: 'demo', mime: 'image/png', status: 'read' }

/** What a good DeepSeek reasoning reply looks like for Mr Okafor, plus two lines the checks must refuse. */
const modelReply = {
  headline: 'RUL nodule · Na 129 · Ca 2.71',
  findings: ['Sodium 129 is low; with calcium 2.71 high this pattern can come from a lung tumour', 'Potassium 6.8 is dangerously high'],
  possibilities: [
    { condition: 'Lung cancer with paraneoplastic features', likelihood: 'likely', why: '2.1 cm RUL nodule, Na 129 and adjusted calcium 2.71 in a 58-year-old', ask: 'Weight loss, coughing blood?', check: 'CT chest with contrast' },
    { condition: 'Bone involvement', likelihood: 'possible', why: 'ALP 160 with calcium 2.71', ask: 'Bone or back pain?' },
    { condition: 'Infection or granuloma', likelihood: 'rule out', why: 'CRP 6 is only slightly raised' },
    { condition: 'Something to treat with amoxicillin', likelihood: 'possible', why: 'start amoxicillin for a week' },
  ],
  links: ['Ramipril can cause a dry cough, but the nodule must be explained first'],
  outlook: 'A shadow like this needs a CT scan soon to understand it. Many causes are treatable, and finding it now gives the most options.',
  cues: [
    { words: ['lost weight', 'weight', 'trousers'], verb: 'Ask', text: 'Coughing blood? Night sweats?', why: 'RUL nodule 2.1 cm with Na 129', source: 'X-ray 20 Nov', resolve: ['blood', 'sweats'] },
    { words: ['thirsty', 'back'], verb: 'Check', text: 'Bone pain? Ca 2.71', why: 'Calcium 2.71 and ALP 160 are high', source: 'Bloods 21 Nov', resolve: ['bone', 'calcium'] },
  ],
}

describe('reading a report', () => {
  it('flags values from the printed range when the report does not mark them', () => {
    expect(flagFor({ name: 'Sodium', value: '129', range: '135-145' })).toBe('low')
    expect(flagFor({ name: 'CRP', value: '6', range: '<5' })).toBe('high')
    expect(flagFor({ name: 'eGFR', value: '52', range: '>60' })).toBe('low')
    expect(flagFor({ name: 'K', value: '4.6', range: '3.5 – 5.3' })).toBe('normal')
    expect(flagFor({ name: 'Hb', value: '11.8', range: '13.0-17.0', flag: 'critical' })).toBe('critical')
  })

  it('reads typed or PDF lab text without a model', () => {
    const r = parseReportText('City Lab 2026-11-21\nSodium 129 mmol/L 135-145 L\nPotassium: 4.6 mmol/L (3.5-5.3)\nCRP 6 mg/L <5 H\nDate 21')
    expect(r.kind).toBe('blood')
    expect(r.date).toBe('2026-11-21')
    expect(r.values.map(v => [v.name, v.value, v.flag])).toEqual([
      ['Sodium', '129', 'low'],
      ['Potassium', '4.6', 'normal'],
      ['CRP', '6', 'high'],
    ])
  })

  it('takes the impression sentence of a scan report without splitting at a decimal', () => {
    expect(impressionLine(xray.impression!)).toBe('Right upper lobe nodule, 2.1 cm')
  })

  it('without a model, puts the furthest-out value first and offers no differential', () => {
    const i = rulesInsight([bloods, xray])!
    expect(i.by).toBe('rules')
    expect(i.headline).toBe('Na 129 low · ALP 160 high')
    expect(i.possibilities).toEqual([])
    expect(i.findings.at(-1)).toMatch(/^Chest X-ray report: Findings: There is a 2\.1 cm/)
  })

  it('never sends the name or email to the model', () => {
    const input = JSON.stringify(reasoningInput(okafor, [bloods, xray], '2026-11-28'))
    expect(input).not.toMatch(/okafor/i)
    expect(input).not.toContain('@')
    expect(input).toContain('Ramipril 5 mg daily')
    expect(input).toContain('2.71')
  })
})

describe('a walk-in with their own report', () => {
  const walkin = patients.find(p => p.id === 'walkin')!
  const read = coerceRead({
    kind: 'blood',
    title: 'Check-up',
    nameOnReport: 'Test Person',
    ageOnReport: '24 Y',
    sexOnReport: 'Male',
    values: [
      { panel: 'LIPID PROFILE', name: 'LDL Cholesterol', value: '4.0', unit: 'mmol/L', range: '<3.4' },
      { panel: 'VITAMINS', name: 'Vitamin D (25-OH)', value: '38', unit: 'nmol/L', range: '75-250' },
      { panel: 'null', name: 'HbA1c', value: '5.9', unit: '%', range: '<5.7' },
    ],
  })
  const file: ReportFile = { id: 'w1', patient: 'walkin', from: 'studio', mime: 'text/plain', status: 'read', ...read }

  it('keeps the section headings, age and sex as printed', () => {
    expect(read.ageOnReport).toBe(24)
    expect(read.sexOnReport).toBe('M')
    expect(read.values.map(v => v.panel)).toEqual(['Lipid profile', 'Vitamins', undefined])
    expect(read.values.map(v => v.flag)).toEqual(['high', 'low', 'high'])
  })

  it('has no booked name to fail against, so the report is read', () => {
    expect(nameMatches('Test Person', walkin)).toBeUndefined()
  })

  it('tells DeepSeek the age and sex from the report, never the name', () => {
    const input = reasoningInput(walkin, [file], '2026-11-28')
    expect(input.patient).toMatchObject({ age: 24, sex: 'M', reason: 'Their own report' })
    expect(JSON.stringify(input)).not.toMatch(/Test Person/)
    expect(input.reports[0].values[0]).toMatchObject({ panel: 'Lipid profile', name: 'LDL Cholesterol' })
  })

  it('lets a line cite the printed age and the 25 in 25-OH, still not a computed number', () => {
    const sets = groundingSets(walkin, [file])
    expect(ungrounded('LDL 4.0 at 24 is high for the age', sets)).toBeUndefined()
    expect(ungrounded('Repeat 25-OH vitamin D after replacement', sets)).toBeUndefined()
    expect(ungrounded('The absolute count is about 0.48', sets)).toMatch(/0.48/)
  })
})

describe('grounding the reasoning', () => {
  it('keeps what rests on the reports and refuses invented numbers and new medicines', () => {
    const i = groundInsight(modelReply, okafor, [bloods, xray], 'deepseek-v4-pro')
    expect(i.headline).toBe('RUL nodule · Na 129 · Ca 2.71')
    expect(i.findings).toHaveLength(1)
    expect(i.possibilities.map(p => p.likelihood)).toEqual(['likely', 'possible', 'rule out'])
    expect(i.links[0]).toMatch(/Ramipril/)
    expect(i.outlook).toMatch(/CT scan/)
    expect(i.cues.map(c => c.id)).toEqual(['cue1', 'cue2'])
    expect(i.rejected.join(' | ')).toMatch(/number 6\.8 is not in the reports/)
    expect(i.rejected.join(' | ')).toMatch(/amoxicillin is not on the record/)
  })

  it('ignores a report that carries someone else\'s name', () => {
    const other: ReportFile = { ...bloods, id: 'o', nameOnReport: 'Jane Doe', nameMatches: false, values: [{ name: 'Potassium', value: '6.8', range: '3.5-5.3', flag: 'high' }] }
    expect(rulesInsight([other])).toBeUndefined()
    const i = groundInsight(modelReply, okafor, [bloods, xray, other], 'deepseek-v4-pro')
    expect(i.rejected.join(' ')).toMatch(/6\.8/)
  })
})

describe('cues on the lens', () => {
  const insight = groundInsight(modelReply, okafor, [bloods, xray], 'deepseek-v4-pro')

  it('wakes a cue only when the patient says its words, and not when they deny it', () => {
    expect(cueCandidates(insight, [{ speaker: 'doctor', text: 'Any weight loss?', at: 3 }])).toEqual([])
    expect(cueCandidates(insight, [{ speaker: 'patient', text: 'No weight change at all.', at: 4 }])).toEqual([])
    const [c] = cueCandidates(insight, [{ speaker: 'patient', text: "I think I've lost weight.", at: 9 }])
    // a bare question gets the value it rests on, so the lens shows the connection, not a textbook prompt
    expect(c).toMatchObject({ id: 'report-cue1', verb: 'Ask', text: 'Coughing blood · Na 129 low', createdAt: 9 })
    expect(c.basis.source).toBe('DeepSeek · X-ray 20 Nov')
  })

  it('hears a cue the way patients say it: words apart, any order, other endings', () => {
    const cue = (words: string[]) => groundInsight({ ...modelReply, cues: [{ words, verb: 'Ask', text: 'Weight loss?', why: 'RUL nodule on the X-ray', source: 'X-ray 20 Nov', resolve: ['No weight loss.'] }] }, okafor, [bloods, xray], 'm')
    const heard = (words: string[], text: string) => cueCandidates(cue(words), [{ speaker: 'patient', text, at: 1 }]).length === 1
    expect(heard(['lost weight'], "I think I've lost some weight.")).toBe(true)
    expect(heard(['back ache'], "I've had an ache in my lower back.")).toBe(true)
    expect(heard(['night sweats'], "I'm sweating at night.")).toBe(true)
    expect(heard(['aches'], "I've had an ache in my lower back.")).toBe(true)
    expect(heard(['smoked'], 'I still smoke a bit.')).toBe(true)
    expect(heard(['lost weight'], "I haven't lost any weight.")).toBe(false)
    expect(heard(['lost weight'], 'I lost my keys and my bag, and the weight of it all.')).toBe(false)
    // A done phrase written as an answer is dropped; the lens line's own words stand in.
    expect(cue(['lost weight']).cues[0].resolve).toEqual(['weight', 'loss'])
  })

  it('cuts long lines at a word and drops a condition\'s examples', () => {
    const long = 'Ramipril can cause a persistent dry cough, which may be contributing to the 6-week history, but the lung nodule and the blood results suggest something more, so the CT chest is still needed before anyone calls this a side effect'
    const i = groundInsight({ ...modelReply, links: [long], possibilities: [{ condition: 'Primary lung cancer (e.g., squamous cell, adenocarcinoma, small cell)', likelihood: 'rule out', why: 'RUL nodule with Ca 2.71 and Na 129.' }] }, okafor, [bloods, xray], 'm')
    expect(i.possibilities[0].condition).toBe('Primary lung cancer')
    expect(i.links[0]).toMatch(/ the CT chest is…$/)
  })

  it('clears an Ask cue when the doctor asks it, and never shows one the doctor just raised', () => {
    const i = groundInsight({ ...modelReply, cues: [{ words: ['lost weight'], verb: 'Ask', text: 'Weight loss? Ca 2.71', why: 'Ca 2.71 and a RUL nodule', source: 'Bloods 21 Nov', resolve: ['weight', 'appetite'] }] }, okafor, [bloods, xray], 'm')
    const patient = { speaker: 'patient' as const, text: "I think I've lost some weight.", at: 11 }
    expect(cueCandidates(i, [patient])).toHaveLength(1)
    expect(cueCandidates(i, [patient, { speaker: 'doctor', text: 'How much weight, roughly?', at: 16 }])).toEqual([])
    expect(cueCandidates(i, [{ speaker: 'doctor', text: 'Any change in your weight?', at: 5 }, patient])).toEqual([])
    expect(cueCandidates(i, [{ speaker: 'doctor', text: 'Any change in your weight?', at: 1 }, { ...patient, at: 60 }])).toHaveLength(1)
  })

  it('ties each possibility to the exact report values, imaging line and record it rests on', () => {
    const i = groundInsight(modelReply, okafor, [bloods, xray], 'm')
    const view = correlate(i, okafor, [bloods, xray], [])
    const lung = view.lines[0]
    expect(lung.links.map(l => l.text)).toEqual(expect.arrayContaining(['Na 129 low', 'Ca 2.71 high', 'Right upper lobe nodule, 2.1 cm']))
    expect(lung.links.find(l => l.text === 'Ca 2.71 high')?.source).toBe('Bloods 21 Nov')
    expect(lung.links.find(l => l.text.startsWith('Right upper lobe'))?.source).toBe('X-ray 20 Nov')
    // "6" alone is not CRP 6: small numbers link only beside the value's name
    expect(evidenceFor('A 6-week history.', okafor, [bloods, xray]).map(l => l.text)).toEqual([])
    expect(evidenceFor('CRP 6 is only slightly raised.', okafor, [bloods, xray]).map(l => l.text)).toEqual(['CRP 6 high'])
    expect(evidenceFor('Ramipril can cause a dry cough.', okafor, [bloods, xray]).map(l => l.text)).toEqual(['Ramipril 5 mg daily', 'Booked for cough and aches'])
  })

  it('adds what the patient says to the possibility it bears on, and follows each cue from waiting to asked', () => {
    const raw = { ...modelReply, cues: [{ words: ['lost weight'], verb: 'Ask', text: 'Weight loss? Ca 2.71', why: 'Ca 2.71 with a RUL nodule', source: 'Bloods 21 Nov', resolve: ['weight'], tests: 'lung cancer with paraneoplastic features' }] }
    const i = groundInsight(raw, okafor, [bloods, xray], 'm')
    expect(i.cues[0].tests).toBe('Lung cancer with paraneoplastic features')
    const patient = { speaker: 'patient' as const, text: "I think I've lost some weight.", at: 11 }
    expect(correlate(i, okafor, [bloods, xray], []).cues[0].state).toBe('waiting')
    const heard = correlate(i, okafor, [bloods, xray], [patient])
    expect(heard.cues[0]).toMatchObject({ state: 'heard', quote: patient.text, at: 11 })
    expect(heard.lines[0].heard).toBe(1)
    expect(heard.lines[0].links.at(-1)).toEqual({ kind: 'said', text: "I think I've lost some weight", source: 'Patient 00:11' })
    expect(correlate(i, okafor, [bloods, xray], [patient, { speaker: 'doctor', text: 'How much weight?', at: 14 }]).cues[0].state).toBe('asked')
    expect(correlate(i, okafor, [bloods, xray], [patient], new Set(['report-cue1'])).cues[0].state).toBe('asked')
  })

  it('links a cue to its possibility by the value it cites when the model names none', () => {
    const raw = { ...modelReply, cues: [{ words: ['bone pain'], verb: 'Check', text: 'Bone pain? ALP 160', why: 'ALP 160 with calcium 2.71', source: 'Bloods 21 Nov', resolve: ['bone'] }] }
    expect(groundInsight(raw, okafor, [bloods, xray], 'm').cues[0].tests).toBe('Bone involvement')
  })

  it('puts the reports in Objective and the tied reading in Assessment, with the trail behind it', () => {
    const i = groundInsight(modelReply, okafor, [bloods, xray], 'm')
    expect(reportSummary(bloods)).toBe('Bloods 21 Nov: Na 129 L, ALP 160 H, Hb 11.8 L, Ca 2.71 H, CRP 6 H, Plt 412 H')
    expect(reportSummary(xray)).toBe('X-ray 20 Nov: Right upper lobe nodule, 2.1 cm')
    const note = caseForNote(correlate(i, okafor, [bloods, xray], []))!
    expect(note.assessment).toMatch(/^Consult's reading, for the doctor to confirm: lung cancer with paraneoplastic features \(likely\)/)
    expect(note.trail[0]).toContain('Ca 2.71 high (Bloods 21 Nov)')
  })

  it('carries one visit from reports to note: the patient\'s words in S, reports in O, the tied reading in A', () => {
    const insight = groundInsight({ ...modelReply, possibilities: [...modelReply.possibilities, { condition: 'SIADH', likelihood: 'possible', why: 'Na 129 with normal creatinine' }] }, okafor, [bloods, xray], 'deepseek/deepseek-v4.1-flash')
    const view: ReportsView = { patient: 'okafor', files: [bloods, xray], insight, ai: 'deepseek' }
    const s = new Session({}, isolatedServices({ readReports: id => (id === 'okafor' ? view : undefined) }))
    s.reset('okafor')
    s.start()
    s.hear('patient', "I think I've lost some weight.", 9)
    expect(s.reports?.case?.lines[0].links.at(-1)).toMatchObject({ kind: 'said', source: 'Patient 00:09' })
    const o = buildOutputs(s)
    expect(o.note.soap.s).toContain('Patient said: “I think I\'ve lost some weight”.')
    expect(o.note.soap.o).toContain('X-ray 20 Nov: Right upper lobe nodule, 2.1 cm.')
    expect(o.note.soap.a).toContain('SIADH (possible)')
    expect(o.note.trail?.[0]).toContain('said “I think I\'ve lost some weight” (00:09)')
    s.reset()
  })

  it('finds the impression in an unlabelled imaging report: the short finding, not the long description', () => {
    const read = 'There is a 2.1 cm rounded opacity in the right upper lobe with slightly irregular margins. No pleural effusion. No pneumothorax. Heart size is within normal limits. Right upper lobe nodule, 2.1 cm. CT chest with contrast is recommended.'
    expect(impressionLine(read)).toBe('Right upper lobe nodule, 2.1 cm')
    expect(impressionLine('Heart size normal. Lungs clear.')).toBe('Heart size normal')
  })

  it('fits a long anchored cue on the lens: the first symptom and the whole value', () => {
    const raw = { ...modelReply, cues: [{ words: ['thirsty'], verb: 'Ask', text: 'Thirst or constipation? Ca 2.71 high', why: 'Calcium 2.71 is high', source: 'Bloods 21 Nov', resolve: ['calcium'] }] }
    expect(groundInsight(raw, okafor, [bloods, xray], 'm').cues[0].text).toBe('Thirst · Ca 2.71 high')

    const two = { ...modelReply, cues: [{ words: ['back ache'], verb: 'Ask', text: 'Bone pain? ALP 160 high with Ca 2.71 high', why: 'ALP 160 and calcium 2.71', source: 'Bloods 21 Nov', resolve: ['bone'] }] }
    expect(groundInsight(two, okafor, [bloods, xray], 'm').cues[0].text).toBe('Bone pain · ALP 160 high')
  })

  it('puts back the space some providers drop before a number', () => {
    const i = groundInsight({ ...modelReply, findings: ['Adjusted calcium is high at2.71 mmol/L.'] }, okafor, [bloods, xray], 'm')
    expect(i.findings[0]).toBe('Adjusted calcium is high at 2.71 mmol/L.')
  })

  it('shows the report on the brief and a cue on the lens, below every rule', () => {
    const view: ReportsView = { patient: 'okafor', files: [bloods, xray], insight, ai: 'deepseek' }
    const s = new Session({}, isolatedServices({ readReports: id => (id === 'okafor' ? view : undefined) }))
    s.reset('okafor')
    expect(s.state().brief?.rows.find(r => r[0] === 'Report')).toEqual(['Report', 'RUL nodule · Na 129 · Ca 2.71', 'DeepSeek'])
    s.start()
    s.hear('patient', "I'm thirsty all the time.", 5)
    const g = s.state().suggestion
    expect(g?.verb).toBe('Check')
    expect(g?.text).toBe('Bone pain? Ca 2.71')
    expect(g?.basis.source).toBe('DeepSeek · Bloods 21 Nov')
    s.hear('doctor', 'Any bone pain? I will recheck the calcium.', 12)
    expect(s.state().suggestion?.id).not.toBe('report-cue2')
    s.reset()
  })

  it('warns on the brief when a report carries another name', () => {
    const view: ReportsView = { patient: 'okafor', files: [{ ...bloods, nameOnReport: 'Jane Doe', nameMatches: false }], ai: 'off' }
    const s = new Session({}, isolatedServices({ readReports: () => view }))
    s.reset('okafor')
    expect(s.state().brief?.rows.find(r => r[0] === 'Report')?.[1]).toBe('Name differs · check it')
  })
})

/** A stand-in for DeepSeek's API that records what was asked. */
function fakeDeepSeek() {
  const calls: Record<string, unknown>[] = []
  const urls: string[] = []
  const auth: string[] = []
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    calls.push(body)
    urls.push(url)
    auth.push(String((init?.headers as Record<string, string>).authorization))
    const reading = body.thinking?.type === 'disabled' || body.reasoning?.enabled === false
    const content = reading ? JSON.stringify({ ...fixture('okafor-bloods.json'), values: fixture('okafor-bloods.json').values }) : `Here it is:\n\`\`\`json\n${JSON.stringify(modelReply)}\n\`\`\``
    return new Response(JSON.stringify({ model: body.model, choices: [{ message: { content, reasoning_content: reading ? undefined : 'thinking…' } }], usage: { prompt_tokens: 900, completion_tokens: 400 } }), { status: 200 })
  }
  return { calls, urls, auth, fetchImpl }
}

describe('the reports desk', () => {
  const desks: ReportDesk[] = []
  afterEach(() => void desks.splice(0))

  it('reads a photo with deepseek-flash, then reasons on it with thinking on', async () => {
    const { calls, fetchImpl } = fakeDeepSeek()
    const seen: ReportsView[] = []
    const desk = new ReportDesk({ DEEPSEEK_API_KEY: 'test' }, fetchImpl, v => seen.push(v), null, 5)
    desks.push(desk)
    desk.add('okafor', Buffer.from('png-bytes'), 'image/png', 'telegram', 'Bloods')
    const view = await desk.settled('okafor', 5000)
    const [read, reason] = calls as { model: string; messages: { content: unknown }[]; thinking: { type: string }; reasoning_effort?: string }[]
    expect(read.model).toBe('deepseek-flash')
    expect(read.thinking).toEqual({ type: 'disabled' })
    expect(JSON.stringify(read.messages[1].content)).toContain('data:image/png;base64,')
    expect(reason.model).toBe('deepseek-flash')
    expect(reason.thinking).toEqual({ type: 'enabled' })
    expect(reason.reasoning_effort).toBe('low')
    expect(String(reason.messages[1].content)).not.toMatch(/okafor/i)
    // the report's own title beats the name it was sent under
    expect(view.files[0]).toMatchObject({ status: 'read', readBy: 'deepseek', title: 'Blood results', nameMatches: true })
    expect(view.insight?.by).toBe('deepseek')
    expect(view.insight?.possibilities.length).toBeGreaterThan(0)
    expect(seen.some(v => v.thinking)).toBe(true)
  })

  it('with only an OpenRouter key, reaches the same DeepSeek models there and keeps no-data providers', async () => {
    const { calls, urls, auth, fetchImpl } = fakeDeepSeek()
    const desk = new ReportDesk({ OPENROUTER_API_KEY: 'or-test' }, fetchImpl, () => {}, null, 5)
    desks.push(desk)
    desk.add('okafor', Buffer.from('png-bytes'), 'image/png', 'telegram', 'Bloods')
    const view = await desk.settled('okafor', 5000)
    const [read, reason] = calls as { model: string; reasoning: unknown; provider: unknown; thinking?: unknown; response_format?: unknown }[]
    expect(urls.every(u => u === 'https://openrouter.ai/api/v1/chat/completions')).toBe(true)
    expect(auth.every(a => a === 'Bearer or-test')).toBe(true)
    expect(read).toMatchObject({ model: 'deepseek/deepseek-v4.1-flash', reasoning: { enabled: false }, provider: { data_collection: 'deny' }, response_format: { type: 'json_object' } })
    expect(reason).toMatchObject({ model: 'deepseek/deepseek-v4.1-flash', reasoning: { effort: 'low' }, max_tokens: 10000, provider: { data_collection: 'deny' } })
    expect(read.thinking).toBeUndefined()
    expect(view.insight?.by).toBe('deepseek')
  })

  it('without a key, reads text by rules and waits for a key on photos', async () => {
    const desk = new ReportDesk({}, async () => { throw new Error('no network in this test') }, () => {}, null, 5)
    desks.push(desk)
    desk.add('okafor', Buffer.from('Sodium 129 mmol/L 135-145 L\nCalcium 2.71 mmol/L 2.20-2.60 H\n'), 'text/plain', 'studio')
    desk.add('okafor', Buffer.from('jpeg'), 'image/jpeg', 'telegram')
    const view = await desk.settled('okafor', 5000)
    expect(view.ai).toBe('off')
    expect(view.files.map(f => f.status)).toEqual(['read', 'failed'])
    expect(view.files[1].error).toMatch(/DEEPSEEK_API_KEY/)
    expect(view.insight?.headline).toBe('Na 129 low · Ca 2.71 high')
  })

  it('falls back to the plain reading when DeepSeek fails, and says so', async () => {
    const desk = new ReportDesk({ DEEPSEEK_API_KEY: 'test' }, async () => new Response('{"error":"no balance"}', { status: 402 }), () => {}, null, 5)
    desks.push(desk)
    desk.add('okafor', Buffer.from('Sodium 129 mmol/L 135-145 L\n'), 'text/plain', 'studio')
    const view = await desk.settled('okafor', 5000)
    expect(view.files[0].status).toBe('failed')
    expect(view.files[0].error).toMatch(/balance is empty/)
  })

  it('refuses files it cannot read', () => {
    const desk = new ReportDesk({}, fetch, () => {}, null, 5)
    expect(() => desk.add('okafor', Buffer.from('x'), 'application/zip', 'studio')).toThrow(/photo/)
    expect(() => desk.add('nobody', Buffer.from('x'), 'image/png', 'studio')).toThrow(/unknown patient/)
  })
})

describe('Telegram intake', () => {
  function fakeTelegram() {
    const sent: string[] = []
    const fetchImpl = async (url: string, init?: RequestInit) => {
      if (url.endsWith('/getFile')) return Response.json({ ok: true, result: { file_path: 'photos/file_1.jpg' } })
      if (url.includes('/file/bot')) return new Response(new Uint8Array([1, 2, 3]))
      if (url.endsWith('/sendMessage')) {
        sent.push(JSON.parse(String(init?.body)).text)
        return Response.json({ ok: true, result: {} })
      }
      return Response.json({ ok: false, description: 'unexpected' })
    }
    const filed: { patient: string; mime: string; from: string; title?: string }[] = []
    const desk = { add: (patient: string, _b: Buffer, mime: string, from: string, title?: string) => (filed.push({ patient, mime, from, title }), { id: 'r1' } as ReportFile) }
    return { sent, filed, ctx: { env: { TELEGRAM_BOT_TOKEN: 't' }, fetchImpl, desk, patients } }
  }
  const photo = (caption: string, chat = 42): TgUpdate => ({ update_id: 1, message: { message_id: 7, chat: { id: chat }, caption, photo: [{ file_id: 'small', width: 90, height: 90 }, { file_id: 'big', width: 1280, height: 960 }] } })

  it('files a photo to the patient named in the caption and only acknowledges', async () => {
    const t = fakeTelegram()
    expect(await handleUpdate(photo('Daniel Okafor, blood results'), t.ctx)).toBe('r1')
    expect(t.filed).toEqual([{ patient: 'okafor', mime: 'image/jpeg', from: 'telegram', title: 'Daniel Okafor, blood results' }])
    expect(t.sent).toEqual([REPLIES.received])
    expect(REPLIES.received).not.toMatch(/\d/)
  })

  it('asks for a name when it cannot tell whose report it is, and files nothing', async () => {
    const t = fakeTelegram()
    expect(await handleUpdate(photo('my results'), t.ctx)).toBeUndefined()
    expect(t.filed).toEqual([])
    expect(t.sent).toEqual([REPLIES.who])
  })

  it('trusts a chat pinned to a patient over the caption', () => {
    expect(patientFor(photo('', 99).message!, patients, { TELEGRAM_PATIENT_CHATS: 'okafor=99' })?.id).toBe('okafor')
    expect(patientFor(photo('', 98).message!, patients, { TELEGRAM_PATIENT_CHATS: 'okafor=99' })).toBeUndefined()
  })
})
