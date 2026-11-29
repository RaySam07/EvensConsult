// The document reader, with Claude replaced by a fake client: nothing is sent and nothing is spent.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { READER_MODEL, buildRequest, checkUpload, estimate, mockReading, readDocument, type ReadResult, type Upload } from '../src/reader/read'
import { docLabel, factsFrom, whose } from '../src/reader/ingest'
import { patients, repoRoot } from '../src/engine/rules'
import { Session } from '../src/session'
import { buildOutputs } from '../src/outputs'

const TODAY = '2026-11-28'
const file = (name: string, mime: string, kind?: Upload['kind']): Upload => ({ name, mime, kind, bytes: readFileSync(resolve(repoRoot, 'eval/documents', name)) })

function fakeClient(answer: { parsed_output?: unknown; stop_reason?: string }) {
  const parse = vi.fn(async () => ({ parsed_output: answer.parsed_output ?? null, stop_reason: answer.stop_reason ?? 'end_turn', usage: { input_tokens: 2300, output_tokens: 1200 } }))
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse }
}

/** A visit with one document added and read (a recorded reading, as READER=mock gives). */
function visitWith(patient: string, name: string, kind: Upload['kind'] = 'other') {
  const s = new Session()
  s.reset(patient)
  s.start()
  const doc = s.addDocument(name, kind)
  const read = mockReading(name)
  if (!read) throw new Error(`no recorded reading for ${name}`)
  s.documentRead(doc.id, { status: 'read', read, by: 'mock', usd: 0.03, estimate: true }, TODAY)
  return { s, doc }
}

describe('the request to Claude', () => {
  it('sends the image with a fixed schema, Claude Opus 5.5, a refusal fallback, and no patient details', () => {
    const req = buildRequest(file('menon-inr-lab.png', 'image/png', 'lab_report'), TODAY)
    expect(req.model).toBe(READER_MODEL)
    expect(req.model).toBe('claude-opus-5-5')
    expect(req.fallbacks).toBe('default')
    expect(req.betas).toContain('server-side-fallback-2026-07-01')
    expect(req.output_config.format).toBeTruthy()
    expect(req.system).toMatch(/Do not interpret, diagnose, advise or guess/)
    const [block, text] = req.messages[0].content as [{ type: string; source: { media_type: string } }, { type: string; text: string }]
    expect(block.type).toBe('image')
    expect(block.source.media_type).toBe('image/png')
    expect(text).toMatchObject({ type: 'text' })
    expect((text as { text: string }).text).toContain(`Today is ${TODAY}`)
    // the reader is told what to read, not who the patient is
    expect(JSON.stringify({ ...req, messages: [{ ...req.messages[0], content: [text] }] })).not.toMatch(/Menon|Okafor|Lindqvist/)
  })

  it('sends a PDF as a document block', () => {
    const req = buildRequest(file('okafor-discharge-letter.pdf', 'application/pdf'), TODAY)
    expect(req.messages[0].content[0]).toMatchObject({ type: 'document', source: { type: 'base64', media_type: 'application/pdf' } })
  })

  it('refuses files it cannot send', () => {
    expect(checkUpload({ name: 'a.txt', mime: 'text/plain', bytes: Buffer.from('x') })).toMatch(/Only JPEG/)
    expect(checkUpload({ name: 'big.png', mime: 'image/png', bytes: Buffer.alloc(6 * 1024 * 1024) })).toMatch(/too large/)
    expect(checkUpload(file('nurofen-box.png', 'image/png'))).toBeUndefined()
  })

  it('estimates the cost before anything is sent', () => {
    const img = estimate(file('menon-inr-lab.png', 'image/png'))
    expect(img.inputTokens).toBe(1600 + 700) // a 1000 × 1300 scan is resized to about 1,600 tokens
    expect(img.usd).toBeGreaterThan(0.03)
    expect(img.usd).toBeLessThan(0.05)
    const pdf = estimate(file('okafor-discharge-letter.pdf', 'application/pdf'))
    expect(pdf.inputTokens).toBe(2000 + 700) // one page
  })
})

