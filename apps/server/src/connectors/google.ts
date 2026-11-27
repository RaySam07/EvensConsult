// Google Workspace: the note as a Google Doc (Drive converts it), the follow-up in Calendar, the letter by Gmail.
// Setup: a Google Cloud OAuth client of type "Desktop app" with the Drive, Calendar and Gmail APIs enabled;
// put its id and secret in .env, then `npm run google:auth` once to sign in and store the refresh token.
import { call, ConnectorError } from './http'
import { env } from './env'

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file', // only files Consult creates
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.send',
]

const base = (k: string, d: string) => env(k) || d
const tokenUrl = () => base('GOOGLE_TOKEN_URL', 'https://oauth2.googleapis.com/token')
const driveUpload = () => base('GOOGLE_DRIVE_UPLOAD', 'https://www.googleapis.com/upload/drive/v3/files')
const calendarApi = () => base('GOOGLE_CALENDAR_API', 'https://www.googleapis.com/calendar/v3')
const gmailApi = () => base('GOOGLE_GMAIL_API', 'https://gmail.googleapis.com/gmail/v1')

export const googleReady = () => !!(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET') && env('GOOGLE_REFRESH_TOKEN'))

let cached: { token: string; until: number } | undefined
let inflight: Promise<string> | undefined

/** One sign-in shared by Docs, Calendar and Gmail, even when they start at the same moment. */
function accessToken(): Promise<string> {
  if (cached && Date.now() < cached.until) return Promise.resolve(cached.token)
  inflight ??= fetchToken().finally(() => (inflight = undefined))
  return inflight
}

async function fetchToken(): Promise<string> {
  const r = await call<{ access_token: string; expires_in: number }>('Google', tokenUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('GOOGLE_CLIENT_ID'),
      client_secret: env('GOOGLE_CLIENT_SECRET'),
      refresh_token: env('GOOGLE_REFRESH_TOKEN'),
      grant_type: 'refresh_token',
    }),
  })
  if (!r?.access_token) throw new ConnectorError('Google: no access token')
  cached = { token: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 }
  return cached.token
}

const auth = async () => ({ authorization: `Bearer ${await accessToken()}` })

/** Uploads HTML and lets Drive convert it to a Google Doc. Returns the Doc's link. */
export async function docsCreate(title: string, html: string): Promise<string> {
  const boundary = `consult${Date.now()}`
  const body =
    `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: title, mimeType: 'application/vnd.google-apps.document' }) +
    `\r\n--${boundary}\r\ncontent-type: text/html; charset=UTF-8\r\n\r\n${html}\r\n--${boundary}--`
  const r = await call<{ id: string }>('Google Docs', `${driveUpload()}?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { ...(await auth()), 'content-type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return `https://docs.google.com/document/d/${r.id}/edit`
}

/** Adds a 20-minute event to the doctor's primary calendar. Returns the event link. */
export async function calendarInsert(summary: string, description: string, start: Date, timeZone: string): Promise<string> {
  const end = new Date(start.getTime() + 20 * 60 * 1000)
  const r = await call<{ htmlLink: string }>('Google Calendar', `${calendarApi()}/calendars/primary/events`, {
    method: 'POST',
    headers: await auth(),
    json: { summary, description, start: { dateTime: start.toISOString(), timeZone }, end: { dateTime: end.toISOString(), timeZone } },
  })
  return r.htmlLink
}

const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Sends a plain-text email from the signed-in account. */
export async function gmailSend(to: string, subject: string, body: string): Promise<void> {
  const raw = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(body, 'utf8').toString('base64'),
  ].join('\r\n')
  await call('Gmail', `${gmailApi()}/users/me/messages/send`, { method: 'POST', headers: await auth(), json: { raw: b64url(raw) } })
}

export function resetGoogleToken() {
  cached = undefined
  inflight = undefined
}
