// Runtime wiring for real integrations. Anything absent falls back to the honest demo path;
// anything attempted and failed is a failed Delivery, never a silent success.
import type { Delivery, VisitOutputs } from '../../../../packages/protocol/index'
import type { Sink } from '../delivery'
import { DEMO_LAB_SENDER, demoLabsFor, type LabResult } from '../engine/labs'
import type { Patient } from '../engine/rules-data'
import type { VisitRecord } from '../memory-core'
import { buildIcs, calendarAvailability, calendarConsults, calendarInsert, gmailLabs, gmailSend, googleConnected, smtpConfigured, smtpSend, type CalendarBrief, type SmtpTransport } from './google'
import { demoAvailability } from '../engine/availability'
import type { SessionServices } from '../services'
import { consentLine, createNotionVisit, notionConfigured, readNotionLastVisit } from './notion'
import type { FetchLike } from './http'

type Env = Record<string, string | undefined>

interface ReadCache {
  googleActive: boolean
  notionActive: boolean
  calendar: CalendarBrief[]
  labs: Record<string, LabResult[]>
  visits: Record<string, VisitRecord | undefined>
  errors: string[]
}

const cache: ReadCache = { googleActive: false, notionActive: false, calendar: [], labs: {}, visits: {}, errors: [] }

export function integrationReads() {
  return cache
}

function matchesPatient(eventName: string, patient: Patient) {
  const a = eventName.toLowerCase()
  const b = patient.name.toLowerCase()
  return a === b || a.includes(b) || b.includes(a) || a.includes(b.split(/\s+/).at(-1) ?? b)
}

const readRefreshes = new WeakMap<object, WeakMap<FetchLike, Promise<ReadCache>>>()

