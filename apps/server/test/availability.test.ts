import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { LensState } from '../../../packages/protocol/index'
import busyFixture from '../../../packages/fixtures/calendar-busy.json'
import { layout } from '../../glasses/src/lens/layout'
import { availabilityText, confirmedFollowup, demoAvailability, followupCalendar, followupDay } from '../src/engine/availability'
import { loadVisit } from '../src/engine/rules-data'
import { calendarAvailability, resolveFollowup, zonedRfc3339 } from '../src/integrations/google'
import { availabilityService } from '../src/integrations/runtime'
import { Session } from '../src/session'
import type { AvailabilityResult } from '../src/services'
import { isolatedServices } from './isolated-services'

const TOKEN_FILE = join(tmpdir(), `even-consult-availability-${process.pid}.json`)
const env = { CLINIC_TZ: 'Asia/Dubai', GOOGLE_TOKEN_FILE: TOKEN_FILE }
const FRIDAY = new Date('2026-11-27T12:00:00Z') // Friday; "Tuesday" is 1 Dec 2026
const COME_BACK = "Come back on Tuesday morning and we'll go through the results."

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }))
}

function freeBusy(busy: { start: string; end: string }[]) {
  const calls: { url: string; method?: string; body: any }[] = []
  const fake = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method, body: JSON.parse(String(init?.body)) })
    return json({ kind: 'calendar#freeBusy', calendars: { primary: { busy } } })
  }
  return { calls, fake }
}

/** A checkAvailability whose answers the test releases by hand, to prove ordering and staleness. */
function deferred() {
  const calls: { when: string; resolve: (r: AvailabilityResult | undefined) => void }[] = []
  const check = (when: string) => new Promise<AvailabilityResult | undefined>(resolve => calls.push({ when, resolve }))
  return { calls, check }
}

