// One tap → every connected app, checked against a local stand-in for each API:
// the exact requests Telegram, Slack, Notion, Google Docs, Calendar and Gmail would receive.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { VisitOutputs } from '../../../packages/protocol/index'
import { patients } from '../src/engine/rules'
import { deliver, pending, routes, sentLines } from '../src/connectors/deliver'
import { resetGoogleToken } from '../src/connectors/google'
import { followupDate } from '../src/connectors/when'

const menon = patients.find(p => p.id === 'menon')!

const outputs: VisitOutputs = {
  note: {
    title: 'Visit · R. Menon · 27 Nov',
    soap: { s: 'Chest tightness, 3 days; worse on stairs.', o: 'BP 138/86.', a: 'For the doctor to complete.', p: 'Stop ibuprofen; ECG today; review Tuesday morning.' },
    codes: ['ICD-10-CM R07.89 · Other chest pain', 'RxNorm 11289 · warfarin'],
  },
  followup: { title: 'Follow-up · R. Menon', when: 'Tuesday morning' },
  letter: { language: 'English', to: menon.email, subject: "Summary of today's visit", body: 'Dear Mr Menon,\n• Stop ibuprofen\n• ECG today' },
  orders: ['ECG for R. Menon'],
}

type Hit = { method: string; url: string; headers: Record<string, string | string[] | undefined>; body: string }
let hits: Hit[] = []
let server: Server
let base = ''
let failSlack = false

const KEYS = [
  'TELEGRAM_API', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_PATIENT_CHAT', 'TELEGRAM_TEAM_CHAT', 'SLACK_WEBHOOK_URL', 'NOTION_API', 'NOTION_TOKEN',
  'NOTION_DATABASE_ID', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'GOOGLE_TOKEN_URL', 'GOOGLE_DRIVE_UPLOAD',
  'GOOGLE_CALENDAR_API', 'GOOGLE_GMAIL_API', 'GMAIL_PATIENT_TO', 'CLINIC_TIMEZONE',
]

function connectAll() {
  Object.assign(process.env, {
    TELEGRAM_API: base, TELEGRAM_BOT_TOKEN: 'T0K3N', TELEGRAM_PATIENT_CHAT: '111', TELEGRAM_TEAM_CHAT: '-222',
    SLACK_WEBHOOK_URL: `${base}/slack`,
    NOTION_API: base, NOTION_TOKEN: 'secret_n', NOTION_DATABASE_ID: 'db-1',
    GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs', GOOGLE_REFRESH_TOKEN: 'rt', GOOGLE_TOKEN_URL: `${base}/token`,
    GOOGLE_DRIVE_UPLOAD: `${base}/upload/drive/v3/files`, GOOGLE_CALENDAR_API: `${base}/calendar/v3`, GOOGLE_GMAIL_API: `${base}/gmail/v1`,
    GMAIL_PATIENT_TO: 'doctor-demo@clinic.example.org', CLINIC_TIMEZONE: 'UTC',
  })
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', c => (body += c))
    req.on('end', () => {
      hits.push({ method: req.method!, url: req.url!, headers: req.headers, body })
      const u = req.url!
      const json = (o: unknown, code = 200) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o))
      if (u.endsWith('/sendMessage')) return json({ ok: true, result: { message_id: 7 } })
      if (u === '/slack') return failSlack ? res.writeHead(500).end('invalid_payload') : res.writeHead(200).end('ok')
      if (u.startsWith('/v1/databases/')) return json({ title: [{ plain_text: 'Visits' }], properties: { Visit: { type: 'title' }, Seen: { type: 'date' }, Tags: { type: 'multi_select' } } })
      if (u === '/v1/pages') return json({ url: 'https://www.notion.so/visit-page' })
      if (u === '/token') return json({ access_token: 'AT', expires_in: 3600 })
      if (u.startsWith('/upload/drive/v3/files')) return json({ id: 'DOC1' })
      if (u === '/calendar/v3/calendars/primary/events') return json({ htmlLink: 'https://calendar.google.com/event?eid=E1' })
      if (u === '/gmail/v1/users/me/messages/send') return json({ id: 'M1' })
      json({ error: 'unexpected ' + u }, 404)
    })
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())
beforeEach(() => {
  for (const k of KEYS) delete process.env[k]
  hits = []
  failSlack = false
  resetGoogleToken()
})

describe('nothing connected', () => {
  it('previews every part on its default apps and never claims it was sent', async () => {
    const rs = routes({ followup: true, orders: true }, menon)
    expect(rs.map(r => `${r.item}:${r.channel}:${r.ready}`)).toEqual([
      'note:docs:false', 'note:notion:false', 'followup:calendar:false', 'letter:telegram:false', 'letter:gmail:false', 'orders:slack:false',
    ])
    const ds = await deliver(outputs, menon)
    expect(ds.every(d => d.status === 'preview')).toBe(true)
    expect(hits).toHaveLength(0)
    expect(ds.find(d => d.channel === 'telegram')!.preview).toContain('Stop ibuprofen')
    const lens = sentLines(ds)
    expect(lens.title).toBe('Ready · apps not connected')
    expect(lens.lines[0]).toBe('○ Note · Docs, Notion preview')
  })

  it('never emails an invented patient address', () => {
    connectAll()
    delete process.env.GMAIL_PATIENT_TO
    const gmail = routes({ followup: false, orders: false }, menon).find(r => r.channel === 'gmail')
    expect(gmail).toBeUndefined() // Telegram is connected, so the letter goes there only
    delete process.env.TELEGRAM_BOT_TOKEN
    const only = routes({ followup: false, orders: false }, menon).filter(r => r.item === 'letter')
    expect(only.find(r => r.channel === 'gmail')).toMatchObject({ ready: false, why: expect.stringContaining('Invented patient address') })
  })
})