async function updateIntegrationReads(env: Env, patients: Patient[], fetchImpl: FetchLike) {
  const next: ReadCache = { googleActive: googleConnected(env), notionActive: notionConfigured(env), calendar: [], labs: {}, visits: {}, errors: [] }
  if (next.googleActive) {
    let googleFailures = 0
    try {
      next.calendar = await calendarConsults(fetchImpl, env)
    } catch (e) {
      googleFailures++
      next.errors.push(`Calendar read: ${e instanceof Error ? e.message : String(e)}`)
    }
    for (const p of patients) {
      try {
        next.labs[p.id] = await gmailLabs(fetchImpl, env, p.name)
      } catch (e) {
        googleFailures++
        next.errors.push(`Gmail read for ${p.id}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (googleFailures === patients.length + 1) next.googleActive = false
  }
  if (next.notionActive) {
    let notionFailures = 0
    for (const p of patients) {
      try {
        next.visits[p.id] = await readNotionLastVisit(fetchImpl, env, p.name)
      } catch (e) {
        notionFailures++
        next.errors.push(`Notion read for ${p.id}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (notionFailures === patients.length) next.notionActive = false
  }
  Object.assign(cache, next)
  return cache
}

/** Refresh the small read cache used by the synchronous SessionServices seam.
 * Concurrent refreshes for the same environment/fetch share one flight, so a slow
 * OAuth or Notion read cannot overlap the 10-second poll and tear the shared cache. */
export function refreshIntegrationReads(env: Env, patients: Patient[], fetchImpl: FetchLike): Promise<ReadCache> {
  let byFetch = readRefreshes.get(env)
  if (!byFetch) readRefreshes.set(env, (byFetch = new WeakMap()))
  const existing = byFetch.get(fetchImpl)
  if (existing) return existing
  const refreshing = updateIntegrationReads(env, patients, fetchImpl)
  byFetch.set(fetchImpl, refreshing)
  const done = () => {
    if (byFetch.get(fetchImpl) === refreshing) byFetch.delete(fetchImpl)
  }
  refreshing.then(done, done)
  return refreshing
}

export function cachedLabs(patient: Patient, env: Env) {
  if (cache.googleActive) return cache.labs[patient.id] ?? []
  return demoLabsFor(patient.id, env.LAB_SENDER || DEMO_LAB_SENDER)
}

export function cachedSchedule(patient: Patient): { slot: string; reason: string; source: 'Calendar' | 'Record' } {
  const found = cache.googleActive ? cache.calendar.find(c => matchesPatient(c.patientName, patient)) : undefined
  return found ? { slot: found.slot, reason: found.reason ?? patient.reason, source: 'Calendar' } : { slot: patient.slot, reason: patient.reason, source: 'Record' }
}

export function cachedLastVisit(patient: Patient): { visit?: VisitRecord; source: 'Notion' | 'Memory'; active: boolean } {
  if (cache.notionActive) return { visit: cache.visits[patient.id], source: 'Notion', active: true }
  return { source: 'Memory', active: false }
}

/**
 * Follow-up availability on the lens, off unless CONSULT_AVAILABILITY asks for it: "calendar" reads
 * the doctor's Google Calendar when it is connected, "demo" reads the invented fixture.
 */
export function availabilityService(env: Env, fetchImpl: FetchLike): SessionServices['checkAvailability'] {
  if (env.CONSULT_AVAILABILITY === 'calendar') return async when => (googleConnected(env) ? calendarAvailability(fetchImpl, env, when) : undefined)
  if (env.CONSULT_AVAILABILITY === 'demo') return demoAvailability({ tz: env.CLINIC_TZ })
  return undefined
}

function clinicEmail(env: Env) {
  return env.CLINIC_EMAIL ?? env.SMTP_USER
}

function mailConfigured(env: Env) {
  return env.GMAIL_TRANSPORT === 'smtp' ? smtpConfigured(env) : googleConnected(env)
}

async function sendMail(fetchImpl: FetchLike, env: Env, args: { to: string; subject: string; body: string; ics?: string }, smtpTransport?: SmtpTransport) {
  if (env.GMAIL_TRANSPORT === 'smtp' || (!googleConnected(env) && smtpConfigured(env))) return smtpSend(env, args, smtpTransport)
  return gmailSend(fetchImpl, env, args)
}

function detail(parts: string[]) {
  return parts.filter(Boolean).join(' · ') || undefined
}

/** Real sinks where configured; a fully unconfigured sink remains a demo sink. */
export function integrationSinks(env: Env, fetchImpl: FetchLike, demo: () => Sink[], smtpTransport?: SmtpTransport, makePdf?: (o: VisitOutputs) => Promise<Uint8Array>): Sink[] {
  const fallback = new Map(demo().map(s => [s.id, s]))
  const make = (id: Delivery['id'], run: (o: VisitOutputs, p: Patient) => Promise<{ status: 'sent' | 'drafted'; detail?: string; url?: string }>, configured: (o: VisitOutputs) => boolean): Sink => ({
    id,
    async deliver(o, p) {
      if (!configured(o)) return fallback.get(id)!.deliver(o, p)
      return run(o, p)
    },
  })

  return [
    (() => {
      // The note is two real writes behind one lens line. Remember completed subwrites
      // on this sink instance so a swipe-up retry never duplicates the half that worked.
      let page: { id?: string; url?: string } | undefined
      let mail: { id?: string; mode: string } | undefined
      return make('note', async (o, p) => {
        const to = clinicEmail(env)
        if (!notionConfigured(env)) throw new Error('Note needs Notion')
        // the PDF note goes into Notion with the page; a PDF that cannot be made never blocks the note
        let withPdf = false
        if (!page) {
          const pdf = makePdf ? await makePdf(o).catch(e => { console.warn(`[note] no PDF: ${(e as Error).message}`); return undefined }) : undefined
          page = await createNotionVisit(fetchImpl, env, o, p.name, pdf)
          withPdf = !!pdf
        }
        // the clinic copy by mail when mail is set up; Notion alone is a complete send
        if (mailConfigured(env) && to) mail ??= await sendMail(fetchImpl, env, { to, subject: o.note.title, body: `S\n${o.note.soap.s}\n\nO\n${o.note.soap.o}\n\nA\n${o.note.soap.a}\n\nP\n${o.note.soap.p}${o.consent ? `\n\nConsent: ${consentLine(o.consent)}` : ''}` }, smtpTransport)
        return { status: mail?.mode === 'draft' ? 'drafted' : 'sent', detail: detail([mail ? (mail.mode === 'draft' ? 'Gmail draft' : mail.mode === 'smtp' ? 'SMTP sent' : 'Gmail sent') : '', withPdf ? 'Notion page + PDF' : 'Notion page']), url: page.url }
      }, () => notionConfigured(env))
    })(),
    make('followup', async o => {
      const f = o.followup
      if (!f) return { status: 'sent', detail: 'No follow-up' }
      if (env.GMAIL_TRANSPORT === 'smtp' || (!googleConnected(env) && smtpConfigured(env))) {
        const to = clinicEmail(env)
        if (!smtpConfigured(env) || !to) throw new Error('Calendar fallback needs SMTP and CLINIC_EMAIL')
        await sendMail(fetchImpl, env, { to, subject: f.title, body: `${f.title}\n${f.when}`, ics: buildIcs(f.title, f.when, env) }, smtpTransport)
        return { status: 'sent', detail: 'SMTP .ics invite' }
      }
      const ev = await calendarInsert(fetchImpl, env, f.title, f.when)
      return { status: 'sent', detail: 'Google Calendar', url: ev.htmlLink }
    }, o => !!o.followup && (googleConnected(env) || smtpConfigured(env))),
    make('letter', async o => {
      const l = o.letter
      if (!l) return { status: 'sent', detail: 'No letter' }
      const mail = await sendMail(fetchImpl, env, { to: env.PATIENT_EMAIL_OVERRIDE ?? l.to, subject: l.subject, body: l.body }, smtpTransport)
      return { status: mail.mode === 'draft' ? 'drafted' : 'sent', detail: mail.mode === 'draft' ? 'Gmail draft' : mail.mode === 'smtp' ? 'SMTP sent' : 'Gmail sent' }
    }, () => mailConfigured(env)),
    make('orders', async o => {
      const to = env.NURSE_EMAIL
      if (!to) throw new Error('NURSE_EMAIL is not configured')
      const body = o.orders.map(x => `• ${x}`).join('\n')
      const mail = await sendMail(fetchImpl, env, { to, subject: `Orders · ${o.note.title}`, body }, smtpTransport)
      return { status: mail.mode === 'draft' ? 'drafted' : 'sent', detail: mail.mode === 'draft' ? 'Gmail draft' : mail.mode === 'smtp' ? 'SMTP sent' : 'Gmail sent' }
    }, o => o.orders.length > 0 && mailConfigured(env)),
  ]
}