async function flush() {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

const sessions: Session[] = []
function listening(checkAvailability?: (when: string) => Promise<AvailabilityResult | undefined>) {
  const s = new Session({}, isolatedServices(checkAvailability ? { checkAvailability } : {}))
  sessions.push(s)
  s.start()
  return s
}

const BUSY_THEN_FREE: AvailabilityResult = { requested: 'Tue 09:00', free: false, suggestion: '09:30', source: 'Calendar' }

beforeEach(() => {
  mkdirSync(dirname(TOKEN_FILE), { recursive: true })
  writeFileSync(TOKEN_FILE, JSON.stringify({ access_token: 'fake-access', refresh_token: 'fake-refresh', expires_at: Date.now() + 3_600_000 }))
})

afterEach(async () => {
  rmSync(TOKEN_FILE, { force: true })
  vi.useRealTimers()
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

describe('Calendar freeBusy availability (fake fetch)', () => {
  it('asks freeBusy for the primary calendar with RFC 3339 times in the clinic timezone', async () => {
    const { calls, fake } = freeBusy([])
    const r = await calendarAvailability(fake, env, 'Tuesday morning', FRIDAY)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://www.googleapis.com/calendar/v3/freeBusy')
    expect(calls[0].method).toBe('POST')
    // Same start and one-hour duration as calendarInsert's event; three later 30-minute starts.
    expect(calls[0].body).toEqual({ timeMin: '2026-12-01T09:00:00+04:00', timeMax: '2026-12-01T11:30:00+04:00', timeZone: 'Asia/Dubai', items: [{ id: 'primary' }] })
    expect(r).toEqual({ requested: 'Tue 09:00', free: true, source: 'Calendar' })
  })

  it('uses the offset of CLINIC_TZ on that date, never the server timezone', async () => {
    const winter = freeBusy([])
    await calendarAvailability(winter.fake, { ...env, CLINIC_TZ: 'America/New_York' }, 'Tuesday morning', FRIDAY)
    expect(winter.calls[0].body.timeMin).toBe('2026-12-01T09:00:00-05:00')
    expect(Date.parse(winter.calls[0].body.timeMin)).toBe(Date.UTC(2026, 11, 1, 14, 0))
    const summer = freeBusy([])
    await calendarAvailability(summer.fake, { ...env, CLINIC_TZ: 'America/New_York' }, 'Tuesday 2:00 pm', new Date('2026-07-01T12:00:00Z'))
    expect(summer.calls[0].body.timeMin).toBe('2026-07-07T14:00:00-04:00')
    expect(zonedRfc3339('2026-12-01T09:00:00', 'Asia/Kolkata')).toBe('2026-12-01T09:00:00+05:30')
    // The day edge is the clinic's: 23:30Z on 27 Nov is already 28 Nov in Dubai.
    const edge = freeBusy([])
    await calendarAvailability(edge.fake, env, 'Tomorrow morning', new Date('2026-11-27T23:30:00Z'))
    expect(edge.calls[0].body.timeMin).toBe('2026-11-29T09:00:00+04:00')
  })

  it('offers the next free 30-minute start when the requested slot is busy', async () => {
    const { fake } = freeBusy([{ start: '2026-12-01T05:00:00Z', end: '2026-12-01T05:30:00Z' }]) // 09:00-09:30 Dubai
    const r = await calendarAvailability(fake, env, 'Tuesday morning', FRIDAY)
    expect(r).toEqual(BUSY_THEN_FREE)
    expect(availabilityText(r!)).toBe('Tue 09:00 busy · 09:30 free')
  })

  it('makes no suggestion when every candidate is busy, and stays on the same day', async () => {
    const { fake } = freeBusy([{ start: '2026-12-01T04:00:00Z', end: '2026-12-01T08:00:00Z' }]) // 08:00-12:00 Dubai
    const r = await calendarAvailability(fake, env, 'Tuesday morning', FRIDAY)
    expect(r).toEqual({ requested: 'Tue 09:00', free: false, source: 'Calendar' })
    expect(availabilityText(r!)).toBe('Tue 09:00 busy')
    const late = freeBusy([])
    await calendarAvailability(late.fake, env, 'Tuesday 11:30 pm', FRIDAY)
    expect(late.calls[0].body.timeMin).toBe('2026-12-01T23:30:00+04:00')
    expect(late.calls[0].body.timeMax).toBe('2026-12-02T00:30:00+04:00')
  })

  it('returns nothing on an error, a timeout or a malformed reply', async () => {
    expect(await calendarAvailability(async () => json({ error: 'backend' }, 500), env, 'Tuesday morning', FRIDAY)).toBeUndefined()
    expect(await calendarAvailability(async () => json({ calendars: { primary: { errors: [{ reason: 'notFound' }] } } }), env, 'Tuesday morning', FRIDAY)).toBeUndefined()
    expect(await calendarAvailability(async () => json({ calendars: {} }), env, 'Tuesday morning', FRIDAY)).toBeUndefined()
    expect(await calendarAvailability(async () => json({ calendars: { primary: { busy: [{ start: 'soon' }] } } }), env, 'Tuesday morning', FRIDAY)).toBeUndefined()
    const hanging = (_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    const started = Date.now()
    expect(await calendarAvailability(hanging, env, 'Tuesday morning', FRIDAY, 30)).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('puts nothing on the lens when the Calendar check fails or times out', async () => {
    const failing = listening(when => calendarAvailability(async () => json({ error: 'backend' }, 503), env, when, FRIDAY))
    failing.hear('doctor', COME_BACK, 10)
    await new Promise(resolve => setTimeout(resolve, 20))
    const hanging = (_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    const slow = listening(when => calendarAvailability(hanging, env, when, FRIDAY, 20))
    slow.hear('doctor', COME_BACK, 10)
    await new Promise(resolve => setTimeout(resolve, 60))
    for (const s of [failing, slow]) {
      expect(s.state().status).toBe('● Listening')
      expect('availability' in s.state()).toBe(false)
      expect(s.followup).toBe('Tuesday morning')
    }
  })
})

describe('availability on the lens', () => {
  it('shows the slot in the listen status, never as a bullet or in the outputs', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('patient', 'The tightness comes when I climb stairs', 5)
    const bullets = JSON.stringify(s.bullets)
    s.hear('doctor', COME_BACK, 10)
    expect(calls.map(c => c.when)).toEqual(['Tuesday morning'])
    expect(s.state().status).toBe('● Listening')
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    const state = s.state()
    expect(state.status).toBe('● Tue 09:00 busy · 09:30 free')
    expect(state.status.length).toBeLessThanOrEqual(30)
    expect(state.availability).toEqual({ text: 'Tue 09:00 busy · 09:30 free', source: 'Calendar' })
    expect(layout(state).texts.find(t => t.name === 'status')?.content).toBe('● Tue 09:00 busy · 09:30 free')
    expect(JSON.stringify(s.bullets)).toBe(bullets)
    s.menu('end')
    expect(JSON.stringify(s.outputs)).not.toContain('busy')
    expect(s.state().status).toBe('Close visit?')
  })

  it('clears after about 45 seconds of visit time', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FRIDAY)
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('doctor', COME_BACK, 10)
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    vi.advanceTimersByTime(44_000)
    expect(s.state().status).toBe('● Tue 09:00 busy · 09:30 free')
    vi.advanceTimersByTime(2_000)
    expect(s.state().status).toBe('● Listening')
    expect(s.state().availability).toBeUndefined()
  })

  it('ignores a stale answer that arrives after the follow-up changed or the visit moved on', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('doctor', COME_BACK, 10)
    s.hear('doctor', 'Actually, come back on Wednesday morning instead.', 20)
    expect(calls.map(c => c.when)).toEqual(['Tuesday morning', 'Wednesday morning'])
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    expect(s.state().status).toBe('● Listening')
    expect(s.state().availability).toBeUndefined()
    calls[1].resolve({ requested: 'Wed 09:00', free: true, source: 'Calendar' })
    await flush()
    expect(s.state().status).toBe('● Wed 09:00 free')

    const late = deferred()
    const sent = listening(late.check)
    sent.hear('doctor', COME_BACK, 10)
    sent.menu('end')
    sent.gesture('tap')
    late.calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    expect(sent.screen).toBe('sent')
    expect(sent.state().availability).toBeUndefined()
  })

  it('a doctor time confirms the slot and survives a transcript-correction rebuild', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('patient', 'The tightness comes when I climb stairs', 5)
    s.hear('doctor', COME_BACK, 10)
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    s.hear('doctor', '9:30 then', 14)
    expect(s.followup).toBe('Tuesday 9:30 am')
    expect(s.state().status).toBe('● Listening')
    expect(s.state().availability).toBeUndefined()
    expect(calls).toHaveLength(1) // a confirmation does not ask again

    s.correct(0, { text: 'The tightness comes when I climb the stairs' })
    expect(s.followup).toBe('Tuesday 9:30 am')
    s.menu('end')
    expect(s.state().close?.find(i => i.id === 'followup')?.label).toBe('Follow-up Tuesday 9:30 am')
    expect(s.outputs?.followup?.when).toBe('Tuesday 9:30 am')
  })

  it('drops a confirmation the corrected transcript no longer supports', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('doctor', COME_BACK, 10)
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    s.hear('doctor', "Let's do 9:30.", 14)
    expect(s.followup).toBe('Tuesday 9:30 am')
    s.correct(1, { speaker: 'patient' })
    expect(s.followup).toBe('Tuesday morning')
    s.correct(1, { speaker: 'doctor' })
    expect(s.followup).toBe('Tuesday morning')
  })

  it('a patient line, a dosing time or a different day never confirms', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('doctor', COME_BACK, 10)
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    s.hear('patient', 'Could I come at 9:30?', 12)
    s.hear('doctor', 'Take the paracetamol at 8 pm.', 13)
    s.hear('doctor', 'Wednesday at 9:30 would also work.', 14)
    expect(s.followup).toBe('Tuesday morning')
    expect(s.state().status).toBe('● Tue 09:00 busy · 09:30 free')
  })

  it('a later "come back" line or a close-screen move still wins', async () => {
    const { calls, check } = deferred()
    const s = listening(check)
    s.hear('doctor', COME_BACK, 10)
    calls[0].resolve(BUSY_THEN_FREE)
    await flush()
    s.hear('doctor', '9:30 then', 14)
    s.hear('doctor', 'On second thought, come back on Thursday afternoon.', 20)
    expect(s.followup).toBe('Thursday afternoon')
    expect(calls.map(c => c.when)).toEqual(['Tuesday morning', 'Thursday afternoon'])

    const moved = listening(deferred().check)
    moved.hear('doctor', COME_BACK, 10)
    moved.menu('end')
    moved.hear('doctor', 'Move follow-up to Wednesday morning', 30)
    expect(moved.followup).toBe('Wednesday morning')
  })

  it('changes nothing when no availability service is configured', () => {
    const s = listening()
    s.hear('doctor', COME_BACK, 10)
    s.hear('doctor', '9:30 then', 14)
    expect(s.followup).toBe('Tuesday morning')
    expect(s.state().status).toBe('● Listening')
    expect('availability' in s.state()).toBe(false)

    // A service that never answers leaves every lens state of a scripted visit identical.
    const states = (svc?: (when: string) => Promise<AvailabilityResult | undefined>) => {
      const v = listening(svc)
      const visit = loadVisit('menon')
      v.reset(visit.patient)
      v.start()
      const seen: LensState[] = []
      for (const u of visit.utterances) {
        v.hear(u.speaker, u.text, u.at)
        seen.push({ ...v.state(), clock: '' })
      }
      return JSON.stringify(seen)
    }
    expect(states(async () => undefined)).toBe(states())
  })

  it('configures the service only from CONSULT_AVAILABILITY', async () => {
    expect(availabilityService({}, async () => json({}))).toBeUndefined()
    expect(availabilityService({ CONSULT_AVAILABILITY: 'yes' }, async () => json({}))).toBeUndefined()
    const demo = availabilityService({ CONSULT_AVAILABILITY: 'demo' }, async () => { throw new Error('no network in demo') })
    expect((await demo!('Tuesday morning'))?.source).toBe('Demo')
    let fetched = 0
    const notConnected = availabilityService({ CONSULT_AVAILABILITY: 'calendar', GOOGLE_TOKEN_FILE: join(tmpdir(), `even-consult-none-${process.pid}.json`) }, async () => { fetched++; return json({}) })
    expect(await notConnected!('Tuesday morning')).toBeUndefined()
    expect(fetched).toBe(0)
  })
})

