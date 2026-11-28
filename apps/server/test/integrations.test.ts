import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { VisitOutputs } from '../../../packages/protocol/index'
import { inboxMessages } from '../src/engine/rules-data'
import { patients } from '../src/engine/rules-data'
import { buildEmail, buildIcs, calendarConsults, calendarInsert, gmailLabs, resolveFollowup } from '../src/integrations/google'
import { createNotionVisit, readNotionLastVisit } from '../src/integrations/notion'
import { integrationSinks, refreshIntegrationReads } from '../src/integrations/runtime'
import { rewriteOutputs } from '../src/integrations/writer'
import { demoSinks } from '../src/delivery'
import { InMemoryStore } from '../src/memory-core'
import { Session } from '../src/session'

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }))
}

function outputs(): VisitOutputs {
  return {
    note: {
      title: 'Visit · R. Menon · 27 Nov',
      soap: { s: 'Chest tightness, took ibuprofen.', o: 'BP 138/86.', a: 'For the doctor to complete.', p: 'Stop ibuprofen; ECG today.' },
      codes: ['ICD-10-CM R07.9 · Chest pain'],
    },
    followup: { title: 'Follow-up · R. Menon', when: 'Tuesday morning' },
    letter: { language: 'English', to: 'patient@example.com', subject: "Summary of today's visit", body: 'Dear Mr Menon' },
    orders: ['ECG for R. Menon'],
  }
}

const TEST_GOOGLE_TOKEN_FILE = join(tmpdir(), `even-consult-google-${process.pid}.json`)

const env = {
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  CLINIC_TZ: 'Asia/Dubai',
  CLINIC_EMAIL: 'clinic@example.com',
  NURSE_EMAIL: 'nurse@example.com',
  PATIENT_EMAIL_OVERRIDE: 'patient.demo@example.com',
  NOTION_TOKEN: 'notion-token',
  NOTION_DATABASE_ID: 'database-id',
  LAB_SENDER: 'results@citylab.example',
  GOOGLE_TOKEN_FILE: TEST_GOOGLE_TOKEN_FILE,
}

beforeEach(() => {
  mkdirSync(dirname(TEST_GOOGLE_TOKEN_FILE), { recursive: true })
  writeFileSync(TEST_GOOGLE_TOKEN_FILE, JSON.stringify({ access_token: 'fake-access', refresh_token: 'fake-refresh', expires_at: Date.now() + 3_600_000 }))
})

afterEach(() => {
  rmSync(TEST_GOOGLE_TOKEN_FILE, { force: true })
})

