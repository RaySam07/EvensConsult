import { afterEach, describe, expect, it } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LensState, VisitOutputs } from '../../../packages/protocol/index'
import { layout, MENU_IDS } from '../../glasses/src/lens/layout'
import { demoSinks } from '../src/delivery'
import { patients } from '../src/engine/rules-data'
import { createNotionVisit, readNotionLastVisit } from '../src/integrations/notion'
import { integrationSinks } from '../src/integrations/runtime'
import { buildOutputs } from '../src/outputs'
import { Session } from '../src/session'
import type { AuditEvent } from '../src/services'
import { isolatedServices } from './isolated-services'

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }))
}

const sessions: Session[] = []
function session(opts: { requireConsent?: boolean } = {}, audit?: (event: AuditEvent) => void) {
  const s = new Session(opts, isolatedServices(audit ? { audit } : {}))
  sessions.push(s)
  return s
}

afterEach(async () => {
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.reset()
  }
})

function brief(consent?: LensState['consent']): LensState {
  return { screen: 'brief', status: 'Next patient', clock: '09:30', bullets: [], ...(consent ? { consent } : {}) }
}

function outputs(consent?: VisitOutputs['consent']): VisitOutputs {
  return {
    note: { title: 'Visit · R. Menon · 28 Nov', soap: { s: 'Chest tightness.', o: 'BP 138/86.', a: 'For the doctor to complete.', p: 'ECG today.' }, codes: [] },
    orders: [],
    ...(consent ? { consent } : {}),
  }
}

const notionEnv = { NOTION_TOKEN: 'notion-token', NOTION_DATABASE_ID: 'database-id' }

