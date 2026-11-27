// Telegram Bot API: the patient's visit summary to their own chat, the order to the care-team group.
// Setup: make a bot with @BotFather, send it /start (and add it to the team group), then `npm run telegram:chats`.
import { call } from './http'
import { env } from './env'

const api = () => env('TELEGRAM_API') || 'https://api.telegram.org'
const bot = () => `${api()}/bot${env('TELEGRAM_BOT_TOKEN')}`

export const telegramReady = () => !!env('TELEGRAM_BOT_TOKEN')

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Sends one HTML-formatted message; returns its id. */
export async function telegramSend(chatId: string, html: string): Promise<number> {
  const r = await call<{ result: { message_id: number } }>('Telegram', `${bot()}/sendMessage`, {
    method: 'POST',
    json: { chat_id: chatId, text: html.slice(0, 4096), parse_mode: 'HTML', link_preview_options: { is_disabled: true } },
  })
  return r.result.message_id
}

/** Every chat that wrote to the bot recently: how a clinic finds the ids for .env. */
export async function telegramChats(): Promise<{ id: number; type: string; name: string }[]> {
  type Chat = { id: number; type: string; title?: string; first_name?: string; last_name?: string; username?: string }
  const r = await call<{ result: { message?: { chat: Chat }; my_chat_member?: { chat: Chat } }[] }>('Telegram', `${bot()}/getUpdates`)
  const seen = new Map<number, { id: number; type: string; name: string }>()
  for (const u of r.result) {
    const c = u.message?.chat ?? u.my_chat_member?.chat
    if (c) seen.set(c.id, { id: c.id, type: c.type, name: c.title ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || '') })
  }
  return [...seen.values()]
}
