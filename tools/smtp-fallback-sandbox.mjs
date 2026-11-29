// Local SMTP fallback proof. Runs the real server and delivery pipeline with OAuth absent,
// a localhost Notion fake, a localhost Claude fake and a localhost SMTP server.
import { createServer } from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = resolve(root, 'docs/proof/smtp-fallback-sandbox')
const serverPort = Number(process.env.SMTP_SANDBOX_SERVER_PORT ?? 8793)
const speed = Number(process.env.SANDBOX_SPEED ?? 20)
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function startJsonFake(name, handler) {
  const records = []
  const server = createServer(async (req, res) => {
    const text = await readBody(req)
    let body = text
    try { body = text ? JSON.parse(text) : undefined } catch {}
    records.push({ service: name, method: req.method, url: req.url, body })
    const result = await handler(req, body)
    res.writeHead(result?.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(result?.body ?? {}))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return { records, origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r)) }
}

function startNotionFake() {
  return startJsonFake('notion', req => {
    const url = new URL(req.url ?? '/', 'http://sandbox.local')
    if (req.method === 'POST' && url.pathname === '/databases/database-id/query') return { body: { results: [{ id: 'page-1', created_time: '2026-11-12T09:00:00Z', properties: { Date: { date: { start: '2026-11-12' } } } }] } }
    if (req.method === 'GET' && url.pathname === '/blocks/page-1/children') return { body: { results: [
      { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Objective' }] } },
      { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'BP 152/94' }] } },
      { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Plan' }] } },
      { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'start amlodipine 5mg' }] } },
    ] } }
    if (req.method === 'POST' && url.pathname === '/pages') return { body: { id: 'smtp-notion-page', url: 'http://sandbox.local/notion/smtp-notion-page' } }
    return { body: {}, status: 404 }
  })
}

function startClaudeFake() {
  return startJsonFake('claude', req => {
    if (req.method === 'POST' && String(req.url).startsWith('/v1/messages')) return { body: { content: [{ text: JSON.stringify({
      soap: {
        s: 'Chest tightness for 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took ibuprofen this week; BP 138/86, previously 152/94.',
        o: 'BP 138/86.',
        a: 'For the treating doctor to assess.',
        p: 'Stop ibuprofen; use paracetamol if needed; ECG today; review Tuesday morning.',
      },
      letterBody: 'नमस्ते R. Menon,\n\nआज की मुलाकात का सारांश:\n• Chest tightness, 3 days\n• सीढ़ियों पर बिगड़ता है\n• आराम से कम होता है\n• No spread to arm or jaw\n• सांस ठीक है\n• Took ibuprofen this week\n• BP 138/86, was 152/94\n• Stop ibuprofen\n• Paracetamol if needed\n• ECG today\n• Next visit: Tuesday morning',
    }) }] } }
    return { body: {}, status: 404 }
  })
}

function startSmtpFake() {
  const messages = []
  const server = net.createServer(socket => {
    socket.write('220 smtp-fallback-sandbox ESMTP\r\n')
    let buf = '', dataMode = false, data = '', recipients = []
    socket.on('data', chunk => {
      buf += chunk
      while (true) {
        if (dataMode) {
          const end = buf.indexOf('\r\n.\r\n')
          if (end < 0) return
          data += buf.slice(0, end + 2)
          buf = buf.slice(end + 5)
          dataMode = false
          messages.push({ recipients: [...recipients], raw: data })
          data = ''
          recipients = []
          socket.write('250 queued\r\n')
          continue
        }
        const idx = buf.indexOf('\r\n')
        if (idx < 0) return
        const line = buf.slice(0, idx)
        buf = buf.slice(idx + 2)
        const cmd = line.split(/\s+/)[0].toUpperCase()
        if (cmd === 'EHLO' || cmd === 'HELO') socket.write('250-smtp-fallback-sandbox\r\n250-8BITMIME\r\n250-SMTPUTF8\r\n250 AUTH PLAIN LOGIN\r\n')
        else if (cmd === 'AUTH') socket.write('235 authenticated\r\n')
        else if (cmd === 'MAIL' || cmd === 'NOOP' || cmd === 'RSET') socket.write('250 ok\r\n')
        else if (cmd === 'RCPT') {
          recipients.push(line.match(/<([^>]+)>/)?.[1] ?? line)
          socket.write('250 ok\r\n')
        } else if (cmd === 'DATA') {
          dataMode = true
          data = ''
          socket.write('354 end with dot\r\n')
        } else if (cmd === 'QUIT') socket.write('221 bye\r\n')
        else socket.write('250 ok\r\n')
      }
    })
  })
  return new Promise(resolveListen => server.listen(0, '127.0.0.1', () => resolveListen({
    port: server.address().port,
    messages,
    close: () => new Promise(r => server.close(r)),
  })))
}

