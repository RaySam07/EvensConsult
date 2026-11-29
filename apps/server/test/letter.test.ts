// The patient's own letter: in their language, to them by name, from what the visit decided, nothing else.
import { describe, expect, it } from 'vitest'
import { Session } from '../src/session'
import { buildOutputs } from '../src/outputs'
import { LETTER_SYSTEM, groundedLetter, letterFactsFrom, writeLetter, type LetterFacts, type LetterResult } from '../src/llm/letter'

const menonVisit = (writer?: (f: LetterFacts) => Promise<LetterResult>) => {
  const s = new Session({ writeLetter: writer })
  s.reset('menon')
  s.start()
  s.hear('patient', "I've had chest tightness for three days, worse on the stairs.", 4)
  s.hear('doctor', "Stop the ibuprofen. Paracetamol is fine if you need it. Let's do an ECG today.", 30)
  s.hear('doctor', "Come back on Tuesday morning.", 40)
  return s
}
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms))

describe('the personal letter', () => {
  it('is written from the visit facts only, in their language, with the safety-net words', async () => {
    let seen: LetterFacts | undefined
    const s = menonVisit(async f => {
      seen = f
      return { ok: true, letter: { subject: 'आज की मुलाकात', body: 'प्रिय Ravi, आज आने के लिए धन्यवाद। Stop ibuprofen. Paracetamol if needed.' }, usd: 0.0004, model: 'deepseek/deepseek-v4.1-flash' }
    })
    s.menu('end')
    expect(seen).toMatchObject({ name: 'Ravi', language: 'Hindi', plans: ['Stop ibuprofen', 'Paracetamol if needed'], tests: ['ECG'], followup: 'Tuesday morning' })
    expect(seen!.told).toContain('Chest tightness, 3 days')
    expect(seen!.safetynet.join(' ')).toMatch(/999/)
    await tick()
    expect(s.state().close?.find(c => c.id === 'letter')?.label).toBe('Letter in Hindi')
    s.gesture('tap')
    const out = buildOutputs(s)
    expect(out.letter).toMatchObject({ language: 'Hindi', subject: 'आज की मुलाकात' })
    expect(s.state().sent?.some(line => line.startsWith('Letter in Hindi'))).toBe(true)
  })

  it('a send waits for a letter still being written', async () => {
    const s = menonVisit(async () => {
      await tick(40)
      return { ok: true, letter: { subject: 'Today', body: 'Dear Ravi, stop ibuprofen.' }, usd: 0.0004, model: 'deepseek/deepseek-v4.1-flash' }
    })
    s.menu('end')
    s.gesture('tap')
    expect(s.state().status).toBe('Writing the letter…')
    await tick(80)
    expect(s.screen).toBe('sent')
    expect(s.outputs?.letter?.body).toBe('Dear Ravi, stop ibuprofen.')
  })

  it('without a writer, the plain letter in English still carries the safety-net advice', () => {
    const s = menonVisit()
    s.menu('end')
    expect(s.state().close?.find(c => c.id === 'letter')?.label).toBe('Letter in English')
    s.gesture('tap')
    const body = s.outputs!.letter!.body
    expect(body.startsWith('Dear R. Menon,')).toBe(true)
    expect(body).toContain('Please get help straight away if:')
    expect(body).toContain('• Call 999 if chest pain comes on at rest or lasts more than 15 minutes')
  })

  it('a letter naming a medicine the visit never mentioned is rejected', () => {
    const facts = letterFactsFrom({ name: 'Ravi', language: 'English', bullets: ['Chest tightness · 3 days'], plans: ['Stop ibuprofen'], orders: ['ECG'], safetynet: [] })
    expect(groundedLetter({ subject: 'x', body: 'Stop ibuprofen and start aspirin.' }, facts)).toBe(false)
    expect(groundedLetter({ subject: 'x', body: 'Please stop the ibuprofen.' }, facts)).toBe(true)
  })

  it('asks DeepSeek for strict JSON with the facts, and only facts', async () => {
    const before = process.env.OPENROUTER_API_KEY
    process.env.OPENROUTER_API_KEY = 'sk-or-test'
    let body: Record<string, unknown> = {}
    const fetch = async (_: string, init: { body: string }) => {
      body = JSON.parse(init.body)
      return { ok: true, status: 200, json: async () => ({ model: 'deepseek/deepseek-v4.1-flash', choices: [{ message: { content: JSON.stringify({ subject: 'Hi', body: 'Dear Ravi, stop ibuprofen.' }) } }], usage: { prompt_tokens: 600, completion_tokens: 300, cost: 0.0002 } }), text: async () => '' }
    }
    try {
      const facts = letterFactsFrom({ name: 'Ravi', language: 'Hindi', bullets: ['Welcome back, Ravi · last 12 Nov', 'Chest tightness · 3 days'], plans: ['Stop ibuprofen'], orders: [], safetynet: ['call 999 if chest pain comes on at rest'] })
      const r = await writeLetter(facts, { fetch })
      expect(r).toMatchObject({ ok: true, usd: 0.0002 })
      const messages = body.messages as { content: unknown }[]
      expect(messages[0].content).toBe(LETTER_SYSTEM)
      const sent = JSON.stringify(messages[1].content)
      expect(sent).toContain('Hindi')
      expect(sent).not.toContain('Welcome back') // lens bookkeeping stays out
      expect(body.response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'patient_letter', strict: true } })
    } finally {
      if (before === undefined) delete process.env.OPENROUTER_API_KEY
      else process.env.OPENROUTER_API_KEY = before
    }
  })
})
