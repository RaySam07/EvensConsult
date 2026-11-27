import { afterEach, describe, expect, it, vi } from 'vitest'
import { InMemoryStore } from '../src/memory-core'
import { Session } from '../src/session'

function services() {
  return {
    env: {} as Record<string, string | undefined>,
    writeSttPrompt() {},
    memory: new InMemoryStore(),
    readLabs: () => [],
  }
}

const sessions: Session[] = []
function closeSession() {
  const s = new Session({}, services())
  sessions.push(s)
  s.start()
  s.hear('doctor', "Come back on Tuesday morning and we'll go through the results.", 63)
  s.menu('end')
  return s
}

afterEach(async () => {
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

describe('voice edits on the close screen', () => {
  it('previews exact outputs on close and finalizes them only after the tap', async () => {
    const s = closeSession()
    expect(s.outputs?.preview).toBe(true)
    expect(s.outputs?.followup?.when).toBe('Tuesday morning')
    s.hear('doctor', 'Move follow-up to Wednesday morning', 70)
    expect(s.outputs?.preview).toBe(true)
    expect(s.outputs?.followup?.when).toBe('Wednesday morning')
    s.gesture('tap')
    await s.delivering
    expect(s.outputs?.preview).toBeUndefined()
    expect(s.outputs?.followup?.when).toBe('Wednesday morning')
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

  it('command-looking sentences are gated only on close; outside close they remain transcript', () => {
    const s = new Session({}, services())
    sessions.push(s)
    s.start()
    s.hear('doctor', 'Move follow-up to Wednesday morning', 10)
    expect(s.utterances.at(-1)?.text).toBe('Move follow-up to Wednesday morning')
    s.menu('end')
    const lines = s.utterances.length
    s.hear('patient', 'No chest pain now', 11)
    expect(s.utterances).toHaveLength(lines)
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
