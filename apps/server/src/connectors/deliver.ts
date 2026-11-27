// One tap → every connected app. Each part of the visit goes to the apps the clinic connected;
// anything not connected is a preview of exactly what would be sent, so nothing is ever faked as sent.
import type { Channel, Delivery, VisitOutputs } from '../../../../packages/protocol/index'
import type { Patient } from '../engine/rules'
import { env } from './env'
import { telegramReady, telegramSend, escapeHtml } from './telegram'
import { slackReady, slackSend } from './slack'
import { notionReady, notionNote } from './notion'
import { googleReady, docsCreate, calendarInsert, gmailSend } from './google'
import { followupDate } from './when'

type Item = Delivery['item']

export interface Route {
  item: Item
  channel: Channel
  app: string
  ready: boolean
  why: string // why it is only a preview
}

const APP: Record<Channel, string> = {
  docs: 'Docs',
  notion: 'Notion',
  calendar: 'Calendar',
  gmail: 'Gmail',
  telegram: 'Telegram',
  slack: 'Slack',
  telegram_team: 'Telegram',
}

/** Invented patients carry example addresses: never email them. GMAIL_PATIENT_TO stands in for the patient in a demo. */
export function patientEmail(p: Patient): string | undefined {
  const override = env('GMAIL_PATIENT_TO')
  if (override) return override
  return /@(example\.(com|org|net)|[^@]+\.test)$/i.test(p.email) ? undefined : p.email
}

const patientChat = () => env('TELEGRAM_PATIENT_CHAT')

function candidates(item: Item, p: Patient): Route[] {
  const r = (channel: Channel, ready: boolean, why: string): Route => ({ item, channel, app: APP[channel], ready, why })
  const google = googleReady()
  const notGoogle = 'Google not connected: npm run google:auth'
  switch (item) {
    case 'note':
      return [r('docs', google, notGoogle), r('notion', notionReady(), 'Notion not connected: NOTION_TOKEN, NOTION_DATABASE_ID')]
    case 'followup':
      return [r('calendar', google, notGoogle)]
    case 'letter':
      return [
        r('telegram', telegramReady() && !!patientChat(), !telegramReady() ? 'Telegram not connected: TELEGRAM_BOT_TOKEN' : 'No Telegram chat for the patient: TELEGRAM_PATIENT_CHAT'),
        r('gmail', google && !!patientEmail(p), !google ? notGoogle : 'Invented patient address: set GMAIL_PATIENT_TO to send it to yourself'),
      ]
    case 'orders':
      return [
        r('slack', slackReady(), 'Slack not connected: SLACK_WEBHOOK_URL'),
        r('telegram_team', telegramReady() && !!env('TELEGRAM_TEAM_CHAT'), 'No care-team chat: TELEGRAM_TEAM_CHAT'),
      ]
  }
}

/** Where each part goes: the connected apps, or, when none is connected, the default apps as previews. */
export function routes(o: { followup: boolean; orders: boolean }, p: Patient): Route[] {
  const items: Item[] = ['note', ...(o.followup ? (['followup'] as const) : []), 'letter', ...(o.orders ? (['orders'] as const) : [])]
  return items.flatMap(item => {
    const all = candidates(item, p)
    const live = all.filter(r => r.ready)
    if (live.length) return live
    // nothing connected for this part: preview the first choice (and Notion beside Docs, Gmail beside Telegram)
    return item === 'orders' ? all.slice(0, 1) : all
  })
}

export const appsFor = (rs: Route[], item: Item) => [...new Set(rs.filter(r => r.item === item).map(r => r.app))].join(' · ')

// ---------- what each app receives ----------

function noteHtml(o: VisitOutputs) {
  const e = (s: string) => escapeHtml(s)
  const s = o.note.soap
  return `<h1>${e(o.note.title)}</h1>
<p><b>S</b> ${e(s.s)}</p><p><b>O</b> ${e(s.o)}</p><p><b>A</b> ${e(s.a)}</p><p><b>P</b> ${e(s.p)}</p>
${o.note.codes.length ? `<h3>Codes</h3><ul>${o.note.codes.map(c => `<li>${e(c)}</li>`).join('')}</ul>` : ''}
<p><i>Drafted by Consult from what was said. The doctor signs it off.</i></p>`
}

function letterTelegram(o: VisitOutputs) {
  const l = o.letter
  return l ? `<b>${escapeHtml(l.subject)}</b>\n\n${escapeHtml(l.body)}` : ''
}

const ordersText = (o: VisitOutputs, p: Patient) => `${o.orders.length ? o.orders.map(x => x.replace(` for ${p.name}`, '')).join(', ') : 'No orders'} for ${p.name}`

function previewOf(r: Route, o: VisitOutputs, p: Patient): string {
  switch (r.channel) {
    case 'docs':
    case 'notion':
      return `${o.note.title}\nS ${o.note.soap.s}\nO ${o.note.soap.o}\nA ${o.note.soap.a}\nP ${o.note.soap.p}${o.note.codes.length ? '\n' + o.note.codes.join('\n') : ''}`
    case 'calendar': {
      const at = o.followup && followupDate(o.followup.when)
      return `${o.followup?.title ?? ''} · ${at ? at.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : o.followup?.when ?? ''}`
    }
    case 'telegram':
    case 'gmail':
      return `${o.letter?.subject ?? ''}\n\n${o.letter?.body ?? ''}`
    case 'slack':
    case 'telegram_team':
      return `${ordersText(o, p)} · ${p.reason}`
  }
}