describe('integration request shapes', () => {
  it('builds valid base64url RFC 2822 mail with UTF-8 content', () => {
    const raw = buildEmail({ to: 'x@example.com', subject: 'आपकी विज़िट', body: 'शरीर · हिंदी' })
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/)
    const mime = Buffer.from(raw, 'base64url').toString('utf8')
    expect(mime).toContain('To: x@example.com')
    expect(mime).toContain('MIME-Version: 1.0')
    expect(mime).toContain('Content-Type: text/plain; charset="UTF-8"')
    const longBody = buildEmail({ to: 'x@example.com', subject: 'long', body: 'x'.repeat(200) })
    const longMime = Buffer.from(longBody, 'base64url').toString('utf8')
    expect(longMime.split('\r\n').filter(line => line.length > 76 && !line.startsWith('Subject:'))).toEqual([])
    const injected = buildEmail({ to: 'x@example.com', subject: 'Visit\r\nBcc: attacker@example.com', body: 'body' })
    const injectedMime = Buffer.from(injected, 'base64url').toString('utf8')
    expect(injectedMime).not.toMatch(/\r\nBcc: attacker@example\.com/)
    expect(() => buildEmail({ to: 'x@example.com\r\nBcc: attacker@example.com', subject: 'x', body: 'x' })).toThrow('safe email')
  })

  it('resolves Tuesday morning to the next Tuesday 09:00 in the clinic timezone', () => {
    const r = resolveFollowup('Tuesday morning', new Date('2026-11-27T12:00:00Z'), 'Asia/Dubai')
    expect(r.start).toEqual({ dateTime: '2026-12-01T09:00:00', timeZone: 'Asia/Dubai' })
    const ics = buildIcs('Follow-up · R. Menon', 'Tuesday morning', env)
    expect(ics).toContain('METHOD:REQUEST')
    expect(ics).toContain('DTSTART;TZID=Asia/Dubai:')
    const escaped = buildIcs('Follow-up, urgent; bring results\nNo injection', 'Tuesday morning', env)
    expect(escaped).toContain('SUMMARY:Follow-up\\, urgent\\; bring results\\nNo injection')
    expect(escaped).not.toContain('SUMMARY:Follow-up, urgent')
  })

  it('resolves relative follow-ups in the clinic timezone, not the server timezone', () => {
    const edge = new Date('2026-11-27T23:30:00Z') // already 28 Nov in Asia/Dubai
    expect(resolveFollowup('Tomorrow morning', edge, 'Asia/Dubai').start.dateTime).toBe('2026-11-29T09:00:00')
    expect(resolveFollowup('Next week', edge, 'Asia/Dubai').start.dateTime).toBe('2026-12-05T09:00:00')
    expect(resolveFollowup('In two weeks', edge, 'Asia/Dubai').start.dateTime).toBe('2026-12-12T09:00:00')
    expect(resolveFollowup('Tuesday 2:00 pm', edge, 'Asia/Dubai').start.dateTime).toBe('2026-12-01T14:00:00')
    expect(resolveFollowup('Tuesday 10:30 am', edge, 'Asia/Dubai').end.dateTime).toBe('2026-12-01T11:30:00')
    expect(resolveFollowup('Tuesday 11:30 pm', edge, 'Asia/Dubai').end.dateTime).toBe('2026-12-02T00:30:00')
  })

  it('posts a Calendar event with the resolved start and timezone while deduplicating concurrent refreshes', async () => {
    writeFileSync(TEST_GOOGLE_TOKEN_FILE, JSON.stringify({ access_token: 'expired-access', refresh_token: 'fake-refresh', expires_at: Date.now() - 1000 }))
    const calls: { url: string; body?: unknown }[] = []
    let tokenCalls = 0
    const fake = async (url: string, init?: RequestInit) => {
      if (url.includes('oauth2.googleapis.com/token')) {
        tokenCalls++
        await new Promise(resolve => setTimeout(resolve, 20))
        return json({ access_token: 'renewed-access', expires_in: 3600 })
      }
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return json({ id: 'event-1', htmlLink: 'https://calendar.example/event-1' })
    }
    const [ev] = await Promise.all([
      calendarInsert(fake, env, 'Follow-up · R. Menon', 'Tuesday morning'),
      calendarInsert(fake, env, 'Follow-up · R. Menon', 'Tuesday morning'),
    ])
    expect(ev.id).toBe('event-1')
    expect(tokenCalls).toBe(1)
    expect(calls[0].url).toContain('/calendar/v3/calendars/primary/events')
    expect(calls[0].body).toMatchObject({ summary: 'Follow-up · R. Menon', start: { timeZone: 'Asia/Dubai' } })
  })

  it('creates a Notion page containing SOAP, codes and order to-dos', async () => {
    const calls: { url: string; body: any; headers?: HeadersInit }[] = []
    const fake = async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers })
      return json({ id: 'page-1', url: 'https://notion.example/page-1' })
    }
    const page = await createNotionVisit(fake, env, outputs(), 'R. Menon')
    expect(page.url).toBe('https://notion.example/page-1')
    const text = JSON.stringify(calls[0].body)
    for (const part of ['Subjective', 'Objective', 'Assessment', 'Plan', 'ICD-10-CM R07.9', 'ECG for R. Menon', 'to_do']) expect(text).toContain(part)
    expect(JSON.stringify(calls[0].headers)).toContain('2022-06-28')
  })
})

