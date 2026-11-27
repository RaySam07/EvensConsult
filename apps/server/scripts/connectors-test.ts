// Checks every connector in apps/server/.env without touching patient data.
// Telegram and Slack get one short "connected" message; Notion and Google are only signed in to.
// Usage: npm run connectors:test
import { env, loadEnv } from '../src/connectors/env'
import { telegramReady, telegramSend } from '../src/connectors/telegram'
import { slackReady, slackSend } from '../src/connectors/slack'
import { notionReady } from '../src/connectors/notion'
import { googleReady } from '../src/connectors/google'
import { call } from '../src/connectors/http'

loadEnv()
const rows: [string, string][] = []
async function check(name: string, ready: boolean, how: string, run: () => Promise<string>) {
  if (!ready) return rows.push([name, `○ not connected · ${how}`])
  try {
    rows.push([name, `● ${await run()}`])
  } catch (e) {
    rows.push([name, `× ${(e as Error).message}`])
  }
}

await check('Telegram · patient', telegramReady() && !!env('TELEGRAM_PATIENT_CHAT'), 'TELEGRAM_BOT_TOKEN + TELEGRAM_PATIENT_CHAT', async () => {
  await telegramSend(env('TELEGRAM_PATIENT_CHAT'), 'Consult is connected. Visit summaries will arrive here.')
  return 'test message sent'
})
await check('Telegram · team', telegramReady() && !!env('TELEGRAM_TEAM_CHAT'), 'TELEGRAM_BOT_TOKEN + TELEGRAM_TEAM_CHAT', async () => {
  await telegramSend(env('TELEGRAM_TEAM_CHAT'), 'Consult is connected. Orders from the doctor will arrive here.')
  return 'test message sent'
})
await check('Slack', slackReady(), 'SLACK_WEBHOOK_URL', async () => {
  await slackSend('Consult is connected', ['Orders from the doctor will arrive here.'])
  return 'test message posted'
})
await check('Notion', notionReady(), 'NOTION_TOKEN + NOTION_DATABASE_ID', async () => {
  const db = await call<{ title?: { plain_text: string }[] }>('Notion', `${env('NOTION_API') || 'https://api.notion.com'}/v1/databases/${env('NOTION_DATABASE_ID').replace(/-/g, '')}`, {
    headers: { authorization: `Bearer ${env('NOTION_TOKEN')}`, 'notion-version': '2022-06-28' },
  })
  return `database "${db.title?.map(t => t.plain_text).join('') || 'untitled'}" reachable`
})
await check('Google', googleReady(), 'npm run google:auth', async () => {
  const r = await call<{ access_token?: string }>('Google', 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), refresh_token: env('GOOGLE_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
  })
  return r.access_token ? 'signed in (Docs, Calendar, Gmail)' : 'no access token'
})

for (const [k, v] of rows) console.log(`${k.padEnd(20)} ${v}`)