describe('verbal consent from the glasses', () => {
  it('offers the verbal option on the brief menu only while consent is needed', () => {
    const names = (consent?: LensState['consent']) => (layout(brief(consent)).menu ?? []).map(m => m.name)
    expect(names('needed')).toEqual(['Start visit', 'Patient agreed · start'])
    expect(layout(brief('needed')).menu?.find(m => m.name === 'Patient agreed · start')?.id).toBe(MENU_IDS.verbalConsent)
    expect(MENU_IDS.verbalConsent).toBe(6)
    for (const consent of ['declined', 'given', undefined] as const) expect(names(consent)).toEqual(['Start visit'])
    // Lens limits: the menu item stays short and the page keeps its 8-container budget.
    expect('Patient agreed · start'.length).toBeLessThanOrEqual(24)
    expect(layout(brief('needed')).texts.length).toBeLessThanOrEqual(8)
  })

  it('starts the visit and writes a content-free audit event when the doctor confirms', () => {
    const audit: AuditEvent[] = []
    const s = session({ requireConsent: true }, event => audit.push(event))
    expect(s.state().consent).toBe('needed')
    s.menu('verbal-consent')
    expect(s.screen).toBe('listen')
    const consent = audit.filter(e => e.type === 'consent')
    expect(consent).toEqual([{ type: 'consent', ok: true, detail: 'verbal, doctor-confirmed', patient: s.patient.id }])
    expect(JSON.stringify(audit)).not.toContain(s.patient.name)
    expect(s.consentRecord?.method).toBe('verbal')
    expect(Number.isNaN(Date.parse(s.consentRecord?.at ?? ''))).toBe(false)
  })

  it('does nothing after the patient declined on the phone', () => {
    const audit: AuditEvent[] = []
    const s = session({ requireConsent: true }, event => audit.push(event))
    s.consent(false)
    s.menu('verbal-consent')
    expect(s.screen).toBe('brief')
    expect(s.state().consent).toBe('declined')
    expect(audit.filter(e => e.type === 'consent')).toEqual([{ type: 'consent', ok: false, patient: s.patient.id }])
    expect(s.consentRecord).toBeUndefined()
  })

  it('does nothing when consent is not required, already given, or off the brief screen', () => {
    const audit: AuditEvent[] = []
    const replay = session({}, event => audit.push(event))
    replay.menu('verbal-consent')
    expect(replay.screen).toBe('brief')
    expect(replay.consentRecord).toBeUndefined()

    const given = session({ requireConsent: true }, event => audit.push(event))
    given.consent(true)
    given.menu('verbal-consent')
    expect(given.screen).toBe('brief')
    expect(given.consentRecord?.method).toBe('phone')

    const listening = session({ requireConsent: true }, event => audit.push(event))
    listening.menu('verbal-consent')
    expect(listening.screen).toBe('listen')
    listening.menu('verbal-consent')
    expect(listening.screen).toBe('listen')
    expect(audit.filter(e => e.detail === 'verbal, doctor-confirmed')).toHaveLength(1)
  })

  it('puts consent on the outputs only when it was given in this visit', () => {
    const none = session()
    none.start()
    expect(buildOutputs(none).consent).toBeUndefined()
    expect('consent' in buildOutputs(none)).toBe(false)

    const phone = session({ requireConsent: true })
    phone.consent(true)
    phone.start()
    expect(buildOutputs(phone).consent?.method).toBe('phone')

    const verbal = session({ requireConsent: true })
    verbal.menu('verbal-consent')
    verbal.hear('doctor', "Come back on Tuesday morning and we'll go through the results.", 10)
    verbal.menu('end')
    expect(verbal.outputs?.consent).toEqual(verbal.consentRecord)
    expect(verbal.outputs?.consent?.method).toBe('verbal')

    verbal.reset()
    expect(verbal.consentRecord).toBeUndefined()
  })

  it('adds a Consent block to the Notion page only when consent is present', async () => {
    const bodies: any[] = []
    const fake = async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return json({ id: 'page-1', url: 'https://notion.example/page-1' })
    }
    await createNotionVisit(fake, notionEnv, outputs(), 'R. Menon')
    await createNotionVisit(fake, notionEnv, outputs({ method: 'verbal', at: '2026-11-28T09:30:00.000Z' }), 'R. Menon')
    expect(JSON.stringify(bodies[0])).not.toContain('Consent')
    const children = bodies[1].children as any[]
    const heading = children.findIndex(b => b.type === 'heading_3' && b.heading_3.rich_text[0].text.content === 'Consent')
    expect(heading).toBeGreaterThan(-1)
    expect(children[heading + 1].bulleted_list_item.rich_text[0].text.content).toBe('Verbal, doctor-confirmed · 2026-11-28T09:30:00.000Z')
    expect(children).toHaveLength(heading + 2)
  })

  it('appends one Consent line to the note email only when consent is present', async () => {
    const mail: any[] = []
    const transport = { async sendMail(args: any) { mail.push(args); return { messageId: `smtp-${mail.length}` } } }
    const fake = async () => json({ id: 'page-1', url: 'https://notion.example/page-1' })
    const env = { ...notionEnv, GMAIL_TRANSPORT: 'smtp', SMTP_USER: 'doctor@example.com', SMTP_PASS: 'app-password', CLINIC_EMAIL: 'clinic@example.com', GOOGLE_TOKEN_FILE: join(tmpdir(), `even-consult-none-${process.pid}.json`) }
    await integrationSinks(env, fake, demoSinks, transport)[0].deliver(outputs(), patients[0])
    await integrationSinks(env, fake, demoSinks, transport)[0].deliver(outputs({ method: 'phone', at: '2026-11-28T09:30:00.000Z' }), patients[0])
    expect(mail[0].text).not.toContain('Consent')
    expect(mail[0].text.endsWith('P\nECG today.')).toBe(true)
    expect(mail[1].text.endsWith('P\nECG today.\n\nConsent: Given on the patient phone · 2026-11-28T09:30:00.000Z')).toBe(true)
    expect(mail[1].text.match(/Consent:/g)).toHaveLength(1)
  })

  it('never reads a Notion Consent section back as something the patient said', async () => {
    const fake = async (url: string) => {
      if (url.includes('/databases/database-id/query')) return json({ results: [{ id: 'page-1', properties: { Date: { date: { start: '2026-11-12' } } } }] })
      if (url.includes('/blocks/page-1/children')) {
        return json({ results: [
          { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Subjective' }] } },
          { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'Chest tightness' }] } },
          { type: 'heading_3', heading_3: { rich_text: [{ plain_text: 'Consent' }] } },
          { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'Verbal, doctor-confirmed · 2026-11-12T09:30:00.000Z' }] } },
        ] })
      }
      throw new Error(`unexpected ${url}`)
    }
    const visit = await readNotionLastVisit(fake, notionEnv, 'R. Menon')
    expect(visit?.said).toEqual(['Chest tightness'])
    expect(JSON.stringify(visit)).not.toContain('doctor-confirmed')
  })
})