async function run(r: Route, o: VisitOutputs, p: Patient): Promise<{ detail: string; link?: string }> {
  const tz = env('CLINIC_TIMEZONE') || Intl.DateTimeFormat().resolvedOptions().timeZone
  switch (r.channel) {
    case 'docs':
      return { detail: 'Saved to Google Docs', link: await docsCreate(o.note.title, noteHtml(o)) }
    case 'notion': {
      const s = o.note.soap
      const link = await notionNote({
        title: o.note.title,
        date: new Date().toISOString().slice(0, 10),
        sections: [
          { heading: 'Subjective', body: s.s },
          { heading: 'Objective', body: s.o },
          { heading: 'Assessment', body: s.a },
          { heading: 'Plan', body: s.p },
        ],
        bullets: [{ heading: 'Codes', items: o.note.codes }],
      })
      return { detail: 'Saved to Notion', link }
    }
    case 'calendar': {
      const at = o.followup && followupDate(o.followup.when)
      if (!o.followup || !at) throw new Error(`Calendar: no date in "${o.followup?.when ?? ''}"`)
      const link = await calendarInsert(o.followup.title, `Follow-up booked by Consult when the visit closed.\nPlan: ${o.note.soap.p}`, at, tz)
      return { detail: `Booked ${at.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz })}`, link }
    }
    case 'telegram':
      await telegramSend(patientChat(), letterTelegram(o))
      return { detail: "Sent to the patient's Telegram" }
    case 'gmail':
      await gmailSend(patientEmail(p)!, o.letter!.subject, o.letter!.body)
      return { detail: `Emailed to ${patientEmail(p)}` }
    case 'slack':
      await slackSend(ordersText(o, p), [`Reason: ${p.reason}`, ...(o.followup ? [`Follow-up: ${o.followup.when}`] : [])])
      return { detail: 'Posted to Slack' }
    case 'telegram_team':
      await telegramSend(env('TELEGRAM_TEAM_CHAT'), `<b>${escapeHtml(ordersText(o, p))}</b>\nReason: ${escapeHtml(p.reason)}`)
      return { detail: 'Posted to the care-team chat' }
  }
}

/** The moment the doctor taps: what is about to happen, before any network call. */
export function pending(o: VisitOutputs, p: Patient): Delivery[] {
  return routes({ followup: !!o.followup, orders: o.orders.length > 0 }, p).map(r => ({
    item: r.item,
    channel: r.channel,
    app: r.app,
    status: r.ready ? 'sending' : 'preview',
    detail: r.ready ? 'Sending…' : r.why,
    preview: previewOf(r, o, p),
  }))
}

/** Sends everything connected, in parallel; one failure never blocks the rest. */
export async function deliver(o: VisitOutputs, p: Patient): Promise<Delivery[]> {
  const rs = routes({ followup: !!o.followup, orders: o.orders.length > 0 }, p)
  return Promise.all(
    rs.map(async (r): Promise<Delivery> => {
      const base = { item: r.item, channel: r.channel, app: r.app, preview: previewOf(r, o, p) }
      if (!r.ready) return { ...base, status: 'preview', detail: r.why }
      try {
        const done = await run(r, o, p)
        return { ...base, status: 'sent', ...done }
      } catch (e) {
        return { ...base, status: 'failed', detail: (e as Error).message }
      }
    }),
  )
}

const LABEL: Record<Item, string> = { note: 'Note', followup: 'Follow-up', letter: 'Letter', orders: 'Order' }

/** The lens after the tap: a title and one short line per part. */
export function sentLines(ds: Delivery[]): { title: string; lines: string[] } {
  const items = [...new Set(ds.map(d => d.item))]
  const lines = items.map(item => {
    const mine = ds.filter(d => d.item === item)
    const sent = mine.filter(d => d.status === 'sent')
    const sending = mine.some(d => d.status === 'sending')
    const failed = mine.some(d => d.status === 'failed')
    const apps = [...new Set((sent.length ? sent : mine).map(d => d.app))].join(', ')
    const mark = sent.length ? '●' : sending ? '…' : failed ? '×' : '○' // glyphs the G2 font already draws
    return `${mark} ${LABEL[item]} · ${apps}${!sent.length && !sending ? (failed ? ' failed' : ' preview') : ''}`
  })
  const done = items.filter(i => ds.some(d => d.item === i && d.status === 'sent')).length
  const busy = ds.some(d => d.status === 'sending')
  const title = busy ? 'Sending…' : done === items.length ? `${done} of ${items.length} sent` : done === 0 && !ds.some(d => d.status === 'failed') ? 'Ready · apps not connected' : `${done} of ${items.length} sent`
  return { title, lines }
}