describe('reading', () => {
  it('never sends a clinical photo', async () => {
    const { client, parse } = fakeClient({})
    const out = await readDocument(file('rash-photo.png', 'image/png', 'clinical_photo'), { mode: 'on', client })
    expect(out.status).toBe('photo')
    expect(parse).not.toHaveBeenCalled()
  })

  it('is off unless switched on, and says what a read would cost', async () => {
    const { client, parse } = fakeClient({})
    const out = await readDocument(file('menon-inr-lab.png', 'image/png'), { mode: 'off', client })
    expect(out.status).toBe('off')
    expect(out.status === 'off' && out.error).toMatch(/READER=on/)
    expect(parse).not.toHaveBeenCalled()
  })

  it('reads with Claude when on, and reports the real cost from usage', async () => {
    const { client, parse } = fakeClient({ parsed_output: mockReading('menon-inr-lab.png') })
    const out = await readDocument(file('menon-inr-lab.png', 'image/png'), { mode: 'on', client, today: TODAY })
    expect(parse).toHaveBeenCalledOnce()
    expect(out).toMatchObject({ status: 'read', by: 'live', estimate: false })
    expect(out.status === 'read' && out.usd).toBeCloseTo(2300 * 4e-6 + 1200 * 20e-6, 6)
  })

  it('treats a refusal or a body photo as nothing read', async () => {
    const refused = await readDocument(file('menon-inr-lab.png', 'image/png'), { mode: 'on', client: fakeClient({ stop_reason: 'refusal' }).client })
    expect(refused.status).toBe('failed')
    const photo = await readDocument(file('rash-photo.png', 'image/png'), { mode: 'on', client: fakeClient({ parsed_output: { ...mockReading('nurofen-box.png'), kind: 'clinical_photo', medicines: [] } }).client })
    expect(photo.status).toBe('photo')
  })
})

