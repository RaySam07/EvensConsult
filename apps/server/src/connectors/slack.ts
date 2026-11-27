// Slack incoming webhook: the nurse's order, posted to the channel the webhook belongs to (e.g. #nurse-station).
// Setup: api.slack.com/apps → your app → Incoming Webhooks → Add New Webhook to Workspace → copy the URL.
import { call } from './http'
import { env } from './env'

export const slackReady = () => /^https:\/\//.test(env('SLACK_WEBHOOK_URL')) || /^http:\/\/(localhost|127\.0\.0\.1)/.test(env('SLACK_WEBHOOK_URL'))

export async function slackSend(text: string, lines: string[]): Promise<void> {
  await call('Slack', env('SLACK_WEBHOOK_URL'), {
    method: 'POST',
    json: {
      text, // the notification line
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `*${text}*` } },
        ...(lines.length ? [{ type: 'section', text: { type: 'mrkdwn', text: lines.map(l => `• ${l}`).join('\n') } }] : []),
        { type: 'context', elements: [{ type: 'mrkdwn', text: 'Sent by Consult on Even G2 when the doctor closed the visit' }] },
      ],
    },
  })
}