describe('fake-fetch real reads', () => {
  function readFetch(calendarCalls?: { count: number }) {
    return async (url: string) => {
      if (url.includes('/calendar/v3/calendars/primary/events?')) {
        if (calendarCalls) calendarCalls.count++
        await new Promise(resolve => setTimeout(resolve, 5))
        return json({ items: [{ summary: 'Consult · R. Menon', description: 'Reason: Chest tightness', start: { dateTime: '2026-11-28T05:30:00Z' } }] })
      }
      if (url.includes('/gmail/v1/users/me/messages?')) return json({ messages: [{ id: 'm1' }] })
      if (url.includes('/gmail/v1/users/me/messages/m1')) return json(inboxMessages.menon[0])
      if (url.includes('/databases/database-id/query')) return json({ results: [{ id: 'page-1', created_time: '2026-11-12T09:00:00Z', properties: { Date: { date: { start: '2026-11-12' } } } }] })
      if (url.includes('/blocks/page-1/children')) {
        return json({ results: [
          { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Objective' }] } },
          { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'BP 152/94' }] } },
          { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Plan' }] } },
          { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'start amlodipine 5mg' }] } },
        ] })
      }
      throw new Error(`unexpected ${url}`)
    }
  }

  it('reads Calendar, Gmail INR and Notion history into the integration cache', async () => {
    const calendarCalls = { count: 0 }
    const baseFetcher = readFetch(calendarCalls)
    const seen: string[] = []
    const fetcher = async (url: string) => {
      seen.push(url)
      return baseFetcher(url)
    }
    const [cache] = await Promise.all([
      refreshIntegrationReads(env, [patients[0]], fetcher),
      refreshIntegrationReads(env, [patients[0]], fetcher),
    ])
    expect(calendarCalls.count).toBe(1)
    expect(cache.errors).toEqual([])
    const gmailQuery = decodeURIComponent(seen.find(url => url.includes('/gmail/v1/users/me/messages?')) ?? '').replace(/\+/g, ' ')
    expect(gmailQuery).toContain('newer_than:7d')
    expect(gmailQuery).toContain('INR "R. Menon"')
    expect(cache.calendar[0]).toMatchObject({ patientName: 'R. Menon', slot: '09:30', reason: 'Chest tightness', source: 'Calendar' })
    expect(cache.labs.menon).toEqual([{ name: 'INR', value: 3.8, date: '2026-11-26', source: 'Gmail lab email 26 Nov' }])
    expect(cache.visits.menon).toMatchObject({ date: '2026-11-12', obs: ['BP 152/94'], plans: ['start amlodipine 5mg'] })

    const offline = await refreshIntegrationReads(env, [patients[0]], async () => { throw new Error('offline') })
    expect(offline.googleActive).toBe(false)
    expect(offline.notionActive).toBe(false)
    expect(offline.calendar).toEqual([])
    expect(offline.labs).toEqual({})
    expect(offline.visits).toEqual({})
    expect(offline.errors).toHaveLength(3)
  })

  it('parses Gmail labs and Notion visits directly with fixture-shaped payloads', async () => {
    expect(await gmailLabs(readFetch(), env, 'R. Menon')).toEqual([{ name: 'INR', value: 3.8, date: '2026-11-26', source: 'Gmail lab email 26 Nov' }])
    expect(await readNotionLastVisit(readFetch(), env, 'R. Menon')).toMatchObject({ obs: ['BP 152/94'] })
    expect((await calendarConsults(readFetch(), env))[0].slot).toBe('09:30')
  })
})