describe('reading with DeepSeek through OpenRouter', () => {
  function fakeOpenRouter(reply: { status?: number; content?: unknown; cost?: number }) {
    const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
    const fetch = async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) })
      const status = reply.status ?? 200
      const payload = { model: 'deepseek/deepseek-v4.1-flash', choices: [{ message: { content: JSON.stringify(reply.content ?? {}) }, finish_reason: 'stop' }], usage: { prompt_tokens: 2300, completion_tokens: 900, ...(reply.cost !== undefined ? { cost: reply.cost } : {}) } }
      return { ok: status < 400, status, json: async () => payload, text: async () => '' }
    }
    return { fetch, calls }
  }
  const key = (fn: () => Promise<unknown>) => async () => {
    const before = process.env.OPENROUTER_API_KEY
    process.env.OPENROUTER_API_KEY = 'sk-or-test'
    try {
      await fn()
    } finally {
      if (before === undefined) delete process.env.OPENROUTER_API_KEY
      else process.env.OPENROUTER_API_KEY = before
    }
  }

  it('sends the image as a data URL with a strict schema, and only to providers that keep nothing', key(async () => {
    const { fetch, calls } = fakeOpenRouter({ content: mockReading('menon-inr-lab.png'), cost: 0.0011 })
    const out = await readDocument(file('menon-inr-lab.png', 'image/png', 'lab_report'), { mode: 'on', provider: 'openrouter', fetch, today: TODAY })
    expect(out).toMatchObject({ status: 'read', by: 'live', model: 'deepseek/deepseek-v4.1-flash', usd: 0.0011 })
    const { url, headers, body } = calls[0]
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(headers.authorization).toBe('Bearer sk-or-test')
    expect(body.model).toBe('deepseek/deepseek-v4.1-flash')
    expect(body.provider).toEqual({ require_parameters: true, data_collection: 'deny' })
    expect(body.response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'document_reading', strict: true } })
    const schema = (body.response_format as { json_schema: { schema: { required: string[]; additionalProperties: boolean } } }).json_schema.schema
    expect(schema.additionalProperties).toBe(false)
    expect(schema.required).toContain('patient_name')
    const parts = (body.messages as { content: unknown }[])[1].content as { type: string; image_url?: { url: string } }[]
    expect(parts[0].image_url?.url.startsWith('data:image/png;base64,')).toBe(true)
    expect(body.plugins).toBeUndefined()
  }))

  it('sends a PDF through OpenRouter OCR, and prices the page', key(async () => {
    const { fetch, calls } = fakeOpenRouter({ content: mockReading('okafor-discharge-letter.pdf') })
    const out = await readDocument(file('okafor-discharge-letter.pdf', 'application/pdf'), { mode: 'on', provider: 'openrouter', fetch, today: TODAY })
    expect(out.status).toBe('read')
    expect(calls[0].body.plugins).toEqual([{ id: 'file-parser', pdf: { engine: 'mistral-ocr' } }])
    const parts = (calls[0].body.messages as { content: unknown }[])[1].content as { type: string; file?: { filename: string } }[]
    expect(parts[0]).toMatchObject({ type: 'file', file: { filename: 'okafor-discharge-letter.pdf' } })
    expect(estimate(file('okafor-discharge-letter.pdf', 'application/pdf'), 'openrouter').usd).toBeLessThan(0.005)
  }))

  it('says plainly when the key is rejected or the answer is the wrong shape', key(async () => {
    const rejected = await readDocument(file('nurofen-box.png', 'image/png'), { mode: 'on', provider: 'openrouter', fetch: fakeOpenRouter({ status: 401 }).fetch })
    expect(rejected).toMatchObject({ status: 'failed', error: 'The OpenRouter key was rejected.' })
    const wrong = await readDocument(file('nurofen-box.png', 'image/png'), { mode: 'on', provider: 'openrouter', fetch: fakeOpenRouter({ content: { kind: 'medicine_box' } }).fetch })
    expect(wrong).toMatchObject({ status: 'failed', error: 'The model returned JSON in the wrong shape.' })
  }))
})

describe('from a reading to facts', () => {
  const base: ReadResult = { kind: 'lab_report', patient_name: null, patient_dob: null, date: TODAY, results: [], medicines: [], allergies: [], conditions: [], unreadable: false }
  const res = (name: string, value: number, unit: string | null, date: string | null = null) => ({ name, value, value2: null, unit, date, quote: `${name} ${value}` })

  it('converts units to the ones the rules use, and keeps old results out of today', () => {
    const f = factsFrom({ ...base, results: [res('Glucose', 180, 'mg/dL'), res('HbA1c', 7.5, '%'), res('Neutrophils', 1100, 'cells/uL'), res('Potassium', 6.1, 'mmol/L', '2026-09-01'), res('Ferritin', 12, 'ug/L')] }, 'Lab report 28 Nov', TODAY)
    const values = Object.fromEntries(f.readings.flatMap(r => r.vitals).map(v => [v.measure, v.value]))
    expect(values).toEqual({ glucose: 10, hba1c: 58, neutrophils: 1.1 })
    expect(f.lines.join(' | ')).toContain('Older results: Potassium 6.1 mmol/L (1 Sep)')
    expect(f.lines.join(' | ')).toContain('Also printed: Ferritin 12 ug/L')
    expect(f.readings[0].quote).toBe('Lab report 28 Nov: Glucose 180')
  })

  it('knows whose document it is', () => {
    const menon = patients.find(p => p.id === 'menon')!
    expect(whose({ ...base, patient_name: 'MENON, Ravi' }, menon)).toEqual({ ok: true })
    expect(whose({ ...base, patient_name: 'Joseph Okafor' }, menon)).toMatchObject({ ok: false })
    expect(whose({ ...base, patient_name: 'Ravi Menon', patient_dob: '1970-01-01' }, menon)).toMatchObject({ ok: false })
    expect(docLabel('lab_report', '2026-11-27')).toBe('Lab report 27 Nov')
  })
})

