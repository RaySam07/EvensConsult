// Google OAuth, Gmail and Calendar over raw REST fetch. Secrets stay in .env and .local/google.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hardenFile } from '../secure-file'
import { dirname, resolve } from 'node:path'
import nodemailer from 'nodemailer'
import { repoRoot } from '../engine/rules'
import { daysToDate } from '../engine/availability'
import { parseLabEmail, type LabResult } from '../engine/labs'
import { candidateStarts, slotResult } from '../engine/availability'
import type { AvailabilityResult } from '../services'
import { bearer, fetchJson, form, type FetchLike } from './http'

export const GOOGLE_TOKEN_FILE = resolve(repoRoot, '.local/google.json')
const GOOGLE_API_BASE = 'https://www.googleapis.com'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'

export function googleTokenFile(env: Env = process.env) {
  return env.GOOGLE_TOKEN_FILE ?? GOOGLE_TOKEN_FILE
}

function googleApiBase(env: Env) {
  return (env.GOOGLE_API_BASE_URL ?? GOOGLE_API_BASE).replace(/\/$/, '')
}
export const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly'

type Env = Record<string, string | undefined>

interface GoogleTokens {
  refresh_token?: string
  access_token?: string
  expires_at?: number
}

export function readGoogleTokens(file = googleTokenFile()): GoogleTokens {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

function writeGoogleTokens(tokens: GoogleTokens, file = googleTokenFile()) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(tokens, null, 2), { mode: 0o600 })
  hardenFile(file)
}

export function googleOAuthConfigured(env: Env) {
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}

export function googleConnected(env: Env = process.env) {
  const tokens = readGoogleTokens(googleTokenFile(env))
  return !!(tokens.refresh_token || (tokens.access_token && (tokens.expires_at ?? 0) > Date.now() + 10_000))
}

export function googleAuthUrl(env: Env, redirectUri: string, state = 'consult') {
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state,
  })
  return `${env.GOOGLE_AUTH_URL ?? GOOGLE_AUTH_URL}?${q}`
}

async function tokenRequest(fetchImpl: FetchLike, env: Env, data: Record<string, string>) {
  return fetchJson<{ access_token?: string; refresh_token?: string; expires_in?: number }>(fetchImpl, env.GOOGLE_TOKEN_URL ?? GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form(data),
  })
}

export async function exchangeGoogleCode(fetchImpl: FetchLike, env: Env, code: string, redirectUri: string) {
  const { data } = await tokenRequest(fetchImpl, env, {
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  })
  if (!data.refresh_token && !data.access_token) throw new Error('Google returned no token')
  const existing = readGoogleTokens(googleTokenFile(env))
  const tokens = { ...existing, refresh_token: data.refresh_token ?? existing.refresh_token, access_token: data.access_token, expires_at: Date.now() + (data.expires_in ?? 3500) * 1000 }
  writeGoogleTokens(tokens, googleTokenFile(env))
  return tokens
}

const refreshes = new Map<string, Promise<string>>()

async function refreshAccessToken(fetchImpl: FetchLike, env: Env, file: string) {
  // Re-read inside the refresh critical path: a just-finished refresh may already have renewed it.
  const current = readGoogleTokens(file)
  if (current.access_token && (current.expires_at ?? 0) > Date.now() + 60_000) return current.access_token
  if (!current.refresh_token) throw new Error('Google is not connected')
  const { data } = await tokenRequest(fetchImpl, env, {
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
    refresh_token: current.refresh_token,
    grant_type: 'refresh_token',
  })
  if (!data.access_token) throw new Error('Google refresh returned no access token')
  writeGoogleTokens({ ...current, refresh_token: data.refresh_token ?? current.refresh_token, access_token: data.access_token, expires_at: Date.now() + (data.expires_in ?? 3500) * 1000 }, file)
  return data.access_token
}

async function accessToken(fetchImpl: FetchLike, env: Env) {
  const file = googleTokenFile(env)
  const tokens = readGoogleTokens(file)
  if (tokens.access_token && (tokens.expires_at ?? 0) > Date.now() + 60_000) return tokens.access_token
  if (!tokens.refresh_token) throw new Error('Google is not connected')
  const existing = refreshes.get(file)
  if (existing) return existing
  const refreshing = refreshAccessToken(fetchImpl, env, file)
  refreshes.set(file, refreshing)
  try {
    return await refreshing
  } finally {
    if (refreshes.get(file) === refreshing) refreshes.delete(file)
  }
}