async function waitHttp(url, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try { if ((await fetch(url)).ok) return } catch {}
    await sleep(200)
  }
  throw new Error(`timed out waiting for ${url}`)
}

async function waitFor(label, fn, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await fn()
    if (value) return value
    await sleep(150)
  }
  throw new Error(`timed out waiting for ${label}`)
}

function startServer(env) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: resolve(root, 'apps/server'),
    env: { ...process.env, CONSULT_DOTENV: 'off', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', d => (output += d))
  child.stderr.on('data', d => (output += d))
  return { child, output: () => output }
}

function decodeCalendar(raw) {
  const match = raw.match(/Content-Type: text\/calendar[\s\S]*?\r?\n\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n--/)
  return match ? Buffer.from(match[1].replace(/\s/g, ''), 'base64').toString('utf8') : ''
}

async function main() {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const notion = await startNotionFake()
  const claude = await startClaudeFake()
  const smtp = await startSmtpFake()
  const env = {
    PORT: String(serverPort),
    STT: 'off',
    REPLAY: '',
    MEMORY: 'off',
    CONSULT_TOKEN: 'smtp-sandbox-token',
    GMAIL_TRANSPORT: 'smtp',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_USER: 'doctor@example.com',
    SMTP_PASS: 'sandbox-app-password',
    SMTP_FROM: 'doctor@example.com',
    CLINIC_EMAIL: 'clinic@example.com',
    NURSE_EMAIL: 'nurse@example.com',
    PATIENT_EMAIL_OVERRIDE: 'patient.demo@example.com',
    NOTION_TOKEN: 'sandbox-notion',
    NOTION_DATABASE_ID: 'database-id',
    NOTION_API_BASE_URL: notion.origin,
    ANTHROPIC_API_KEY: 'sandbox-claude',
    ANTHROPIC_API_BASE_URL: claude.origin,
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    GOOGLE_TOKEN_FILE: '/tmp/consult-smtp-sandbox-no-token.json',
  }
  const server = startServer(env)
  const failures = []
  let state, outputs, deliveries = [], integrations
  try {
    await waitHttp(`http://127.0.0.1:${serverPort}/health?token=smtp-sandbox-token`)
    const ws = new WebSocket(`ws://127.0.0.1:${serverPort}/ws?token=smtp-sandbox-token`)
    await new Promise((resolveOpen, reject) => {
      ws.addEventListener('open', resolveOpen, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    const send = msg => ws.send(JSON.stringify(msg))
    const getState = async () => (await (await fetch(`http://127.0.0.1:${serverPort}/state?token=smtp-sandbox-token`)).json()).state
    send({ type: 'hello', role: 'viewer' })
    await waitFor('initial brief', async () => (await getState()).screen === 'brief')
    send({ type: 'consent', ok: true })
    send({ type: 'menu', action: 'start' })
    await waitFor('listening', async () => (await getState()).screen === 'listen')
    send({ type: 'replay', visit: 'menon', speed })
    await waitFor('close screen', async () => (await getState()).screen === 'close', 20000)
    await waitFor('Claude preview', async () => {
      const o = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=smtp-sandbox-token`)).json()
      return o?.writer === 'claude' && o.preview ? o : undefined
    }, 10000)
    send({ type: 'gesture', gesture: 'tap' })
    deliveries = await waitFor('deliveries complete', async () => {
      const ds = await (await fetch(`http://127.0.0.1:${serverPort}/deliveries?token=smtp-sandbox-token`)).json()
      return ds.length && ds.every(d => d.status !== 'pending') ? ds : undefined
    }, 20000)
    state = await getState()
    outputs = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=smtp-sandbox-token`)).json()
    integrations = await (await fetch(`http://127.0.0.1:${serverPort}/integrations?token=smtp-sandbox-token`)).json()
    ws.close()
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error))
  } finally {
    server.child.kill('SIGTERM')
    await Promise.all([notion.close(), claude.close(), smtp.close()])
  }

  const followups = smtp.messages.filter(m => m.raw.includes('invite.ics'))
  const ics = decodeCalendar(followups[0]?.raw ?? '')
  const recipients = smtp.messages.flatMap(m => m.recipients)
  const expectations = [
    ['Four SMTP messages accepted', smtp.messages.length === 4],
    ['SMTP recipients match clinic and patient boundaries', recipients.includes('clinic@example.com') && recipients.includes('patient.demo@example.com') && recipients.includes('nurse@example.com') && recipients.filter(r => r === 'clinic@example.com').length === 2],
    ['Follow-up uses clinic-only .ics invite', followups.length === 1 && followups[0].recipients.includes('clinic@example.com') && !followups[0].recipients.includes('patient.demo@example.com')],
    ['ICS attachment is a METHOD:REQUEST in clinic timezone', ics.includes('METHOD:REQUEST') && ics.includes('DTSTART;TZID=Asia/Dubai:')],
    ['Notion page write', notion.records.filter(r => r.method === 'POST' && String(r.url).includes('/pages')).length === 1],
    ['Claude rewrite', claude.records.filter(r => r.method === 'POST' && String(r.url).includes('/v1/messages')).length === 1],
    ['All four deliveries sent', deliveries.length === 4 && deliveries.every(d => d.status === 'sent')],
    ['SMTP delivery details are honest', ['note', 'letter', 'orders'].every(id => deliveries.some(d => d.id === id && String(d.detail).includes('SMTP sent')))],

    ['Calendar detail is SMTP fallback', deliveries.some(d => d.id === 'followup' && String(d.detail).includes('SMTP .ics invite'))],
    ['Google remains honestly demo', integrations?.google === 'demo'],
    ['Claude writer provenance marked', outputs?.writer === 'claude'],
    ['Visit reaches sent state', state?.screen === 'sent'],
  ]
  for (const [label, ok] of expectations) if (!ok) failures.push(`missing expectation: ${label}`)

  writeFileSync(join(outDir, 'messages.json'), JSON.stringify({ warning: 'LOCAL SANDBOX ONLY: localhost SMTP received these invented-patient messages. No Gmail account or external network was contacted.', messages: smtp.messages.map(m => ({ recipients: m.recipients, raw: m.raw })) }, null, 2))
  writeFileSync(join(outDir, 'final-state.json'), JSON.stringify({ state, outputs, deliveries, integrations }, null, 2))
  const rows = expectations.map(([label, ok]) => `| ${label} | ${ok ? 'pass' : 'FAIL'} |`).join('\n')
  const deliveryRows = deliveries.map(d => `| ${d.label} | ${d.apps} | ${d.status} | ${d.detail ?? ''} |`).join('\n')
  writeFileSync(join(outDir, 'report.md'), `# Local SMTP fallback sandbox proof

Generated: ${new Date().toISOString()}
Command: \`node tools/smtp-fallback-sandbox.mjs\` · replay speed ${speed}x

**This is not live validation.** The real Consult server ran with Google OAuth absent, Gmail transport forced to SMTP, a localhost SMTP server, and localhost Notion/Claude fakes. It proves the fallback path end-to-end without contacting Gmail, Google, Notion, Anthropic or any external network.

## Checks

| Check | Result |
| --- | --- |
${rows}

## Final deliveries

| Delivery | Apps | Status | Detail |
| --- | --- | --- | --- |
${deliveryRows}

Artifacts: \`messages.json\` records the exact localhost SMTP message bodies; \`final-state.json\` keeps outputs, integrations and delivery statuses.

${failures.length ? `## Failures\n\n${failures.map(x => `- ${x}`).join('\n')}` : 'No failures. The harness exits nonzero if any expected fallback behavior is absent.'}
`)
  console.log(`smtp fallback sandbox artifacts written to ${outDir}`)
  if (failures.length) {
    console.error(failures.map(x => `- ${x}`).join('\n'))
    process.exit(1)
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
