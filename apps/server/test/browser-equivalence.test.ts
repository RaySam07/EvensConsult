import { describe, expect, it, vi, afterEach } from 'vitest'
import type { LensState } from '../../../packages/protocol/index'
import { Session } from '../src/session'
import { loadVisit, visits } from '../src/engine/rules-data'
import { nodeServices } from '../src/node-services'
import { defaultServices as browserServices } from '../src/platform-services.browser'
import type { SessionServices } from '../src/services'

function snapshot(state: LensState) {
  return JSON.parse(JSON.stringify(state)) as LensState
}

function sequence(services: SessionServices, name: string) {
  const session = new Session({}, services)
  const visit = loadVisit(name)
  const states: LensState[] = []
  session.reset(visit.patient)
  states.push(snapshot(session.state()))
  session.start()
  states.push(snapshot(session.state()))
  for (const u of visit.utterances) {
    session.hear(u.speaker, u.text, u.at)
    states.push(snapshot(session.state()))
  }
  session.reset(visit.patient)
  return states
}

describe('browser/server session equivalence', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  for (const name of ['menon', 'allergy', 'redflag', 'missing', 'control']) {
    it(`${name}: browser services produce the same LensState sequence as Node services`, () => {
      process.env.MEMORY = 'off'
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-11-27T09:30:00Z'))
      const node = sequence(nodeServices(), name)
      const browser = sequence(browserServices(), name)
      expect(browser).toEqual(node)
      expect(browser.length).toBe(visits[name].utterances.length + 2)
    })
  }
})