export async function googleApi<T = unknown>(fetchImpl: FetchLike, env: Env, path: string, init: RequestInit = {}, timeoutMs?: number) {
  const token = await accessToken(fetchImpl, env)
  return fetchJson<T>(fetchImpl, `${googleApiBase(env)}${path}`, {
    ...init,
    headers: { ...bearer(token), 'content-type': 'application/json', ...(init.headers ?? {}) },
  }, timeoutMs)
}

function b64(input: string | Buffer) {
  return Buffer.from(input).toString('base64url')
}

function encodedWord(s: string) {
  return /[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=` : s
}

function headerText(s: string) {
  return s.replace(/[\r\n]+/g, ' ').replace(/[\x00-\x1f\x7f]/g, '').trim()
}

function address(s: string, field: string) {
  const clean = headerText(s)
  if (!/^[^\s@,<>]+@[^\s@,<>]+$/.test(clean)) throw new Error(`${field} is not a single safe email address`)
  return clean
}

function base64Lines(input: string) {
  const encoded = Buffer.from(input, 'utf8').toString('base64')
  const lines: string[] = []
  for (let i = 0; i < encoded.length; i += 76) lines.push(encoded.slice(i, i + 76))
  return lines.join('\r\n')
}

export function buildEmail(args: { to: string; subject: string; body: string; from?: string; cc?: string; ics?: string }) {
  const headers = [
    `To: ${address(args.to, 'To')}`,
    ...(args.cc ? [`Cc: ${address(args.cc, 'Cc')}`] : []),
    ...(args.from ? [`From: ${address(args.from, 'From')}`] : []),
    `Subject: ${encodedWord(headerText(args.subject))}`,
    'MIME-Version: 1.0',
  ]
  let body: string
  if (args.ics) {
    const boundary = 'consult-boundary'
    headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`)
    body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(args.body),
      `--${boundary}`,
      'Content-Type: text/calendar; method=REQUEST; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="invite.ics"',
      '',
      base64Lines(args.ics),
      `--${boundary}--`,
    ].join('\r\n')
  } else {
    headers.push('Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64')
    body = base64Lines(args.body)
  }
  return b64([...headers, '', body].join('\r\n'))
}

export async function gmailSend(fetchImpl: FetchLike, env: Env, args: { to: string; subject: string; body: string; cc?: string; ics?: string }) {
  const raw = buildEmail(args)
  const mode = env.GMAIL_MODE === 'send' ? 'send' : 'draft'
  const path = mode === 'send' ? '/gmail/v1/users/me/messages/send' : '/gmail/v1/users/me/drafts/create'
  const payload = mode === 'send' ? { raw } : { message: { raw } }
  const { data } = await googleApi<{ id?: string }>(fetchImpl, env, path, { method: 'POST', body: JSON.stringify(payload) })
  return { id: data.id, mode }
}

export async function gmailLabs(fetchImpl: FetchLike, env: Env, patientName: string): Promise<LabResult[]> {
  const sender = env.LAB_SENDER ?? 'results@citylab.example'
  const q = new URLSearchParams({ q: `from:${sender} newer_than:7d INR "${patientName}"`, maxResults: '10' })
  const list = await googleApi<{ messages?: { id: string }[] }>(fetchImpl, env, `/gmail/v1/users/me/messages?${q}`)
  const out: LabResult[] = []
  for (const item of list.data.messages ?? []) {
    const msg = await googleApi<Parameters<typeof parseLabEmail>[0]>(fetchImpl, env, `/gmail/v1/users/me/messages/${item.id}?format=full`)
    out.push(...parseLabEmail(msg.data, sender, patientName).filter(l => l.name === 'INR'))
  }
  const latest = new Map<string, LabResult>()
  for (const lab of out) if ((latest.get(lab.name)?.date ?? '') <= lab.date) latest.set(lab.name, lab)
  return [...latest.values()]
}

export interface CalendarBrief {
  patientName: string
  slot: string
  reason?: string
  start: string
  source: 'Calendar'
}

