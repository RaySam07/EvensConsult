import { afterEach, describe, expect, it } from 'vitest'
import type { Sink } from '../src/delivery'
import { loadVisit } from '../src/engine/rules'
import { InMemoryStore } from '../src/memory-core'
import { isolatedServices } from './isolated-services'
import { Session } from '../src/session'

const sessions: Session[] = []
function session(opts: ConstructorParameters<typeof Session>[0] = {}, services?: ConstructorParameters<typeof Session>[1]) {
  const s = new Session(opts, services ?? isolatedServices())
  sessions.push(s)
  return s
}

afterEach(async () => {
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

function playAndSend(s: Session) {
  s.start()
  for (const u of loadVisit('menon').utterances) s.hear(u.speaker, u.text, u.at)
  s.menu('end')
  s.gesture('tap')
}

function countingSinks(failLetterOnce = false): { sinks: Sink[]; calls: Record<string, number> } {
  const calls: Record<string, number> = {}
  const sinks: Sink[] = (['note', 'followup', 'letter', 'orders'] as const).map(id => ({
    id,
    async deliver() {
      calls[id] = (calls[id] ?? 0) + 1
      if (id === 'letter' && (!failLetterOnce || calls[id] === 1)) throw new Error('mail down')
      return { status: 'sent' as const }
    },
  }))
  return { sinks, calls }
}

describe('delivery', () => {
  it('marks the demo honestly after a full visit', async () => {
    const s = session()
    playAndSend(s)
    await s.delivering
    expect(s.deliveries.map(d => d.status)).toEqual(['demo', 'demo', 'demo', 'demo'])
    const state = s.state()
    expect(state.sentTitle).toBe('Demo · nothing sent')
    expect(state.sent!.length).toBeLessThanOrEqual(4)
    for (const line of state.sent!) expect(line.length).toBeLessThanOrEqual(36)
    expect(state.sent!.some(line => line.includes('…'))).toBe(false)
  })

  it('turns a rejected sink into a failed delivery without losing the others', async () => {
    const { sinks } = countingSinks()
    const s = session({ sinks })
    playAndSend(s)
    await s.delivering
    expect(s.deliveries.find(d => d.id === 'letter')).toMatchObject({ status: 'failed', detail: 'mail down' })
    expect(s.deliveries.filter(d => d.status === 'sent')).toHaveLength(3)
    expect(s.state().sentTitle).toBe('3 sent · 1 failed')
  })

  it('retries only failed sinks from the sent screen', async () => {
    const { sinks, calls } = countingSinks(true)
    const s = session({ sinks })
    playAndSend(s)
    await s.delivering
    expect(s.deliveries.find(d => d.id === 'letter')?.status).toBe('failed')
    s.gesture('up')
    await s.delivering
    expect(calls.letter).toBe(2)
    for (const id of ['note', 'followup', 'orders']) expect(calls[id]).toBe(1)
    expect(s.deliveries.every(d => d.status === 'sent')).toBe(true)
    expect(s.state().sentTitle).not.toContain('failed')
    s.gesture('tap')
    expect(s.patient.id).toBe('patel')
    expect(s.screen).toBe('brief')
  })

  it('never names retired workspace apps from brief to sent', async () => {
    const s = session()
    const seen: string[] = [JSON.stringify(s.state())]
    s.start()
    seen.push(JSON.stringify(s.state()))
    for (const u of loadVisit('menon').utterances) s.hear(u.speaker, u.text, u.at)
    s.menu('end')
    seen.push(JSON.stringify(s.state()))
    s.gesture('tap')
    await s.delivering
    seen.push(JSON.stringify(s.state()), JSON.stringify(s.outputs))
    expect(seen.join('\n')).not.toMatch(new RegExp(['Do' + 'cs', 'Sl' + 'ack'].join('|')))
  })

  it('keeps one sink instance across retry but makes a fresh one for the next visit', async () => {
    let made = 0
    let letterCalls = 0
    const services = {
      env: {},
      writeSttPrompt() {},
      memory: new InMemoryStore(),
      sinks() {
        made++
        return (['note', 'followup', 'letter', 'orders'] as const).map(id => ({
          id,
          async deliver() {
            if (id === 'letter') {
              letterCalls++
              if (letterCalls === 1) throw new Error('mail down')
            }
            return { status: 'sent' as const }
          },
        }))
      },
    }
    const s = session({}, services)
    playAndSend(s)
    await s.delivering
    expect(made).toBe(1)
    expect(s.deliveries.find(d => d.id === 'letter')?.status).toBe('failed')
    s.gesture('up')
    await s.delivering
    expect(made).toBe(1)
    expect(letterCalls).toBe(2)
    s.gesture('tap')
    s.start()
    s.menu('end')
    s.gesture('tap')
    await s.delivering
    expect(made).toBe(2)
    expect(letterCalls).toBe(3)
  })

  it('labels the letter in the language the output actually uses', () => {
    const s = session()
    s.start()
    s.menu('end')
    expect(s.state().close?.find(c => c.id === 'letter')?.label).toBe('Letter in English')
  })
})
