// Connects Google once: opens Google's consent page, catches the reply on this computer,
// and writes GOOGLE_REFRESH_TOKEN into apps/server/.env. Usage: npm run google:auth
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { exec } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { ENV_FILE, env, loadEnv } from '../src/connectors/env'
import { GOOGLE_SCOPES } from '../src/connectors/google'

loadEnv()
const id = env('GOOGLE_CLIENT_ID')
const secret = env('GOOGLE_CLIENT_SECRET')
if (!id || !secret) {
  console.error('Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in apps/server/.env first (an OAuth client of type "Desktop app").')
  process.exit(1)
}

const PORT = 53682
const redirect = `http://127.0.0.1:${PORT}/callback`
const state = randomUUID()
const url =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: GOOGLE_SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state })

function saveToken(token: string) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8').split(/\r?\n/) : []
  const i = lines.findIndex(l => /^\s*GOOGLE_REFRESH_TOKEN\s*=/.test(l))
  if (i >= 0) lines[i] = `GOOGLE_REFRESH_TOKEN=${token}`
  else lines.push(`GOOGLE_REFRESH_TOKEN=${token}`)
  writeFileSync(ENV_FILE, lines.join('\n').replace(/\n*$/, '\n'))
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? '/', redirect)
  if (u.pathname !== '/callback') return res.writeHead(404).end()
  const code = u.searchParams.get('code')
  if (u.searchParams.get('state') !== state || !code) {
    res.writeHead(400, { 'content-type': 'text/plain' }).end(`Google sign-in did not finish: ${u.searchParams.get('error') ?? 'bad state'}`)
    return
  }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  })
  const j = (await r.json()) as { refresh_token?: string; error_description?: string }
  if (!j.refresh_token) {
    res.writeHead(400, { 'content-type': 'text/plain' }).end(`No refresh token: ${j.error_description ?? r.status}`)
    console.error('No refresh token came back:', j.error_description ?? r.status)
    process.exit(1)
  }
  saveToken(j.refresh_token)
  res.writeHead(200, { 'content-type': 'text/html' }).end('<p style="font:16px system-ui;padding:40px">Google is connected to Consult. You can close this tab.</p>')
  console.log(`Connected. GOOGLE_REFRESH_TOKEN written to ${ENV_FILE}`)
  server.close()
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('Opening Google sign-in. If no browser opens, visit:\n\n' + url + '\n')
  const open = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`
  exec(open, () => {})
})
