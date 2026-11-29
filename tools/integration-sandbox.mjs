// Local integration-contract proof. Runs the real server and delivery pipeline against
// localhost fakes for Google, Notion and Claude, then writes the exact recorded requests.
// This proves request/response wiring without claiming live external writes.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = resolve(root, 'docs/proof/integration-sandbox')
const serverPort = Number(process.env.SANDBOX_SERVER_PORT ?? 8792)
const speed = Number(process.env.SANDBOX_SPEED ?? 20)

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

function b64url(text) {
  return Buffer.from(text, 'utf8').toString('base64url')
}

function safeJson(text) {
  try {
    return text ? JSON.parse(text) : undefined
  } catch {
    return text
  }
}

function redactHeaders(headers) {
  const out = {}
  for (const [key, value] of Object.entries(headers)) {
    out[key] = /authorization|api-key|token|secret/i.test(key) ? '<redacted>' : value
  }
  return out
}

function redactBody(body) {
  if (typeof body !== 'string' || !body.includes('=')) return body
  const params = new URLSearchParams(body)
  let redacted = false
  for (const key of params.keys()) {
    if (/code|token|secret/i.test(key)) {
      params.set(key, '<redacted>')
      redacted = true
    }
  }
  return redacted ? params.toString() : body
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function startFake(name, handler) {
  const records = []
  const server = createServer(async (req, res) => {
    const text = await readBody(req)
    const body = safeJson(text)
    records.push({
      service: name,
      method: req.method,
      url: req.url,
      headers: redactHeaders(req.headers),
      body: redactBody(body),
    })
    try {
      const result = await handler(req, body)
      if (result === undefined) {
        res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: `unhandled ${req.method} ${req.url}` }))
        return
      }
      res.writeHead(result.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(result.body ?? {}))
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
    }
  })
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  return {
    name,
    records,
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise(r => server.close(r)),
  }
}

function json(body, status) {
  return { body, status }
}

function labMessage() {
  const text = 'Patient: R. Menon\nINR: 3.8\nCollected: 26 Nov 2026\nCity Laboratory'
  return {
    id: 'lab-1',
    threadId: 'lab-thread',
    payload: {
      headers: [
        { name: 'From', value: 'City Laboratory <results@citylab.example>' },
        { name: 'Date', value: 'Thu, 26 Nov 2026 08:00:00 +0000' },
      ],
      body: { data: b64url(text) },
    },
  }
}

function calendarStart() {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + 1)
  d.setUTCHours(5, 30, 0, 0)
  return d.toISOString()
}

async function startGoogleFake() {
  let failSends = false
  const fake = await startFake('google', (req, body) => {
    const url = new URL(req.url ?? '/', 'http://sandbox.local')
    if (req.method === 'POST' && url.pathname === '/oauth2/v4/token') {
      const refreshing = typeof body === 'string' && body.includes('grant_type=refresh_token')
      return json({ access_token: refreshing ? 'sandbox-refreshed-access' : 'sandbox-access', refresh_token: 'sandbox-refresh', expires_in: 3600 })
    }
    if (req.method === 'GET' && url.pathname === '/gmail/v1/users/me/messages') return json({ messages: [{ id: 'lab-1' }] })
    if (req.method === 'GET' && url.pathname === '/gmail/v1/users/me/messages/lab-1') return json(labMessage())
    if (req.method === 'GET' && url.pathname === '/calendar/v3/calendars/primary/events') {
      return json({ items: [{ summary: 'Consult · R. Menon', description: 'Reason: Chest tightness', start: { dateTime: calendarStart() } }] })
    }
    if (req.method === 'POST' && url.pathname === '/calendar/v3/calendars/primary/events') {
      return json({ id: 'sandbox-calendar-event', htmlLink: 'http://sandbox.local/calendar/sandbox-calendar-event' })
    }
    if (req.method === 'POST' && (url.pathname === '/gmail/v1/users/me/messages/send' || url.pathname === '/gmail/v1/users/me/drafts/create')) {
      if (failSends) return json({ error: 'sandbox injected Gmail failure' }, 503)
      return json({ id: `sandbox-gmail-${Math.random().toString(36).slice(2, 8)}` })
    }
  })
  fake.setFailSends = value => (failSends = value)
  return fake
}

