// Telegram intake: the patient sends a photo or PDF of a report to the clinic's bot; Consult files it to their record.
// The bot only acknowledges. It never sends a result, a reading or advice back to the patient: that stays with the doctor.
// Setup: TELEGRAM_BOT_TOKEN from @BotFather; optional TELEGRAM_PATIENT_CHATS=okafor=123456,menon=654321 to pin chats to patients.
import type { Patient } from '../engine/rules-data'
import type { ReportDesk } from '../reports-desk'
import { MAX_REPORT_BYTES, REPORT_TYPES } from '../reports-desk'
import type { FetchLike } from './http'

type Env = Record<string, string | undefined>

export interface TgMessage {
  message_id: number
  chat: { id: number; first_name?: string; last_name?: string; title?: string }
  text?: string
  caption?: string
  photo?: { file_id: string; file_size?: number; width: number; height: number }[]
  document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number }
}

export interface TgUpdate {
  update_id: number
  message?: TgMessage
}

export const telegramIntakeReady = (env: Env) => !!env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_INTAKE !== 'off'
const api = (env: Env) => (env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, '')

export const REPLIES = {
  start: 'Hello. Send a photo or PDF of your blood test or scan report here, with your full name in the caption. Your doctor will go through it with you at your visit.',
  received: 'Thank you. Your report is with your doctor, who will go through it with you at your visit. This chat does not give results or advice; if you feel very unwell, call your local emergency number.',
  who: 'Thank you. Please send it again with your full name in the caption, so it reaches the right record.',
  type: 'Please send a photo (JPEG or PNG) or a PDF of the report.',
  big: 'That file is larger than 15 MB. A photo of the page works well.',
} as const

function pinnedChats(env: Env) {
  const map = new Map<number, string>()
  for (const pair of (env.TELEGRAM_PATIENT_CHATS ?? '').split(',')) {
    const [id, chat] = pair.split('=').map(x => x?.trim())
    if (id && chat && /^-?\d+$/.test(chat)) map.set(Number(chat), id)
  }
  return map
}

/** Which patient a message belongs to: a pinned chat first, then a full name (or surname) in the caption. */
export function patientFor(msg: TgMessage, patients: Patient[], env: Env): Patient | undefined {
  const pinned = pinnedChats(env).get(msg.chat.id)
  if (pinned) return patients.find(p => p.id === pinned)
  const words = ` ${(msg.caption ?? msg.text ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ')} `
  const found = patients.filter(p => {
    const surname = p.name.toLowerCase().replace(/[^a-z ]/g, ' ').trim().split(/\s+/).at(-1)
    return !!surname && surname.length > 2 && words.includes(` ${surname} `)
  })
  return found.length === 1 ? found[0] : undefined
}

export interface IntakeContext {
  env: Env
  fetchImpl: FetchLike
  desk: Pick<ReportDesk, 'add'>
  patients: Patient[]
  log?: (line: string) => void
}

async function tg<T>(ctx: IntakeContext, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await ctx.fetchImpl(`${api(ctx.env)}/bot${ctx.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json()) as { ok: boolean; result: T; description?: string }
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`)
  return data.result
}

const reply = (ctx: IntakeContext, msg: TgMessage, text: string) =>
  tg(ctx, 'sendMessage', { chat_id: msg.chat.id, text, reply_to_message_id: msg.message_id }).catch(e => ctx.log?.(`telegram reply failed: ${(e as Error).message}`))

/** Handles one update. Returns the filed report id, if any. */
export async function handleUpdate(update: TgUpdate, ctx: IntakeContext): Promise<string | undefined> {
  const msg = update.message
  if (!msg) return
  const photo = msg.photo?.length ? [...msg.photo].sort((a, b) => b.width * b.height - a.width * a.height)[0] : undefined
  const doc = msg.document
  if (!photo && !doc) {
    if (msg.text?.trim().startsWith('/start')) await reply(ctx, msg, REPLIES.start)
    else await reply(ctx, msg, REPLIES.type)
    return
  }
  const mime = photo ? 'image/jpeg' : doc?.mime_type ?? ''
  if (!REPORT_TYPES[mime] || mime === 'text/plain') {
    await reply(ctx, msg, REPLIES.type)
    return
  }
  if ((photo?.file_size ?? doc?.file_size ?? 0) > MAX_REPORT_BYTES) {
    await reply(ctx, msg, REPLIES.big)
    return
  }
  const patient = patientFor(msg, ctx.patients, ctx.env)
  if (!patient) {
    await reply(ctx, msg, REPLIES.who)
    return
  }
  const file = await tg<{ file_path: string }>(ctx, 'getFile', { file_id: photo?.file_id ?? doc!.file_id })
  const res = await ctx.fetchImpl(`${api(ctx.env)}/file/bot${ctx.env.TELEGRAM_BOT_TOKEN}/${file.file_path}`)
  if (!res.ok) throw new Error(`Telegram download failed ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  const title = (msg.caption ?? '').replace(new RegExp(patient.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/^[\s,.:-]+|[\s,.:-]+$/g, '') || (doc?.file_name?.replace(/\.[^.]+$/, '') ?? 'Report')
  const filed = ctx.desk.add(patient.id, bytes, mime, 'telegram', title.slice(0, 60))
  ctx.log?.(`telegram: report filed for ${patient.id}`)
  await reply(ctx, msg, REPLIES.received)
  return filed.id
}

/** Long-polls getUpdates until stopped. Errors back off and retry; they never stop the server. */
export function startTelegramIntake(ctx: IntakeContext) {
  let offset = 0
  let stopped = false
  const loop = async () => {
    while (!stopped) {
      try {
        const updates = await tg<TgUpdate[]>(ctx, 'getUpdates', { offset, timeout: 25, allowed_updates: ['message'] })
        for (const u of updates) {
          offset = u.update_id + 1
          await handleUpdate(u, ctx).catch(e => ctx.log?.(`telegram intake: ${(e as Error).message}`))
        }
      } catch (e) {
        ctx.log?.(`telegram intake: ${(e as Error).message}`)
        await new Promise(r => setTimeout(r, 5000))
      }
    }
  }
  void loop()
  return { stop: () => (stopped = true) }
}
