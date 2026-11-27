// Lab-result parsing and fixture reads. The parser is deliberately narrow:
// only the configured laboratory sender, and only an exact uppercase INR value.
import { inboxMessages, type GmailMessage, type GmailPayload } from './rules-data'

export interface LabResult {
  name: 'INR' | 'eGFR' | 'K'
  value: number
  date: string // ISO day
  source: string
}

export const DEMO_LAB_SENDER = 'results@citylab.example'

function header(payload: GmailPayload | undefined, name: string): string | undefined {
  return payload?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value
}

function decodeBase64Url(data: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const clean = data.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  const bytes: number[] = []
  let bits = 0
  let bitCount = 0
  for (const ch of clean) {
    const value = alphabet.indexOf(ch)
    if (value < 0) continue
    bits = (bits << 6) | value
    bitCount += 6
    if (bitCount >= 8) {
      bitCount -= 8
      bytes.push((bits >> bitCount) & 0xff)
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes))
}

function textParts(payload: GmailPayload | undefined): string[] {
  if (!payload) return []
  const own = payload.body?.data ? [decodeBase64Url(payload.body.data)] : []
  return [...own, ...(payload.parts ?? []).flatMap(part => textParts(part))]
}

function senderEmail(from: string): string {
  const angle = from.match(/<([^>]+)>/)
  return (angle?.[1] ?? from).trim().toLowerCase()
}

function messageDate(payload: GmailPayload | undefined): string {
  const raw = header(payload, 'Date')
  const ms = raw ? Date.parse(raw) : NaN
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString().slice(0, 10)
}

function normalized(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
}

function mentionsPatient(text: string, patientName?: string) {
  if (!patientName) return true
  const body = ` ${normalized(text)} `
  const patient = normalized(patientName)
  if (body.includes(` ${patient} `)) return true
  const significant = patient.split(' ').filter(part => part.length > 2)
  return significant.length > 0 && significant.every(part => body.includes(` ${part} `))
}

/** Parse a Gmail users.messages.get-shaped message. Returns at most one trusted INR result. */
export function parseLabEmail(message: GmailMessage, allowedSender: string, patientName?: string): LabResult[] {
  const payload = message.payload
  const from = header(payload, 'From')
  if (!from || senderEmail(from) !== allowedSender.trim().toLowerCase()) return []
  const text = textParts(payload).join('\n')
  if (!mentionsPatient(text, patientName)) return []
  const match = text.match(/\bINR[:\s]+(\d+(?:\.\d+)?)\b/)
  if (!match) return []
  const date = messageDate(payload)
  if (!date) return []
  return [{ name: 'INR', value: Number(match[1]), date, source: `Gmail lab email ${shortLabDate(date)}` }]
}

function shortLabDate(iso: string) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** Demo-mode fixture read, keyed by patient. Real Gmail replaces this in the integration story. */
export function demoLabsFor(patientId: string, allowedSender = DEMO_LAB_SENDER): LabResult[] {
  const latest = new Map<string, LabResult>()
  for (const message of inboxMessages[patientId] ?? []) {
    for (const lab of parseLabEmail(message, allowedSender || DEMO_LAB_SENDER)) {
      const old = latest.get(lab.name)
      if (!old || lab.date >= old.date) latest.set(lab.name, lab)
    }
  }
  return [...latest.values()]
}