export async function calendarConsults(fetchImpl: FetchLike, env: Env, now = new Date()): Promise<CalendarBrief[]> {
  const q = new URLSearchParams({ timeMin: now.toISOString(), maxResults: '10', singleEvents: 'true', orderBy: 'startTime', q: 'Consult' })
  const { data } = await googleApi<{ items?: { summary?: string; description?: string; start?: { dateTime?: string; date?: string } }[] }>(fetchImpl, env, `/calendar/v3/calendars/primary/events?${q}`)
  return (data.items ?? []).flatMap(ev => {
    const m = ev.summary?.match(/^Consult\s+·\s+(.+)$/i)
    const start = ev.start?.dateTime ?? ev.start?.date
    if (!m || !start) return []
    const d = new Date(start)
    return [{
      patientName: m[1].trim(),
      slot: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: env.CLINIC_TZ ?? 'Asia/Dubai' }),
      reason: ev.description?.match(/^Reason:\s*(.+)$/im)?.[1]?.trim(),
      start,
      source: 'Calendar' as const,
    }]
  })
}

function zonedDate(now: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  return { y: Number(get('year')), m: Number(get('month')), d: Number(get('day')), day: days.indexOf(get('weekday').toLowerCase()) }
}

function addDays(y: number, m: number, d: number, n: number) {
  const date = new Date(Date.UTC(y, m - 1, d + n))
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() }
}