describe('demo availability and confirmation helpers', () => {
  it('computes demo results from the fixture and labels them Demo', async () => {
    const now = () => FRIDAY
    expect(busyFixture.busy.tuesday).toEqual([['09:00', '09:30'], ['11:00', '12:00']])
    expect(await demoAvailability({ now })('Tuesday morning')).toEqual({ requested: 'Tue 09:00', free: false, suggestion: '09:30', source: 'Demo' })
    expect(await demoAvailability({ now })('Thursday morning')).toEqual({ requested: 'Thu 09:00', free: false, source: 'Demo' })
    expect(await demoAvailability({ now })('Tuesday 2:00 pm')).toEqual({ requested: 'Tue 14:00', free: true, source: 'Demo' })
    // Swap the fixture and the answer follows it: nothing is hard-coded.
    expect(await demoAvailability({ now, busy: { busy: { tuesday: [] } } })('Tuesday morning')).toEqual({ requested: 'Tue 09:00', free: true, source: 'Demo' })
    expect(await demoAvailability({ now, busy: { busy: { tuesday: [['09:00', '10:00']] } } })('Tuesday morning')).toEqual({ requested: 'Tue 09:00', free: false, suggestion: '10:00', source: 'Demo' })

    const s = listening(demoAvailability({ now }))
    s.hear('doctor', COME_BACK, 10)
    await flush()
    expect(s.state().availability).toEqual({ text: 'Tue 09:00 busy · 09:30 free', source: 'Demo' })
  })

  it('reads only explicit clock times for the same day', () => {
    expect(followupDay('Tuesday morning')).toBe('Tuesday')
    expect(followupDay('Next week 10:00 am')).toBe('Next week')
    expect(confirmedFollowup('Tuesday', '9:30 then')).toBe('Tuesday 9:30 am')
    expect(confirmedFollowup('Tuesday', "Let's do 9:30.")).toBe('Tuesday 9:30 am')
    expect(confirmedFollowup('Tuesday', 'How about 2:30?')).toBe('Tuesday 2:30 pm')
    expect(confirmedFollowup('Tuesday', 'Make it 10:30 a.m.')).toBe('Tuesday 10:30 am')
    expect(confirmedFollowup('Tomorrow', '9:30 then')).toBe('Tomorrow 9:30 am')
    expect(confirmedFollowup('Tuesday', 'Tuesday at 9:30 is fine')).toBe('Tuesday 9:30 am')
    for (const line of ['Sounds good', 'See you in the morning', 'Take two tablets at 9:30', 'Wednesday at 9:30', 'Your BP is 138 over 86']) {
      expect(confirmedFollowup('Tuesday', line)).toBeUndefined()
    }
  })
})