describe('real delivery sinks with fake fetch', () => {
  it('writes note/follow-up/letter/orders through Gmail, Calendar and Notion request shapes', async () => {
    const calls: string[] = []
    const fake = async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.includes('/pages')) return json({ id: 'page-1', url: 'https://notion.example/page-1' })
      if (url.includes('/calendar/v3')) return json({ id: 'event-1', htmlLink: 'https://calendar.example/event-1' })
      if (url.includes('/gmail/v1')) return json({ id: `mail-${calls.length}` })
      throw new Error(`unexpected ${url}`)
    }
    const sinks = integrationSinks({ ...env, GMAIL_MODE: 'draft' }, fake, demoSinks)
    const results = [] as unknown[]
    for (const sink of sinks) results.push(await sink.deliver(outputs(), patients[0]))
    expect(results.map(r => (r as { status: string }).status)).toEqual(['drafted', 'sent', 'drafted', 'drafted'])
    expect(calls.some(c => c.includes('/pages'))).toBe(true)
    expect(calls.some(c => c.includes('/calendar/v3/calendars/primary/events'))).toBe(true)
    expect(calls.filter(c => c.includes('/gmail/v1/users/me/drafts/create'))).toHaveLength(3)
  })



  it('does not duplicate a completed Notion write when the combined note sink is retried', async () => {
    let pageCalls = 0
    let gmailCalls = 0
    const fake = async (url: string) => {
      if (url.includes('/pages')) {
        pageCalls++
        return json({ id: 'page-1', url: 'https://notion.example/page-1' })
      }
      if (url.includes('/gmail/v1')) {
        gmailCalls++
        return json({ error: 'temporary' }, gmailCalls <= 2 ? 500 : 200)
      }
      throw new Error(`unexpected ${url}`)
    }
    const sink = integrationSinks({ ...env, GMAIL_MODE: 'draft' }, fake, demoSinks)[0]
    await expect(sink.deliver(outputs(), patients[0])).rejects.toThrow()
    expect((await sink.deliver(outputs(), patients[0])).status).toBe('drafted')
    expect(pageCalls).toBe(1)
    expect(gmailCalls).toBe(3) // two tries inside the failed first delivery, one successful retry
  })

  it('uses SMTP email and a clinic-only METHOD:REQUEST .ics fallback when OAuth is unavailable', async () => {
    const { unlinkSync } = await import('node:fs')
    unlinkSync(TEST_GOOGLE_TOKEN_FILE)
    const mail: any[] = []
    const transport = { async sendMail(args: any) { mail.push(args); return { messageId: `smtp-${mail.length}` } } }
    const fake = async (url: string) => {
      if (url.includes('/pages')) return json({ id: 'page-1', url: 'https://notion.example/page-1' })
      throw new Error(`unexpected ${url}`)
    }
    const smtpEnv = { ...env, GMAIL_TRANSPORT: 'smtp', SMTP_USER: 'doctor@example.com', SMTP_PASS: 'app-password' }
    const sinks = integrationSinks(smtpEnv, fake, demoSinks, transport)
    const results = [] as unknown[]
    for (const sink of sinks) results.push(await sink.deliver(outputs(), patients[0]))
    expect(results.map(r => (r as { status: string }).status)).toEqual(['sent', 'sent', 'sent', 'sent'])
    expect((results[0] as { detail?: string }).detail).toContain('SMTP sent')
    expect((results[2] as { detail?: string }).detail).toBe('SMTP sent')
    expect((results[3] as { detail?: string }).detail).toBe('SMTP sent')
    expect(mail.map(m => m.to)).toEqual(['clinic@example.com', 'clinic@example.com', 'patient.demo@example.com', 'nurse@example.com'])
    expect(mail[1].attachments?.[0].content).toContain('METHOD:REQUEST')
    expect(mail[1].attachments?.[0].content).toContain('DTSTART;TZID=Asia/Dubai:')
  })

  it('keeps zero-key sinks in honest demo mode when nothing is configured', async () => {
    const { unlinkSync } = await import('node:fs')
    unlinkSync(TEST_GOOGLE_TOKEN_FILE)
    const fake = async () => json({})
    const sinks = integrationSinks({}, fake, demoSinks)
    for (const sink of sinks) expect((await sink.deliver(outputs(), patients[0])).status).toBe('demo')
  })
})