describe('live partials (found in the live run, 28 Nov)', () => {
  it("the doctor explaining an allergy does not flash an allergy note while still talking", () => {
    const s = new Session()
    s.reset('rahman')
    s.start()
    s.hear('patient', 'Can I have some co-codamol?', 4)
    s.preview('You had a reaction to codeine before')
    expect(s.state().suggestion?.text ?? '').not.toMatch(/Codeine allergy/)
  })
})

describe('documents in a visit', () => {
  it('a lab report on warfarin raises the INR lead, with where it came from', () => {
    const { s } = visitWith('menon', 'menon-inr-lab.png', 'lab_report')
    const g = s.state().suggestion
    expect(g?.text).toBe('INR 5.4 · withhold warfarin, recheck')
    expect(g?.basis.heard).toContain('Lab report 27 Nov')
    expect(s.obs).toContain('INR 5.4 (lab report 27 nov)')
    expect(s.bullets.map(b => b.text)).toContain('Lab report 27 Nov read')
  })

  it('a medicine box photo counts as taking it: ibuprofen on warfarin', () => {
    const { s } = visitWith('menon', 'nurofen-box.png', 'medicine_box')
    // Menon's INR of 3.8 is already on file (the lab email), so the note names it
    expect(s.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
  })

  it('a blood count on methotrexate: low neutrophils name the drug to hold', () => {
    const { s } = visitWith('lindqvist', 'lindqvist-fbc.png', 'lab_report')
    expect(s.state().suggestion).toMatchObject({ verb: 'Note', text: 'Neutrophils 1.1 · hold methotrexate' })
  })

  it("another patient's letter is not used, and says so first", () => {
    const { s, doc } = visitWith('menon', 'okafor-discharge-letter.pdf')
    expect(doc.status).toBe('other-patient')
    expect(s.state().suggestion?.text).toBe('Letter names J. Okafor · not used')
    expect(s.insights().some(i => i.text.startsWith('Potassium') || i.text.startsWith('Allergy:'))).toBe(false)
    // tapping "Is this J. Okafor?" (switching the record) files the same letter for him
    s.switchPatient('okafor')
    expect(s.documents[0].status).toBe('read')
    expect(s.insights().some(i => i.text === 'Allergy: penicillin · not on record')).toBe(true)
  })

  it("the right patient's letter: new allergy, a documented stop without a needless question, and the note", () => {
    const { s } = visitWith('okafor', 'okafor-discharge-letter.pdf')
    const texts = s.insights().map(i => i.text)
    expect(texts).toContain('Allergy: penicillin · not on record')
    expect(texts.some(t => /Why did you stop/.test(t))).toBe(false)
    expect(texts).toContain('Potassium 5.6 · repeat, review meds')
    const note = buildOutputs(s).note.soap.o
    expect(note).toContain('Documents: Letter 20 Nov: Potassium 5.6; eGFR 52; Stopped ramipril')
    expect(note).toContain('Recorded demo reading; check against the original.')
  })

  it('a clinical photo is attached to the note and nothing else', () => {
    const s = new Session()
    s.reset('menon')
    s.start()
    const doc = s.addDocument('rash-photo.png', 'clinical_photo')
    s.documentRead(doc.id, { status: 'photo' }, TODAY)
    expect(s.documents[0].status).toBe('photo')
    expect(s.insights()).toEqual([])
    expect(buildOutputs(s).note.soap.o).toContain('photo attached, not interpreted')
  })

  it('document facts survive a transcript fix (the visit is re-read)', () => {
    const { s } = visitWith('menon', 'menon-inr-lab.png', 'lab_report')
    s.hear('patient', 'My gums have been bleeding.', 5)
    s.correct(0, { text: 'My gums have been bleeding a lot.' })
    expect(s.state().suggestion?.text).toBe('INR 5.4 + bleeding · stop, vitamin K')
  })
})
