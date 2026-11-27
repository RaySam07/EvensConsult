// Google OAuth, Gmail and Calendar over raw REST fetch. Secrets stay in .env and .local/google.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import nodemailer from 'nodemailer'
import { repoRoot } from '../engine/rules'
import { parseLabEmail, type LabResult } from '../engine/labs'
import { bearer, fetchJson, form, type FetchLike } from './http'

export const GOOGLE_TOKEN_FILE = resolve(repoRoot, '.local/google.json')
export const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly'

type Env = Record<string, string | undefined>

interface GoogleTokens {
  refresh_token?: string
  access_token?: string
  expires_at?: number
}

export function readGoogleTokens(file = GOOGLE_TOKEN_FILE): GoogleTokens {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

function writeGoogleTokens(tokens: GoogleTokens, file = GOOGLE_TOKEN_FILE) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(tokens, null, 2))
}

export function googleOAuthConfigured(env: Env) {
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}

export function googleConnected() {
  return !!readGoogleTokens().refresh_token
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
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

async function tokenRequest(fetchImpl: FetchLike, data: Record<string, string>) {
  return fetchJson<{ access_token?: string; refresh_token?: string; expires_in?: number }>(fetchImpl, 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form(data),
  })
}

export async function exchangeGoogleCode(fetchImpl: FetchLike, env: Env, code: string, redirectUri: string) {
  const { data } = await tokenRequest(fetchImpl, {
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  })
  if (!data.refresh_token && !data.access_token) throw new Error('Google returned no token')
  const tokens = { ...readGoogleTokens(), refresh_token: data.refresh_token ?? readGoogleTokens().refresh_token, access_token: data.access_token, expires_at: Date.now() + (data.expires_in ?? 3500) * 1000 }
  writeGoogleTokens(tokens)
  return tokens
}

async function accessToken(fetchImpl: FetchLike, env: Env) {
  const tokens = readGoogleTokens()
  if (tokens.access_token && (tokens.expires_at ?? 0) > Date.now() + 60_000) return tokens.access_token
  if (!tokens.refresh_token) throw new Error('Google is not connected')
  const { data } = await tokenRequest(fetchImpl, {
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
    refresh_token: tokens.refresh_token,
    grant_type: 'refresh_token',
  })
  if (!data.access_token) throw new Error('Google refresh returned no access token')
  writeGoogleTokens({ ...tokens, access_token: data.access_token, expires_at: Date.now() + (data.expires_in ?? 3500) * 1000 })
  return data.access_token
}

export async function googleApi<T = unknown>(fetchImpl: FetchLike, env: Env, path: string, init: RequestInit = {}) {
  const token = await accessToken(fetchImpl, env)
  return fetchJson<T>(fetchImpl, `https://www.googleapis.com${path}`, {
    ...init,
    headers: { ...bearer(token), 'content-type': 'application/json', ...(init.headers ?? {}) },
  })
}

function b64(input: string | Buffer) {
  return Buffer.from(input).toString('base64url')
}

function encodedWord(s: string) {
  return /[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=` : s
}

export function buildEmail(args: { to: string; subject: string; body: string; from?: string; cc?: string; ics?: string }) {
  const headers = [
    `To: ${args.to}`,
    ...(args.cc ? [`Cc: ${args.cc}`] : []),
    ...(args.from ? [`From: ${args.from}`] : []),
    `Subject: ${encodedWord(args.subject)}`,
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
      Buffer.from(args.body, 'utf8').toString('base64'),
      `--${boundary}`,
      'Content-Type: text/calendar; method=REQUEST; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="invite.ics"',
      '',
      Buffer.from(args.ics, 'utf8').toString('base64'),
      `--${boundary}--`,
    ].join('\r\n')
  } else {
    headers.push('Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64')
    body = Buffer.from(args.body, 'utf8').toString('base64')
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
  const q = encodeURIComponent(`from:${sender} INR ${patientName}`)
  const list = await googleApi<{ messages?: { id: string }[] }>(fetchImpl, env, `/gmail/v1/users/me/messages?q=${q}&maxResults=10`)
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

export function resolveFollowup(when: string, now = new Date(), tz = 'Asia/Dubai') {
  const lower = when.toLowerCase()
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const date = new Date(now)
  date.setSeconds(0, 0)
  if (lower.includes('tomorrow')) date.setDate(date.getDate() + 1)
  else {
    const day = days.findIndex(d => lower.includes(d))
    if (day >= 0) {
      const delta = (day - date.getDay() + 7) % 7 || 7
      date.setDate(date.getDate() + delta)
    }
  }
  const hour = lower.includes('afternoon') ? 14 : lower.includes('evening') ? 18 : 9
  const pad = (n: number) => String(n).padStart(2, '0')
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(hour)}:00:00`
  const end = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(hour + 1)}:00:00`
  return { start: { dateTime: local, timeZone: tz }, end: { dateTime: end, timeZone: tz } }
}

export async function calendarInsert(fetchImpl: FetchLike, env: Env, title: string, when: string) {
  const tz = env.CLINIC_TZ ?? 'Asia/Dubai'
  const event = { summary: title, description: 'Created by Consult after doctor approval', ...resolveFollowup(when, new Date(), tz) }
  const { data } = await googleApi<{ id?: string; htmlLink?: string }>(fetchImpl, env, '/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify(event) })
  return data
}

export function buildIcs(title: string, when: string, env: Env) {
  const tz = env.CLINIC_TZ ?? 'Asia/Dubai'
  const time = resolveFollowup(when, new Date(), tz)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const local = (s: string) => s.replace(/[-:]/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Consult//EN', 'METHOD:REQUEST', 'BEGIN:VEVENT', `UID:${Date.now()}@consult.local`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${tz}:${local(time.start.dateTime)}`, `DTEND;TZID=${tz}:${local(time.end.dateTime)}`, `SUMMARY:${title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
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