describe('brief read sources', () => {
  function services(overrides: object) {
    return { env: {}, writeSttPrompt() {}, memory: new InMemoryStore(), ...overrides }
  }

  it('labels a Calendar brief and falls back honestly to the record', () => {
    const real = new Session({}, services({ readSchedule: () => ({ slot: '11:15', reason: 'Chest tightness', source: 'Calendar' }) }))
    expect(real.state().brief?.rows[0]).toEqual(['When', '11:15 · Chest tightness', 'Calendar'])
    real.reset()
    const fallback = new Session({}, services({}))
    expect(fallback.state().brief?.rows[0]).toEqual(['When', '09:30 · Chest tightness', 'Record'])
    fallback.reset()
  })

  it('labels a Notion last visit and omits it when the active Notion read has no page', () => {
    const visit = { date: '2026-11-12', said: [], obs: ['BP 152/94'], plans: ['start amlodipine 5mg'], orders: [] }
    const real = new Session({}, services({ readLastVisit: () => ({ visit, source: 'Notion', active: true }) }))
    expect(real.state().brief?.rows.at(-1)).toEqual(['Last', '12 Nov · BP 152/94', 'Notion'])
    real.reset()
    const empty = new Session({}, services({ readLastVisit: () => ({ source: 'Notion', active: true }) }))
    expect(empty.state().brief?.rows.some(r => r[0] === 'Last')).toBe(false)
    empty.reset()
  })
})