async function startNotionFake() {
  return startFake('notion', req => {
    const url = new URL(req.url ?? '/', 'http://sandbox.local')
    if (req.method === 'POST' && url.pathname === '/databases/database-id/query') {
      return json({ results: [{ id: 'page-1', created_time: '2026-11-12T09:00:00Z', properties: { Date: { date: { start: '2026-11-12' } } } }] })
    }
    if (req.method === 'GET' && url.pathname === '/blocks/page-1/children') {
      return json({ results: [
        { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Objective' }] } },
        { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'BP 152/94' }] } },
        { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Plan' }] } },
        { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'start amlodipine 5mg' }] } },
      ] })
    }
    if (req.method === 'POST' && url.pathname === '/pages') {
      return json({ id: 'sandbox-notion-page', url: 'http://sandbox.local/notion/sandbox-notion-page' })
    }
  })
}

async function startClaudeFake() {
  return startFake('claude', req => {
    const url = new URL(req.url ?? '/', 'http://sandbox.local')
    if (req.method === 'POST' && url.pathname === '/v1/messages') {
      return json({ content: [{ text: JSON.stringify({
        soap: {
          s: 'Chest tightness for 3 days; worse on stairs; eases with rest; no spread to arm or jaw; breathing fine; took ibuprofen this week; BP 138/86, previously 152/94.',
          o: 'BP 138/86.',
          a: 'For the treating doctor to assess.',
          p: 'Stop ibuprofen; use paracetamol if needed; ECG today; review Tuesday morning.',
        },
        letterBody: 'नमस्ते R. Menon,\n\nआज की मुलाकात का सारांश:\n• Chest tightness, 3 days\n• सीढ़ियों पर बिगड़ता है\n• आराम से कम होता है\n• No spread to arm or jaw\n• सांस ठीक है\n• Took ibuprofen this week\n• BP 138/86, was 152/94\n• Stop ibuprofen\n• Paracetamol if needed\n• ECG today\n• Next visit: Tuesday morning',
      }) }] })
    }
  })
}

async function waitHttp(url, timeoutMs = 15000) {
  const start = Date.now()
  let last = ''
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
      last = `HTTP ${res.status}`
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
    }
    await sleep(200)
  }
  throw new Error(`timed out waiting for ${url}: ${last}`)
}

