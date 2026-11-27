// Lists the chats that wrote to your Telegram bot, so you can put their ids in apps/server/.env.
// Usage: npm run telegram:chats   (send /start to the bot first, or add it to the team group and say hi)
import { loadEnv } from '../src/connectors/env'
import { telegramChats, telegramReady } from '../src/connectors/telegram'

loadEnv()
if (!telegramReady()) {
  console.error('Set TELEGRAM_BOT_TOKEN in apps/server/.env first (create a bot with @BotFather).')
  process.exit(1)
}
const chats = await telegramChats().catch((e: Error) => {
  console.error(e.message.includes('401') ? 'Telegram rejected the token: check TELEGRAM_BOT_TOKEN.' : e.message)
  process.exit(1)
})
if (!chats.length) console.log('No chats yet: send /start to your bot (or add it to a group and say hi), then run this again.')
for (const c of chats) console.log(`${String(c.id).padEnd(16)} ${c.type.padEnd(11)} ${c.name}`)
console.log('\nPatient stand-in → TELEGRAM_PATIENT_CHAT, care-team group → TELEGRAM_TEAM_CHAT')
