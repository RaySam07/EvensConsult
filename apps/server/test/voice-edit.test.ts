import { afterEach, describe, expect, it, vi } from 'vitest'
import { InMemoryStore } from '../src/memory-core'
import { Session } from '../src/session'
import type { AuditEvent } from '../src/services'

function services(env: Record<string, string | undefined> = {}, audit?: (event: AuditEvent) => void) {
  return {
    env,
    ...(audit ? { audit } : {}),
    writeSttPrompt() {},
    memory: new InMemoryStore(),
    readLabs: () => [],
  }
}

const sessions: Session[] = []
function closeSession(env: Record<string, string | undefined> = {}, audit?: (event: AuditEvent) => void) {
  const s = new Session({}, services(env, audit))
  sessions.push(s)
  s.start()
  s.hear('doctor', "Come back on Tuesday morning and we'll go through the results.", 63)
  s.menu('end')
  return s
}

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

describe('voice edits on the close screen', () => {
  it('previews Claude-rewritten outputs before the tap and sends exactly that wording', async () => {
    let writes = 0
    vi.stubGlobal('fetch', async () => {
      writes += 1
      const visitLine = writes === 1 ? '• Next visit: Tuesday morning' : '• Next visit: Wednesday morning'
      return new Response(JSON.stringify({ content: [{ text: JSON.stringify({
        soap: { s: 'Not recorded.', o: 'Not recorded.', a: 'For the doctor to complete.', p: 'Review Tuesday morning.' },
        letterBody: `नमस्ते R. Menon,\nआज की मुलाकात का सारांश।\n${visitLine}`,
      }) }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    const audit: AuditEvent[] = []
    const s = closeSession({ ANTHROPIC_API_KEY: 'test-key' }, event => audit.push(event))
    expect(s.outputs?.preview).toBe(true)
    expect(s.outputs?.writer).toBe('deterministic')
    for (let i = 0; i < 50 && s.outputs?.writer !== 'claude'; i++) await new Promise(resolve => setTimeout(resolve, 10))
    expect(s.outputs?.writer).toBe('claude')
    expect(s.outputs?.preview).toBe(true)
    expect(s.outputs?.letter?.language).toBe('Hindi')
    s.hear('doctor', 'Move follow-up to Wednesday morning', 70)
    expect(s.outputs?.preview).toBe(true)
    expect(s.outputs?.followup?.when).toBe('Wednesday morning')
    for (let i = 0; i < 50 && s.outputs?.writer !== 'claude'; i++) await new Promise(resolve => setTimeout(resolve, 10))
    expect(s.outputs?.writer).toBe('claude')
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.preview).toBeUndefined()
    expect(s.outputs?.followup?.when).toBe('Wednesday morning')
    expect(s.outputs?.writer).toBe('claude')
    expect(audit.map(e => e.type)).toEqual(expect.arrayContaining(['close-preview', 'approve', 'delivery']))
    expect(audit.find(e => e.type === 'approve')?.writer).toBe('claude')
    expect(audit.some(e => e.type === 'close-preview' && e.writer === 'claude')).toBe(true)
  })

  it('blocks a declined visit until consent is given', () => {
    const s = new Session({ requireConsent: true }, services())
    sessions.push(s)
    s.start()
    expect(s.screen).toBe('brief')
    expect(s.state().status).toBe('Consent needed')
  expect(s.state().consent).toBe('needed')
    s.consent(false)
    s.start()
    expect(s.screen).toBe('brief')
    expect(s.state().status).toBe('Consent declined')
  expect(s.state().consent).toBe('declined')
    s.consent(true)
    s.start()
    expect(s.screen).toBe('listen')
    s.menu('end')
  })

  it('moves the follow-up without putting the command in the transcript or bullets', () => {
    const s = closeSession()
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Tuesday am')
    const lines = s.utterances.length
    const bullets = s.bullets.length
    s.hear('doctor', 'Move follow-up to Wednesday morning', 70)
    expect(s.utterances).toHaveLength(lines)
    expect(s.bullets).toHaveLength(bullets)
    expect(s.followup).toBe('Wednesday morning')
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Wednesday am')
    s.hear('doctor', 'Move follow-up to Wednesday pm', 71)
    expect(s.followup).toBe('Wednesday afternoon')
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Wednesday pm')
    s.hear('doctor', 'Move it to Thursday morning', 72)
    expect(s.followup).toBe('Thursday morning')
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Thursday am')
    s.hear('doctor', 'Move it to Thursday at 10:30 am', 73)
    expect(s.followup).toBe('Thursday 10:30 am')
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Thursday 10:30 am')
    s.hear('doctor', 'Move it to Thursday at 2', 74)
    expect(s.followup).toBe('Thursday 2:00 pm')
  })

  it('“no letter” removes the letter from the close list and the outputs', async () => {
    const s = closeSession()
    s.hear('doctor', 'No letter', 70)
    expect(s.state().close?.some(i => i.id === 'letter')).toBe(false)
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.letter).toBeUndefined()
    expect(s.deliveries.some(d => d.id === 'letter')).toBe(false)
    expect(s.deliveries.map(d => d.status)).toEqual(['demo', 'demo'])
  })

  it('“add CBC” adds the order to the close list and the outputs', async () => {
    const s = closeSession()
    expect(s.state().close?.some(i => i.id === 'orders')).toBe(false)
    s.hear('doctor', 'Add CBC', 70)
    expect(s.utterances.map(u => u.text)).not.toContain('Add CBC')
    expect(s.state().close?.find(i => i.id === 'orders')?.label).toBe('CBC order')
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.orders).toEqual(['CBC for R. Menon'])
    expect(s.deliveries.find(d => d.id === 'orders')?.status).toBe('demo')
  })

  it('command-looking sentences are gated by close state, recognized target and doctor speaker', () => {
    const s = new Session({}, services())
    sessions.push(s)
    s.start()
    s.hear('doctor', 'Move follow-up to Wednesday morning', 10)
    expect(s.utterances.at(-1)?.text).toBe('Move follow-up to Wednesday morning')
    s.menu('end')
    const lines = s.utterances.length
    s.hear('patient', 'No chest pain now', 11)
    expect(s.utterances).toHaveLength(lines + 1)
    expect(s.utterances.at(-1)?.speaker).toBe('patient')
    expect(s.utterances.at(-1)?.text).toBe('No chest pain now')
    s.hear('doctor', 'No chest pain now', 12)
    expect(s.utterances).toHaveLength(lines + 2)
    expect(s.utterances.at(-1)?.text).toBe('No chest pain now')
    s.hear('doctor', 'No blood in stool', 13)
    expect(s.utterances).toHaveLength(lines + 3)
    expect(s.closeWanted('orders')).toBe(true)

    const audit: AuditEvent[] = []
    const close = closeSession({}, event => audit.push(event))
    expect(close.state().close?.some(i => i.id === 'letter')).toBe(true)
    const closeLines = close.utterances.length
    close.hear('patient', 'No letter', 70)
    expect(close.utterances).toHaveLength(closeLines + 1)
    expect(close.state().close?.some(i => i.id === 'letter')).toBe(true)
    close.hear('patient', 'Add CBC', 71)
    expect(close.state().close?.some(i => i.id === 'orders')).toBe(false)
    close.hear('doctor', 'No letter', 72)
    expect(close.utterances).toHaveLength(closeLines + 2)
    expect(close.state().close?.some(i => i.id === 'letter')).toBe(false)
    expect(audit.some(e => e.type === 'voice-edit' && e.detail === 'omit outputs')).toBe(true)
    close.hear('doctor', 'Add letter and CBC', 73)
    expect(close.state().close?.some(i => i.id === 'letter')).toBe(true)
    expect(close.state().close?.find(i => i.id === 'orders')?.label).toBe('CBC order')

    const live = closeSession()
    const liveLines = live.utterances.length
    live.heardLive('No letter')
    expect(live.utterances).toHaveLength(liveLines)
    expect(live.state().close?.some(i => i.id === 'letter')).toBe(false)
    live.heardLive('No blood in stool')
    expect(live.utterances.at(-1)?.speaker).toBe('patient')
    expect(live.utterances.at(-1)?.text).toBe('No blood in stool')
  })

  it('ending a replay early cancels the rest of the script but leaves the close screen live', () => {
    vi.useFakeTimers()
    try {
      const s = new Session({ replay: 'menon' }, services())
      sessions.push(s)
      s.start()
      s.menu('end')
      vi.advanceTimersByTime(120000)
      expect(s.utterances).toEqual([])
      expect(s.listening).toBe(true)
      s.hear('doctor', 'Add CBC', 1)
      expect(s.state().close?.find(i => i.id === 'orders')?.label).toBe('CBC order')
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancelling every output is honest rather than claiming a send', async () => {
    const s = closeSession()
    s.hear('doctor', 'No note', 70)
    s.hear('doctor', 'No follow-up', 71)
    s.hear('doctor', 'No letter', 72)
    expect(s.state().close).toEqual([])
    s.gesture('tap')
    await s.delivering
    expect(s.deliveries).toEqual([])
    expect(s.state().sentTitle).toBe('Nothing selected')
  })
})