async function waitFor(label, fn, timeoutMs = 15000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeoutMs) {
    last = await fn()
    if (last) return last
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

function decodeGmailRecords(records) {
  for (const rec of records) {
    const body = rec.body
    const raw = typeof body?.raw === 'string' ? body.raw : typeof body?.message?.raw === 'string' ? body.message.raw : undefined
    if (raw) {
      rec.decodedMime = Buffer.from(raw, 'base64url').toString('utf8')
      if (body.raw) body.raw = `<${raw.length} base64url chars; decoded below>`
      if (body.message?.raw) body.message.raw = `<${raw.length} base64url chars; decoded below>`
    }
  }
}


function validateAudit(text) {
  if (!text.trim()) return { ok: false, entries: [], error: 'empty audit log' }
  let previous = 'genesis'
  const entries = []
  try {
    for (const line of text.trim().split('\n')) {
      const parsed = JSON.parse(line)
      const { previous: seen, hash, ...entry } = parsed
      const expected = createHash('sha256').update(`${previous}:${JSON.stringify(entry)}`).digest('hex')
      if (seen !== previous || hash !== expected) return { ok: false, entries, error: 'hash chain mismatch' }
      entries.push(entry)
      previous = hash
    }
    return { ok: true, entries }
  } catch (error) {
    return { ok: false, entries, error: error instanceof Error ? error.message : String(error) }
  }
}

function count(records, service, method, part) {
  return records.filter(r => r.service === service && r.method === method && String(r.url).includes(part)).length
}

async function main() {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const scratch = mkdtempSync(join(tmpdir(), 'consult-integration-sandbox-'))
  const tokenFile = join(scratch, 'google.json')
  const auditFile = join(scratch, 'audit.jsonl')

  const google = await startGoogleFake()
  const notion = await startNotionFake()
  const claude = await startClaudeFake()
  const env = {
    PORT: String(serverPort),
    STT: 'off',
    REPLAY: '',
    MEMORY: 'off',
    GOOGLE_CLIENT_ID: 'sandbox-client',
    GOOGLE_CLIENT_SECRET: 'sandbox-secret',
    GOOGLE_TOKEN_FILE: tokenFile,
    GOOGLE_API_BASE_URL: google.origin,
    GOOGLE_TOKEN_URL: `${google.origin}/oauth2/v4/token`,
    GOOGLE_AUTH_URL: `${google.origin}/oauth2/v4/auth`,
    NOTION_TOKEN: 'sandbox-notion',
    NOTION_DATABASE_ID: 'database-id',
    NOTION_API_BASE_URL: notion.origin,
    ANTHROPIC_API_KEY: 'sandbox-claude',
    ANTHROPIC_API_BASE_URL: claude.origin,
    CLINIC_EMAIL: 'clinic@example.com',
    NURSE_EMAIL: 'nurse@example.com',
    PATIENT_EMAIL_OVERRIDE: 'patient.demo@example.com',
    LAB_SENDER: 'results@citylab.example',
    GMAIL_MODE: 'send',
    CONSULT_TOKEN: 'sandbox-token',
    CONSULT_AUDIT_FILE: auditFile,
  }
  const server = startServer(env)
  const failures = []
  let finalState
  let deliveries = []
  let outputs
  let integrations
  let initialBrief
  let preConnectIntegrations
  let oauthRedirect
  let preTapWriteCounts
  let failedDeliveries = []
  let unauthenticatedHealthStatus
  let unauthenticatedStateStatus
  let unauthenticatedIntegrationsStatus
  let unauthenticatedAuditStatus
  let unauthenticatedWsRejected = false
  let auditText = ''
  let ownerOnlyToken
  let ownerOnlyAudit
  let tokenFileMode
  let auditFileMode
  let auditApiEntries = []
  let auditApiVerification
  try {
    await waitHttp(`http://127.0.0.1:${serverPort}/health?token=sandbox-token`)
    unauthenticatedHealthStatus = (await fetch(`http://127.0.0.1:${serverPort}/health`)).status
    unauthenticatedStateStatus = (await fetch(`http://127.0.0.1:${serverPort}/state`)).status
    unauthenticatedIntegrationsStatus = (await fetch(`http://127.0.0.1:${serverPort}/integrations`)).status
    unauthenticatedAuditStatus = (await fetch(`http://127.0.0.1:${serverPort}/audit`)).status
    unauthenticatedWsRejected = await new Promise(resolveReject => {
      const bad = new WebSocket(`ws://127.0.0.1:${serverPort}/ws`)
      const timer = setTimeout(() => { bad.terminate?.(); resolveReject(false) }, 2500)
      bad.addEventListener('open', () => { clearTimeout(timer); bad.close(); resolveReject(false) }, { once: true })
      bad.addEventListener('error', () => { clearTimeout(timer); resolveReject(true) }, { once: true })
    })
    preConnectIntegrations = await (await fetch(`http://127.0.0.1:${serverPort}/integrations?token=sandbox-token`)).json()
    const connect = await fetch(`http://127.0.0.1:${serverPort}/connect`, { redirect: 'manual' })
    const location = connect.headers.get('location')
    if (connect.status !== 302 || !location) failures.push(`OAuth connect did not redirect: HTTP ${connect.status}`)
    else {
      const redirect = new URL(location)
      oauthRedirect = {
        host: redirect.host,
        path: redirect.pathname,
        clientId: redirect.searchParams.get('client_id'),
        redirectUri: redirect.searchParams.get('redirect_uri'),
        scope: redirect.searchParams.get('scope'),
        statePresent: !!redirect.searchParams.get('state'),
      }
      const callback = await fetch(`http://127.0.0.1:${serverPort}/oauth/callback?code=sandbox-code&state=${encodeURIComponent(redirect.searchParams.get('state') ?? '')}`)
      if (!callback.ok) failures.push(`OAuth callback failed: HTTP ${callback.status} ${await callback.text()}`)
    }
    // Force the first contextual read through the refresh-token path rather than the just-issued access token.
    const issued = JSON.parse(readFileSync(tokenFile, 'utf8'))
    writeFileSync(tokenFile, JSON.stringify({ ...issued, expires_at: Date.now() - 1000 }, null, 2))
    const ws = new WebSocket(`ws://127.0.0.1:${serverPort}/ws?token=sandbox-token`)
    await new Promise((resolveOpen, reject) => {
      ws.addEventListener('open', resolveOpen, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    const send = msg => ws.send(JSON.stringify(msg))
    const state = async () => (await (await fetch(`http://127.0.0.1:${serverPort}/state?token=sandbox-token`)).json()).state
    send({ type: 'hello', role: 'viewer' })
    initialBrief = await waitFor('initial brief', async () => {
      const s = await state()
      return s.screen === 'brief' ? s : undefined
    })

    send({ type: 'menu', action: 'start' })
    await sleep(350)
    const blocked = await state()
    if (blocked.screen !== 'brief' || blocked.consent !== 'needed') failures.push(`start without consent was not blocked: ${blocked.screen}/${blocked.consent ?? 'no-consent-field'}`)
    send({ type: 'consent', ok: false })
    send({ type: 'menu', action: 'start' })
    await sleep(350)
    const declined = await state()
    if (declined.screen !== 'brief' || declined.consent !== 'declined') failures.push(`declined consent did not stay on brief: ${declined.screen}/${declined.consent ?? 'no-consent-field'}`)

    send({ type: 'consent', ok: true })
    send({ type: 'menu', action: 'start' })
    await waitFor('listening after consent', async () => (await state()).screen === 'listen')
    send({ type: 'replay', visit: 'menon', speed })
    await waitFor('close screen', async () => (await state()).screen === 'close', 20000)
    await waitFor('Claude-rewritten close preview', async () => {
      const o = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=sandbox-token`)).json()
      return o?.writer === 'claude' ? o : undefined
    }, 10000)
    send({ type: 'hear', speaker: 'patient', text: 'No letter' })
    await sleep(250)
    const afterPatientCommand = await state()
    if (!afterPatientCommand.close?.some(i => i.id === 'letter')) failures.push('patient-attributed text input removed the letter output')
    send({ type: 'hear', speaker: 'doctor', text: 'Add letter' })
    await waitFor('Claude rewrite after text-input voice edit', async () => {
      const o = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=sandbox-token`)).json()
      return o?.writer === 'claude' ? o : undefined
    }, 10000)
    outputs = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=sandbox-token`)).json()
    if (!outputs?.preview) failures.push('close outputs were not marked preview before doctor approval')
    preTapWriteCounts = {
      gmail: count(google.records, 'google', 'POST', '/gmail/v1/users/me/messages/send') + count(google.records, 'google', 'POST', '/gmail/v1/users/me/drafts/create'),
      calendar: count(google.records, 'google', 'POST', '/calendar/v3/calendars/primary/events'),
      notion: count(notion.records, 'notion', 'POST', '/pages'),
    }
    google.setFailSends(true)
    send({ type: 'gesture', gesture: 'tap' })
    await waitFor('initial deliveries complete', async () => {
      const ds = await (await fetch(`http://127.0.0.1:${serverPort}/deliveries?token=sandbox-token`)).json()
      return ds.length && ds.every(d => d.status !== 'pending') ? ds : undefined
    }, 20000)
    failedDeliveries = await (await fetch(`http://127.0.0.1:${serverPort}/deliveries?token=sandbox-token`)).json()
    google.setFailSends(false)
    send({ type: 'gesture', gesture: 'up' })
    await waitFor('retried deliveries complete', async () => {
      const ds = await (await fetch(`http://127.0.0.1:${serverPort}/deliveries?token=sandbox-token`)).json()
      return ds.length && ds.every(d => d.status !== 'pending') ? ds : undefined
    }, 20000)
    deliveries = await (await fetch(`http://127.0.0.1:${serverPort}/deliveries?token=sandbox-token`)).json()
    finalState = (await (await fetch(`http://127.0.0.1:${serverPort}/state?token=sandbox-token`)).json()).state
    integrations = await (await fetch(`http://127.0.0.1:${serverPort}/integrations?token=sandbox-token`)).json()
    outputs = await (await fetch(`http://127.0.0.1:${serverPort}/outputs?token=sandbox-token`)).json()
    const auditApi = await (await fetch(`http://127.0.0.1:${serverPort}/audit?token=sandbox-token`)).json()
    auditApiEntries = auditApi.entries ?? []
    auditApiVerification = auditApi.verification
    ws.close()
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error))
  } finally {
    server.child.kill('SIGTERM')
    await Promise.all([google.close(), notion.close(), claude.close()])
    tokenFileMode = existsSync(tokenFile) ? (statSync(tokenFile).mode & 0o777).toString(8).padStart(3, '0') : undefined
    auditFileMode = existsSync(auditFile) ? (statSync(auditFile).mode & 0o777).toString(8).padStart(3, '0') : undefined
    ownerOnlyToken = process.platform === 'win32' ? ownerOnlyWindows(tokenFile) : tokenFileMode === '600'
    ownerOnlyAudit = process.platform === 'win32' ? ownerOnlyWindows(auditFile) : auditFileMode === '600'
    if (existsSync(auditFile)) {
      copyFileSync(auditFile, join(outDir, 'audit.jsonl'))
      auditText = readFileSync(auditFile, 'utf8')
    }
    rmSync(scratch, { recursive: true, force: true })
  }

  // POSIX mode bits are meaningless on Windows; verify NTFS ACLs there instead.
  function ownerOnlyWindows(path) {
    if (!existsSync(path)) return false
    const r = spawnSync('icacls', [path], { encoding: 'utf8' })
    if (r.status !== 0) return false
    const user = userInfo().username.toLowerCase()
    const grants = r.stdout.split('\n').filter(l => l.includes(':'))
    const broad = grants.some(l => /everyone|builtin\\users|authenticated users/i.test(l))
    const mine = grants.some(l => l.toLowerCase().includes(user) && /\(f\)|:f\b/i.test(l))
    return mine && !broad
  }
  const auditValidation = validateAudit(auditText)
  const auditEntries = auditValidation.entries


  const records = [...google.records, ...notion.records, ...claude.records]
  decodeGmailRecords(records)
  const expectations = [
    ['Token gate rejects unauthenticated health', unauthenticatedHealthStatus === 401],
    ['Token gate rejects unauthenticated state', unauthenticatedStateStatus === 401],
    ['Token gate rejects unauthenticated websocket', unauthenticatedWsRejected === true],
    ['Token gate rejects unauthenticated integrations', unauthenticatedIntegrationsStatus === 401],
    ['Token gate rejects unauthenticated audit API', unauthenticatedAuditStatus === 401],
    ['Authorized audit API returns verified hash-chained events', auditApiEntries.length >= 10 && auditApiEntries.some(e => e.type === 'approve') && auditApiEntries.every(e => e.previous && e.hash) && auditApiVerification?.valid === true],
    ['Google token file is owner-only', ownerOnlyToken],
    ['Audit log file is owner-only', ownerOnlyAudit],
    ['Google demo before OAuth', preConnectIntegrations?.google === 'demo'],
    ['OAuth redirect issued', oauthRedirect?.path === '/oauth2/v4/auth' && oauthRedirect.statePresent === true],
    ['OAuth redirect targets local callback', oauthRedirect?.redirectUri === `http://localhost:${serverPort}/oauth/callback`],
    ['OAuth authorization-code exchange', records.filter(r => r.service === 'google' && r.method === 'POST' && String(r.url).includes('/oauth2/v4/token') && String(r.body).includes('grant_type=authorization_code')).length === 1],
    ['OAuth refresh-token exchange', records.filter(r => r.service === 'google' && r.method === 'POST' && String(r.url).includes('/oauth2/v4/token') && String(r.body).includes('grant_type=refresh_token')).length === 1],
    ['Calendar read', count(records, 'google', 'GET', '/calendar/v3/calendars/primary/events?') > 0],
    ['Gmail lab read', count(records, 'google', 'GET', '/gmail/v1/users/me/messages/lab-1') > 0],
    ['Notion history read', count(records, 'notion', 'POST', '/databases/database-id/query') > 0],
    ['No delivery writes before approval', !!preTapWriteCounts && preTapWriteCounts.gmail === 0 && preTapWriteCounts.calendar === 0 && preTapWriteCounts.notion === 0],
    ['Claude rewrites initial preview and doctor text-input edit', count(records, 'claude', 'POST', '/v1/messages') === 2],
    ['Notion page write', count(records, 'notion', 'POST', '/pages') === 1],
    ['Calendar write', count(records, 'google', 'POST', '/calendar/v3/calendars/primary/events') === 1],
    ['Gmail failure, HTTP retry and recovery attempts recorded', count(records, 'google', 'POST', '/gmail/v1/users/me/messages/send') === 9],
    ['Initial Gmail failure visible', failedDeliveries.filter(d => d.status === 'failed').length === 3],
    ['Calendar still succeeds during partial failure', failedDeliveries.some(d => d.id === 'followup' && d.status === 'sent')],
    ['Swipe-up retry recovers all failed writes', deliveries.length === 4 && deliveries.every(d => d.status === 'sent')],
    ['Google marked connected', integrations?.google === 'connected'],
    ['Notion marked connected', integrations?.notion === 'connected'],
    ['All four deliveries sent with explicit Gmail detail', deliveries.length === 4 && deliveries.every(d => d.status === 'sent') && ['letter', 'orders'].every(id => deliveries.some(d => d.id === id && String(d.detail).includes('Gmail sent')))],
    ['Brief used Calendar', JSON.stringify(initialBrief?.brief?.rows ?? []).includes('Calendar')],
    ['Brief used Gmail lab', JSON.stringify(initialBrief?.brief?.rows ?? []).includes('INR 3.8')],
    ['Brief used Notion memory', JSON.stringify(initialBrief?.brief?.rows ?? []).includes('Notion')],
    ['Claude-translated letter relabelled', outputs?.letter?.language === 'Hindi' && deliveries.some(d => d.id === 'letter' && d.label === 'Letter in Hindi')],
    ['Claude writer provenance marked', outputs?.writer === 'claude'],
    ['Audit hash chain valid', auditValidation.ok === true],
    ['Audit records consent decisions', auditEntries.some(e => e.type === 'consent' && e.ok === false) && auditEntries.some(e => e.type === 'consent' && e.ok === true)],
    ['Audit records pre-approval Claude preview', auditEntries.some(e => e.type === 'close-preview' && e.writer === 'claude')],
    ['Doctor text-input voice edit audited', auditEntries.some(e => e.type === 'voice-edit' && e.detail === 'restore or add outputs')],
    ['Audit records approval retry and delivery outcomes without provider error details', auditEntries.some(e => e.type === 'approve' && e.writer === 'claude') && auditEntries.some(e => e.type === 'retry') && auditEntries.some(e => e.type === 'delivery' && e.status === 'failed') && auditEntries.some(e => e.type === 'delivery' && e.status === 'sent') && auditEntries.filter(e => e.type === 'delivery' && e.status === 'failed').every(e => e.detail === 'provider error detail withheld') && !auditEntries.some(e => typeof e.detail === 'string' && e.detail.includes('http'))],
  ]
  for (const [label, ok] of expectations) if (!ok) failures.push(`missing expectation: ${label}`)

  const requestSummary = [
    ['Google read', 'GET /calendar events + GET /gmail messages', count(records, 'google', 'GET', '/calendar/v3') + count(records, 'google', 'GET', '/gmail/v1')],
    ['Google write', 'POST /calendar events + POST /gmail send', count(records, 'google', 'POST', '/calendar/v3') + count(records, 'google', 'POST', '/gmail/v1')],
    ['Notion read', 'POST /databases/query + GET /blocks children', count(records, 'notion', 'POST', '/databases') + count(records, 'notion', 'GET', '/blocks')],
    ['Notion write', 'POST /pages', count(records, 'notion', 'POST', '/pages')],
    ['Claude write assist', 'POST /v1/messages', count(records, 'claude', 'POST', '/v1/messages')],
  ]

  writeFileSync(join(outDir, 'requests.json'), JSON.stringify({ generatedAt: new Date().toISOString(), warning: 'LOCAL SANDBOX ONLY: localhost fakes received these requests. No real Google, Notion or Anthropic service was contacted.', records }, null, 2))

  const auditLines = auditText.trim() ? auditText.trim().split('\n').map(line => JSON.parse(line)) : []
  const auditRows = auditLines.map(e => `| ${e.at} | ${e.type} | ${e.writer ?? e.delivery ?? ''} | ${e.status ?? (e.ok === undefined ? '' : e.ok)} | ${(e.detail ?? '').replaceAll('|', '\\|')} | \`${String(e.hash).slice(0, 12)}\` |`).join('\n')
  writeFileSync(join(outDir, 'audit-report.md'), `# Hash-chained audit proof

Generated: ${new Date().toISOString()}

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses \`genesis\`. Chain valid: **${auditValidation.ok ? 'yes' : 'no'}** across ${auditEntries.length} events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
${auditRows}

Raw artifact: \`audit.jsonl\`.
`)

  writeFileSync(join(outDir, 'final-state.json'), JSON.stringify({ state: finalState, outputs, deliveries, integrations, preConnectIntegrations, oauthRedirect, preTapWriteCounts, failedDeliveries, unauthenticatedHealthStatus, unauthenticatedStateStatus, unauthenticatedIntegrationsStatus, unauthenticatedAuditStatus, unauthenticatedWsRejected, tokenFileMode, auditFileMode, auditEvents: auditEntries.length, auditValid: auditValidation.ok, initialBrief }, null, 2))
  const deliveryRows = deliveries.map(d => `| ${d.label} | ${d.apps} | ${d.status} | ${d.detail ?? ''} |`)
  const failedRows = failedDeliveries.map(d => `| ${d.label} | ${d.apps} | ${d.status} | ${d.detail ?? ''} |`)
  const checkRows = expectations.map(([label, ok]) => `| ${label} | ${ok ? 'pass' : 'FAIL'} |`)
  const requestRows = requestSummary.map(([service, shape, n]) => `| ${service} | ${shape} | ${n} |`)
  const report = `# Local integration sandbox proof

Generated: ${new Date().toISOString()}
Command: \`npm run integration:sandbox\` · replay speed ${speed}x

**This is not live validation.** The real Consult server and delivery pipeline ran against localhost fakes for Google, Notion and Claude. No real external service, patient or account was contacted. It proves the exact request wiring end-to-end while keeping the live-integration boundary honest.

## End-to-end result

| Check | Result |
| --- | --- |
${checkRows.join('\n')}

## Injected Gmail failure before retry

| Output | Apps | Status | Detail |
| --- | --- | --- | --- |
${failedRows.join('\n')}

## Deliveries after swipe-up retry

| Output | Apps | Status | Detail |
| --- | --- | --- | --- |
${deliveryRows.join('\n')}

## Recorded request volume

| Service | Shape | Count |
| --- | --- | ---: |
${requestRows.join('\n')}

Artifacts: \`requests.json\` records every localhost request with credentials redacted; \`final-state.json\` keeps the final lens state, outputs and delivery statuses; \`audit.jsonl\` is the hash-chained local audit proof without transcript content.

${failures.length ? `## Failures\n\n${failures.map(x => `- ${x}`).join('\n')}\n` : 'No failures. The sandbox harness exits nonzero if any expected read/write or consent behavior is absent.'}
`
  writeFileSync(join(outDir, 'report.md'), report)
  console.log(report)
  if (failures.length) {
    console.error(`integration sandbox failed:\n${failures.map(x => `- ${x}`).join('\n')}\nserver output:\n${server.output().slice(-3000)}`)
    process.exitCode = 1
  } else console.log(`integration sandbox artifacts written to ${outDir}`)
}

await main()