describe('close screen follow-up on the lens', () => {
  function closeState(label: string): LensState {
    return { screen: 'close', status: 'Close visit?', clock: '01:13', bullets: [], close: [{ id: 'note', label: 'Visit note', app: 'Notion + Gmail' }, { id: 'followup', label, app: 'Calendar' }] }
  }

  it('shortens the weekday only when the label outgrows the column', () => {
    const rows = (label: string) => layout(closeState(label)).texts.find(t => t.name === 'items')?.content.split('\n')[1]
    expect(rows('Follow-up Tuesday 9:30 am')).toBe('▶ Follow-up Tue 9:30 am')
    expect(rows('Follow-up Wednesday 10:30 am')).toBe('▶ Follow-up Wed 10:30 am')
    expect(rows('Follow-up Tuesday am')).toBe('▶ Follow-up Tuesday am')
    expect(rows('Follow-up Next week')).toBe('▶ Follow-up Next week')
    for (const label of ['Follow-up Tuesday 9:30 am', 'Follow-up Wednesday 10:30 am']) expect(rows(label)?.includes('…')).toBe(false)
  })
})

describe('follow-up dates in months', () => {
  it('books "in N months" that many calendar months ahead, not today', () => {
    expect(followupCalendar('In 3 months', 'Review', FRIDAY).date).toBe('2027-02-27')
    expect(followupCalendar('In 1 month 10:00 am', 'Review', FRIDAY).date).toBe('2026-12-27')
    expect(followupCalendar('In 1 month', 'Review', new Date('2027-01-31T08:00:00Z')).date).toBe('2027-02-28')
    expect(resolveFollowup('In 6 months', FRIDAY).start.dateTime).toBe('2027-05-27T09:00:00')
  })
})
