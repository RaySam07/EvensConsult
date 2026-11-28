import { afterEach, describe, expect, it, vi } from 'vitest'
import { layout } from '../../glasses/src/lens/layout'
import { rewriteOutputs } from '../src/integrations/writer'
import { buildOutputs } from '../src/outputs'
import { Session } from '../src/session'
import type { AuditEvent } from '../src/services'
import { isolatedServices } from './isolated-services'

const DEFAULT_A = 'For the doctor to complete.'
const DICTATED = 'exertional chest tightness, to investigate'

const sessions: Session[] = []
function closeSession(env: Record<string, string | undefined> = {}, audit?: (event: AuditEvent) => void) {
  const s = new Session({}, isolatedServices({ env, ...(audit ? { audit } : {}) }))
  sessions.push(s)
  s.start()
  s.hear('doctor', "Come back on Tuesday morning and we'll go through the results.", 63)
  s.menu('end')
  return s
}

async function until(check: () => boolean) {
  for (let i = 0; i < 50 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 10))
}

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

describe('dictated assessment on the close screen', () => {
  it('fills the A field word for word from the accepted sentence shapes', () => {
    const shapes: [string, string][] = [
      [`Assessment: ${DICTATED}`, DICTATED],
      [`Assessment, ${DICTATED}`, DICTATED],
      [`Assessment is ${DICTATED}`, DICTATED],
      [`assessment ${DICTATED}`, DICTATED],
      ['Impression: Viral URTI, likely self-limiting.', 'Viral URTI, likely self-limiting.'],
      ['Impression is isolated systolic hypertension', 'isolated systolic hypertension'],
    ]
    for (const [said, expected] of shapes) {
      const s = closeSession()
      s.hear('doctor', said, 70)
      expect(s.closeAssessment).toBe(expected)
      expect(s.outputs?.note.soap.a).toBe(expected)
      expect(s.outputs?.preview).toBe(true)
    }
  })

  it('only normalises: control characters, whitespace and a 300-character cap', () => {
    const s = closeSession()
    s.hear('doctor', 'Assessment:   exertional\tchest\u0007 tightness,\n  to investigate  ', 70)
    expect(s.outputs?.note.soap.a).toBe(DICTATED)
    s.hear('doctor', `Assessment: ${'a'.repeat(400)}`, 71)
    expect(s.outputs?.note.soap.a).toHaveLength(300)
    const empty = closeSession()
    empty.hear('doctor', 'Assessment: ...', 70)
    expect(empty.closeAssessment).toBeUndefined()
    expect(empty.outputs?.note.soap.a).toBe(DEFAULT_A)
  })

  it('never becomes a transcript line, bullet, plan or order', () => {
    const s = closeSession()
    const lines = s.utterances.length
    const bullets = JSON.stringify(s.bullets)
    const plans = JSON.stringify(s.plans)
    const orders = JSON.stringify(s.orders)
    s.hear('doctor', 'Assessment: chest pain on exertion, start aspirin and order an ECG', 70)
    expect(s.utterances).toHaveLength(lines)
    expect(JSON.stringify(s.bullets)).toBe(bullets)
    expect(JSON.stringify(s.plans)).toBe(plans)
    expect(JSON.stringify(s.orders)).toBe(orders)
    expect(s.outputs?.note.soap.a).toBe('chest pain on exertion, start aspirin and order an ECG')
  })

  it('ignores patient lines and screens other than close', () => {
    const s = closeSession()
    const lines = s.utterances.length
    s.hear('patient', `Assessment: ${DICTATED}`, 70)
    expect(s.utterances).toHaveLength(lines + 1)
    expect(s.closeAssessment).toBeUndefined()
    expect(s.outputs?.note.soap.a).toBe(DEFAULT_A)

    const listening = new Session({}, isolatedServices())
    sessions.push(listening)
    listening.start()
    listening.hear('doctor', `Assessment: ${DICTATED}`, 10)
    expect(listening.utterances.at(-1)?.text).toBe(`Assessment: ${DICTATED}`)
    expect(listening.closeAssessment).toBeUndefined()
    listening.menu('end')
    expect(listening.outputs?.note.soap.a).toBe(DEFAULT_A)
  })

  it('attributes the sentence to the doctor in live auto mode on the close screen', () => {
    const s = closeSession()
    const lines = s.utterances.length
    s.heardLive(`Impression: ${DICTATED}`)
    expect(s.utterances).toHaveLength(lines)
    expect(s.outputs?.note.soap.a).toBe(DICTATED)
  })

  it('replaces the previous dictation when said again, and reset clears it', () => {
    const s = closeSession()
    s.hear('doctor', 'Assessment: first thought', 70)
    s.hear('doctor', `Assessment: ${DICTATED}`, 71)
    expect(s.outputs?.note.soap.a).toBe(DICTATED)
    s.reset()
    expect(s.closeAssessment).toBeUndefined()
    expect(buildOutputs(s).note.soap.a).toBe(DEFAULT_A)
  })

  it('writes an audit event without the assessment text', () => {
    const audit: AuditEvent[] = []
    const s = closeSession({}, event => audit.push(event))
    s.hear('doctor', `Assessment: ${DICTATED}`, 70)
    expect(audit).toContainEqual({ type: 'voice-edit', detail: 'assessment', patient: s.patient.id })
    expect(JSON.stringify(audit)).not.toContain('exertional')
  })

  it('shows "Visit note + assessment" on the lens without changing the close label', () => {
    const s = closeSession()
    expect(s.state().assessment).toBeUndefined()
    expect(layout(s.state()).texts.find(t => t.name === 'items')?.content.split('\n')[0]).toBe('▶ Visit note')
    s.hear('doctor', `Assessment: ${DICTATED}`, 70)
    const state = s.state()
    expect(state.assessment).toBe(true)
    expect(state.close?.find(i => i.id === 'note')?.label).toBe('Visit note')
    expect(layout(state).texts.find(t => t.name === 'items')?.content.split('\n')[0]).toBe('▶ Visit note + assessment')
  })

  it('leaves the outputs unchanged when no assessment is said', async () => {
    const s = closeSession()
    expect(s.outputs?.note.soap.a).toBe(DEFAULT_A)
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.note.soap.a).toBe(DEFAULT_A)
    expect(s.deliveries.find(d => d.id === 'note')?.label).toBe('Visit note')
  })

  it('keeps the dictated A when Claude rewrites the note and tries a different A', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ content: [{ text: JSON.stringify({
      soap: { s: 'Not recorded.', o: 'Not recorded.', a: 'Acute coronary syndrome.', p: 'Review Tuesday morning.' },
    }) }] }), { status: 200, headers: { 'content-type': 'application/json' } }))
    const s = closeSession({ ANTHROPIC_API_KEY: 'test-key' })
    await until(() => s.outputs?.writer === 'claude')
    s.hear('doctor', `Assessment: ${DICTATED}`, 70)
    expect(s.outputs?.writer).toBe('deterministic')
    await until(() => s.outputs?.writer === 'claude')
    expect(s.outputs?.writer).toBe('claude')
    expect(s.outputs?.note.soap.a).toBe(DICTATED)
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.writer).toBe('claude')
    expect(s.outputs?.note.soap.a).toBe(DICTATED)
  })

  it('writer.ts keeps soap.a from the deterministic output', async () => {
    const s = closeSession()
    s.hear('doctor', `Assessment: ${DICTATED}`, 70)
    const base = buildOutputs(s)
    const fake = async () => new Response(JSON.stringify({ content: [{ text: JSON.stringify({ soap: { s: 'Not recorded.', o: 'Not recorded.', a: 'Something else entirely.' } }) }] }), { status: 200 })
    const r = await rewriteOutputs(base, { ANTHROPIC_API_KEY: 'key' }, fake, { transcript: 'doctor: come back on Tuesday morning', medicines: ['Warfarin'], language: 'English' })
    expect(r.detail).toBe('claude')
    expect(r.outputs.note.soap.a).toBe(DICTATED)
  })
})