describe('Claude writer guard', () => {
  it('accepts schema-valid rewrites that stay inside the facts', async () => {
    const o = outputs()
    const fake = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.', a: 'Doctor assessment pending.', p: 'Stop ibuprofen; ECG today.' }, letterBody: 'हिंदी पत्र' }) }] })
    const r = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, fake, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    expect(r.detail).toBe('claude')
    expect(r.outputs.note.soap.s).toBe('Chest tightness; took ibuprofen.')
    expect(r.outputs.note.soap.a).toBe(o.note.soap.a)
    expect(r.outputs.note.soap.p).toBe(o.note.soap.p)
    expect(r.outputs.letter?.body).toBe('हिंदी पत्र')
    expect(r.outputs.letter?.language).toBe('Hindi')

    const structured = outputs()
    structured.letter = { ...structured.letter!, body: 'Dear Mr Menon\n\nHere is a summary of today\'s visit:\n• Next visit: Wednesday 10:30\n• Stop ibuprofen' }
    const compliantBody = 'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• Next visit: Wednesday 10:30\n• Stop ibuprofen'
    const structuredFake = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.' }, letterBody: compliantBody }) }] })
    const compliant = await rewriteOutputs(structured, { ANTHROPIC_API_KEY: 'key' }, structuredFake, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    expect(compliant.detail).toBe('claude')
    expect(compliant.outputs.letter?.body).toBe(compliantBody)
  })

  it('keeps the letter language honest when Claude rewrites but does not translate', async () => {
    const o = outputs()
    const fake = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.', a: 'Doctor assessment pending.', p: 'Stop ibuprofen; ECG today.' } }) }] })
    const r = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, fake, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    expect(r.detail).toBe('claude')
    expect(r.outputs.letter?.language).toBe('English')
    const english = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness.', o: 'BP 138/86.' }, letterBody: 'Take ibuprofen instead.' }) }] }), { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'English' })
    expect(english.outputs.letter?.body).toBe(o.letter?.body)
  })

  it('falls back deterministically when Claude introduces ungrounded clinical content', async () => {
    const o = outputs()
    for (const bad of ['Take amoxicillin.', 'Take apixaban.', 'This is a heart attack. Admit immediately.']) {
      const fake = async () => json({ content: [{ text: JSON.stringify({ soap: { s: bad, o: '', a: '', p: '' }, letterBody: 'x' }) }] })
      const r = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, fake, { transcript: 'chest tightness', medicines: ['Warfarin'], language: 'Hindi' })
      expect(r.detail).toBe('deterministic')
      expect(r.outputs).toBe(o)
    }
    const weakening = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.', p: 'Reduce ibuprofen if needed.' }, letterBody: 'x' }) }] })
    const weak = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, weakening, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    expect(weak.detail).toBe('claude')
    expect(weak.outputs.note.soap.p).toBe(o.note.soap.p)
    const validSoap = { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.', a: 'Doctor assessment pending.', p: 'Stop ibuprofen; ECG today.' }
    const fake = async () => json({ content: [{ text: JSON.stringify({ soap: validSoap, letterBody: 'This is a heart attack. Admit immediately.' }) }] })
    const r = await rewriteOutputs(o, { ANTHROPIC_API_KEY: 'key' }, fake, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    expect(r.detail).toBe('deterministic')
    expect(r.outputs).toBe(o)

    const soapOnly = async (soapText: string, base = outputs(), transcript = 'chest tightness took ibuprofen') => {
      const fakeSoap = async () => json({ content: [{ text: JSON.stringify({ soap: { s: soapText, o: base.note.soap.o } }) }] })
      return rewriteOutputs(base, { ANTHROPIC_API_KEY: 'key' }, fakeSoap, { transcript, medicines: ['Warfarin'], language: 'Hindi' })
    }
    for (const unsafe of [
      'Chest tightness. Take ibuprofen.',
      'Chest tightness; took ibuprofen 400 mg.',
      'Chest tightness, possible heart attack.',
    ]) {
      const guarded = await soapOnly(unsafe)
      expect(guarded.detail).toBe('deterministic')
    }
    const negated = outputs()
    negated.note.soap.s = 'Chest tightness, no fever, took ibuprofen.'
    const droppedNegation = await soapOnly('Chest tightness, fever, took ibuprofen.', negated, 'chest tightness no fever took ibuprofen')
    expect(droppedNegation.detail).toBe('deterministic')
    const swappedNegation = await soapOnly('Chest tightness, no ibuprofen, took ibuprofen.', negated, 'chest tightness no fever took ibuprofen')
    expect(swappedNegation.detail).toBe('deterministic')
    const droppedMedicine = await soapOnly('Chest tightness.')
    expect(droppedMedicine.detail).toBe('deterministic')
    const transcriptDose = await soapOnly('Chest tightness; took ibuprofen 400 mg.', outputs(), 'took ibuprofen 400 mg')
    expect(transcriptDose.detail).toBe('deterministic')
    const transcriptMedicine = await soapOnly('Chest tightness; took warfarin.', outputs(), 'took warfarin')
    expect(transcriptMedicine.detail).toBe('deterministic')
    const transcriptRisk = await soapOnly('Chest tightness; heart attack was discussed.', outputs(), 'chest tightness heart attack')
    expect(transcriptRisk.detail).toBe('deterministic')

    const letterBase = outputs()
    letterBase.letter = { ...letterBase.letter!, body: 'Dear Mr Menon\n\nHere is a summary of today\'s visit:\n• Next visit: Wednesday 10:30\n• Stop ibuprofen' }
    const letterRewrite = async (body: string) => {
      const fakeLetter = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.' }, letterBody: body }) }] })
      return rewriteOutputs(letterBase, { ANTHROPIC_API_KEY: 'key' }, fakeLetter, { transcript: 'took ibuprofen', medicines: ['Warfarin'], language: 'Hindi' })
    }
    for (const badLetter of [
      'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• Next visit: Wednesday 10:30',
      'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• Next visit: Wednesday 10:30\n• Stop ibuprofen\nअतिरिक्त पंक्ति',
      'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• Next visit: Wednesday 11:30\n• Stop ibuprofen',
      'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• Next visit: Wednesday 10:30\n• दवा लें',
      'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश: https://evil.example\n• Next visit: Wednesday 10:30\n• Stop ibuprofen',
    ]) {
      const guardedLetter = await letterRewrite(badLetter)
      expect(guardedLetter.detail).toBe('deterministic')
    }

    const actionBase = outputs()
    actionBase.note.soap.p = 'Rest and fluids; ECG today.'
    actionBase.orders = ['ECG for R. Menon']
    actionBase.letter = { ...actionBase.letter!, body: 'Dear Mr Menon\n\nHere is a summary of today\'s visit:\n• Rest and fluids\n• ECG today' }
    const actionFake = async () => json({ content: [{ text: JSON.stringify({ soap: { s: 'Chest tightness; took ibuprofen.', o: 'BP 138/86.' }, letterBody: 'नमस्ते Mr Menon\n\nआज की मुलाकात का सारांश:\n• आराम और तरल पदार्थ\n• आज ईसीजी' }) }] })
    const guardedAction = await rewriteOutputs(actionBase, { ANTHROPIC_API_KEY: 'key' }, actionFake, { transcript: 'chest tightness took ibuprofen', medicines: [], language: 'Hindi' })
    expect(guardedAction.detail).toBe('deterministic')
  })
})