describe('everything connected', () => {
  it('sends each part to each app, with the right request', async () => {
    connectAll()
    expect(pending(outputs, menon).every(d => d.status === 'sending')).toBe(true)
    const ds = await deliver(outputs, menon)
    expect(ds.map(d => `${d.channel}:${d.status}`)).toEqual(['docs:sent', 'notion:sent', 'calendar:sent', 'telegram:sent', 'gmail:sent', 'slack:sent', 'telegram_team:sent'])

    const tg = hits.filter(h => h.url === '/botT0K3N/sendMessage').map(h => JSON.parse(h.body))
    expect(tg.map(m => m.chat_id)).toEqual(expect.arrayContaining(['111', '-222']))
    const patientMsg = tg.find(m => m.chat_id === '111')
    expect(patientMsg.parse_mode).toBe('HTML')
    expect(patientMsg.text).toContain("<b>Summary of today&#39;s visit</b>".replace('&#39;', "'"))
    expect(tg.find(m => m.chat_id === '-222').text).toContain('ECG for R. Menon')

    const slack = JSON.parse(hits.find(h => h.url === '/slack')!.body)
    expect(slack.text).toBe('ECG for R. Menon')
    expect(JSON.stringify(slack.blocks)).toContain('Chest tightness')

    const page = JSON.parse(hits.find(h => h.url === '/v1/pages')!.body)
    expect(hits.find(h => h.url === '/v1/pages')!.headers['notion-version']).toBe('2022-06-28')
    expect(page.parent).toEqual({ database_id: 'db1' })
    expect(page.properties.Visit.title[0].text.content).toBe('Visit · R. Menon · 27 Nov')
    expect(page.properties.Seen.date.start).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(JSON.stringify(page.children)).toContain('Stop ibuprofen; ECG today')

    const drive = hits.find(h => h.url.startsWith('/upload/drive'))!
    expect(drive.headers.authorization).toBe('Bearer AT')
    expect(drive.body).toContain('application/vnd.google-apps.document')
    expect(drive.body).toContain('<h1>Visit · R. Menon · 27 Nov</h1>')

    const ev = JSON.parse(hits.find(h => h.url.startsWith('/calendar'))!.body)
    const start = new Date(ev.start.dateTime)
    expect(start.getDay()).toBe(2) // a Tuesday
    expect(start.getHours()).toBe(9) // morning
    expect(ev.summary).toBe('Follow-up · R. Menon')

    const mail = JSON.parse(hits.find(h => h.url.startsWith('/gmail'))!.body)
    const raw = Buffer.from(mail.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    expect(raw).toContain('To: doctor-demo@clinic.example.org')
    expect(Buffer.from(raw.split('\r\n\r\n')[1], 'base64').toString('utf8')).toContain('Dear Mr Menon')

    expect(hits.filter(h => h.url === '/token')).toHaveLength(1) // one Google sign-in for three APIs
    expect(ds.find(d => d.channel === 'docs')!.link).toBe('https://docs.google.com/document/d/DOC1/edit')
    expect(sentLines(ds)).toEqual({
      title: '4 of 4 sent',
      lines: ['● Note · Docs, Notion', '● Follow-up · Calendar', '● Letter · Telegram, Gmail', '● Order · Slack, Telegram'],
    })
  })

  it('one app failing never blocks the others, and the lens says which', async () => {
    connectAll()
    delete process.env.TELEGRAM_TEAM_CHAT
    failSlack = true
    const ds = await deliver(outputs, menon)
    expect(ds.find(d => d.channel === 'slack')).toMatchObject({ status: 'failed', detail: 'Slack: 500 invalid_payload' })
    expect(ds.filter(d => d.status === 'sent')).toHaveLength(5)
    const lens = sentLines(ds)
    expect(lens.title).toBe('3 of 4 sent')
    expect(lens.lines.at(-1)).toBe('× Order · Slack failed')
  })
})

describe('follow-up dates', () => {
  const tuesday = new Date(2026, 10, 24, 15, 0) // Tue 24 Nov 2026, afternoon
  it('reads days, weeks and parts of the day', () => {
    expect(followupDate('Tuesday morning', tuesday)).toEqual(new Date(2026, 11, 1, 9, 0)) // next Tuesday, not today
    expect(followupDate('Friday afternoon', tuesday)).toEqual(new Date(2026, 10, 27, 14, 0))
    expect(followupDate('In 2 weeks', tuesday)).toEqual(new Date(2026, 11, 8, 9, 0))
    expect(followupDate('Next week', tuesday)).toEqual(new Date(2026, 11, 1, 9, 0))
    expect(followupDate('when needed', tuesday)).toBeUndefined()
  })
})