export function resolveFollowup(when: string, now = new Date(), tz = 'Asia/Dubai') {
  const lower = when.toLowerCase()
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const base = zonedDate(now, tz)
  let offset = 0
  const dated = daysToDate(lower, base)
  if (dated !== undefined) offset = dated
  else if (lower.includes('tomorrow')) offset = 1
  else if (lower.includes('next week')) offset = 7
  else {
    const inN = lower.match(/\bin\s+(\d+|one|two|three|four|five|six|seven)\s+(days?|weeks?)\b/)
    if (inN) {
      const numbers: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }
      const n = Number(inN[1]) || numbers[inN[1]] || 0
      offset = n * (inN[2].startsWith('week') ? 7 : 1)
    } else {
      const day = days.findIndex(d => lower.includes(d))
      if (day >= 0) offset = (day - base.day + 7) % 7 || 7
    }
  }
  const target = addDays(base.y, base.m, base.d, offset)
  const exact12 = lower.match(/\b(\d{1,2}):([0-5]\d)\s*(am|pm)\b/)
  const exact24 = exact12 ? undefined : lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)
  let hour = lower.includes('afternoon') ? 14 : lower.includes('evening') ? 18 : 9
  let minute = 0
  if (exact12) {
    hour = Number(exact12[1]) % 12 + (exact12[3] === 'pm' ? 12 : 0)
    minute = Number(exact12[2])
  } else if (exact24) {
    hour = Number(exact24[1])
    minute = Number(exact24[2])
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${target.y}-${pad(target.m)}-${pad(target.d)}`
  const endDay = hour === 23 ? addDays(target.y, target.m, target.d, 1) : target
  const endDate = `${endDay.y}-${pad(endDay.m)}-${pad(endDay.d)}`
  return {
    start: { dateTime: `${date}T${pad(hour)}:${pad(minute)}:00`, timeZone: tz },
    end: { dateTime: `${endDate}T${pad((hour + 1) % 24)}:${pad(minute)}:00`, timeZone: tz },
  }
}

export async function calendarInsert(fetchImpl: FetchLike, env: Env, title: string, when: string) {
  const tz = env.CLINIC_TZ ?? 'Asia/Dubai'
  const event = { summary: title, description: 'Created by Consult after doctor approval', ...resolveFollowup(when, new Date(), tz) }
  const { data } = await googleApi<{ id?: string; htmlLink?: string }>(fetchImpl, env, '/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify(event) })
  return data
}

function zoneOffsetMinutes(utcMs: number, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value)
  return Math.round((Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second')) - utcMs) / 60_000)
}

/** RFC 3339 for a clinic wall-clock time ("2026-12-01T09:00:00"), with that timezone's offset on that date. */
export function zonedRfc3339(local: string, tz: string) {
  const [date, time] = local.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm, ss = 0] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, hh, mm, ss)
  let offset = zoneOffsetMinutes(wall, tz)
  offset = zoneOffsetMinutes(wall - offset * 60_000, tz)
  const pad = (n: number) => String(n).padStart(2, '0')
  const abs = Math.abs(offset)
  return `${date}T${pad(hh)}:${pad(mm)}:${pad(ss)}${offset < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

function localPlus(date: string, minutes: number) {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, 0, minutes))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:00`
}

/**
 * Is the follow-up the doctor just said free on the primary calendar? Same start and duration as the
 * event calendarInsert would create, then up to three later 30-minute starts that day. One freeBusy
 * read with a short timeout; any error, timeout or malformed reply returns undefined, never "free".
 */
export async function calendarAvailability(fetchImpl: FetchLike, env: Env, when: string, now = new Date(), timeoutMs = 3000): Promise<AvailabilityResult | undefined> {
  const tz = env.CLINIC_TZ ?? 'Asia/Dubai'
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const slot = resolveFollowup(when, now, tz)
    const [date, time] = slot.start.dateTime.split('T')
    const [hh, mm] = time.split(':').map(Number)
    const duration = Math.round((Date.parse(`${slot.end.dateTime}Z`) - Date.parse(`${slot.start.dateTime}Z`)) / 60_000)
    const starts = candidateStarts(hh * 60 + mm)
    const at = (minutes: number) => Date.parse(zonedRfc3339(localPlus(date, minutes), tz))
    const body = {
      timeMin: zonedRfc3339(localPlus(date, starts[0]), tz),
      timeMax: zonedRfc3339(localPlus(date, starts.at(-1)! + duration), tz),
      timeZone: tz,
      items: [{ id: 'primary' }],
    }
    const request = googleApi<{ calendars?: Record<string, { busy?: { start?: string; end?: string }[]; errors?: unknown[] }> }>(fetchImpl, env, '/calendar/v3/freeBusy', { method: 'POST', body: JSON.stringify(body) }, timeoutMs)
    request.catch(() => undefined)
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Calendar availability timed out')), timeoutMs)
    })
    const { data } = await Promise.race([request, timeout])
    const primary = data.calendars?.primary
    if (!primary || primary.errors?.length || !Array.isArray(primary.busy)) return undefined
    const busy = primary.busy.map(b => [Date.parse(b.start ?? ''), Date.parse(b.end ?? '')] as const)
    if (busy.some(([s, e]) => Number.isNaN(s) || Number.isNaN(e))) return undefined
    const isFree = (start: number) => !busy.some(([s, e]) => at(start) < e && at(start + duration) > s)
    const [y, m, d] = date.split('-').map(Number)
    return slotResult(new Date(Date.UTC(y, m - 1, d)).getUTCDay(), starts, isFree, 'Calendar')
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

function icsText(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
}

export function buildIcs(title: string, when: string, env: Env) {
  const tz = env.CLINIC_TZ ?? 'Asia/Dubai'
  const time = resolveFollowup(when, new Date(), tz)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const local = (s: string) => s.replace(/[-:]/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Consult//EN', 'METHOD:REQUEST', 'BEGIN:VEVENT', `UID:${Date.now()}@consult.local`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${tz}:${local(time.start.dateTime)}`, `DTEND;TZID=${tz}:${local(time.end.dateTime)}`, `SUMMARY:${icsText(title)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
}

export function smtpConfigured(env: Env) {
  return !!(env.SMTP_USER && env.SMTP_PASS)
}

export interface SmtpTransport {
  sendMail(args: { from?: string; to: string; subject: string; text: string; attachments?: { filename: string; content: string; contentType: string }[] }): Promise<{ messageId?: string }>
}

export async function smtpSend(env: Env, args: { to: string; subject: string; body: string; ics?: string }, transport?: SmtpTransport) {
  if (!smtpConfigured(env)) throw new Error('SMTP is not configured')
  transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST ?? 'smtp.gmail.com',
    port: Number(env.SMTP_PORT ?? 465),
    secure: Number(env.SMTP_PORT ?? 465) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  })
  const info = await transport.sendMail({
    from: env.SMTP_FROM ?? env.SMTP_USER,
    to: args.to,
    subject: args.subject,
    text: args.body,
    ...(args.ics ? { attachments: [{ filename: 'invite.ics', content: args.ics, contentType: 'text/calendar; method=REQUEST' }] } : {}),
  })
  return { id: info.messageId, mode: 'smtp' as const }
}

export function oauthRedirectUri(env: Env) {
  return env.GOOGLE_REDIRECT_URI ?? `http://localhost:${env.PORT ?? 8787}/oauth/callback`
}

export function googleTokenFileExists() {
  return existsSync(GOOGLE_TOKEN_FILE)
}
