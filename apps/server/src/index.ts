import './env' // .env, then .local/.env (private keys), before anything reads them
import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, DocKind, LiveInfo, ServerMsg } from '../../../packages/protocol/index'
import { Session } from './session'
import { MAX_BYTES, readDocument, readerMode } from './reader/read'
import { Stt } from './stt'
import { patients } from './engine/rules-data'
import { exchangeGoogleCode, googleAuthUrl, googleOAuthConfigured, oauthRedirectUri } from './integrations/google'
import { integrationReads, refreshIntegrationReads } from './integrations/runtime'
import { readAuditEntries, verifyAudit } from './node-services'

const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '127.0.0.1'
const loopbackHost = ['127.0.0.1', '::1', 'localhost'].includes(HOST)
if (!loopbackHost && (process.env.CONSULT_TOKEN ?? '').length < 16) throw new Error('HOST beyond localhost requires a CONSULT_TOKEN of at least 16 characters')
const STT_ON = process.env.STT !== 'off'
// With live speech-to-text, starting a visit listens. Without it, it replays the sample visit.
const REPLAY = process.env.REPLAY ?? (STT_ON ? '' : 'menon')
const SPEED = Number(process.env.SPEED ?? 1)

if (process.env.INTEGRATIONS !== 'off') await refreshIntegrationReads(process.env, patients, fetch)

const session = new Session({ replay: REPLAY || undefined, speed: SPEED, requireConsent: !REPLAY })
const clients = new Set<WebSocket>()

async function pollIntegrationReads() {
  if (process.env.INTEGRATIONS === 'off') return
  const before = new Map(Object.entries(integrationReads().labs).map(([id, labs]) => [id, new Set(labs.map(l => `${l.name}:${l.value}:${l.date}`))]))
  await refreshIntegrationReads(process.env, patients, fetch)
  if (!session.listening) return
  for (const p of patients) {
    if (p.id !== session.patient.id) continue
    for (const lab of integrationReads().labs[p.id] ?? []) {
      const key = `${lab.name}:${lab.value}:${lab.date}`
      if (!before.get(p.id)?.has(key)) session.addLab(lab)
    }
  }
}

if (process.env.INTEGRATIONS !== 'off') setInterval(() => void pollIntegrationReads().catch(() => {}), 10_000).unref()

function broadcast(msg: ServerMsg) {
  const s = JSON.stringify(msg)
  for (const ws of clients) if (ws.readyState === ws.OPEN) ws.send(s)
}
// someone new said their name: the studio's list of today's patients updates
session.onRoster = () => broadcast({ type: 'live', info: info() })

function info(): LiveInfo {
  return {
    stt: !STT_ON ? 'off' : stt?.ready ? 'ready' : 'loading',
    device: stt?.device,
    speaker: session.speaker,
    replay: !!REPLAY,
    patients: patients.map(p => ({ id: p.id, name: Number.isFinite(p.age) ? `${p.name}, ${p.age}` : p.name, reason: p.reason })),
  }
}

const stt = STT_ON
  ? new Stt({
      ready: () => broadcast({ type: 'live', info: info() }),
      speech: () => session.listening && broadcast({ type: 'hearing', speaking: true }),
      end: () => session.listening && broadcast({ type: 'hearing', speaking: false }),
      partial: text => {
        if (!session.listening) return
        broadcast({ type: 'hearing', speaking: true, partial: text })
        session.preview(text)
      },
      final: (text, ms, span) => {
        if (!session.listening) return
        if (process.env.DEBUG_INPUT) console.log(`heard (${ms} ms): ${text}`)
        broadcast({ type: 'hearing', speaking: false })
        session.heardLive(text, span)
      },
    })
  : undefined

const configuredOrigins = (process.env.CONSULT_ORIGINS ?? 'http://localhost:5173,http://localhost:5174,http://localhost:5175,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175').split(',').map(x => x.trim()).filter(Boolean)

function authorized(url: URL) {
  return !process.env.CONSULT_TOKEN || url.searchParams.get('token') === process.env.CONSULT_TOKEN
}

function localRequest(req: import('node:http').IncomingMessage) {
  const remote = req.socket.remoteAddress ?? ''
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
}

let pendingOAuthState: string | undefined

const http = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  const origin = req.headers.origin
  // Never wildcard clinical state: a malicious website should not be able to read a local consultation.
  if (origin && configuredOrigins.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin)
  if ((url.pathname === '/health' || url.pathname === '/state' || url.pathname === '/visit' || url.pathname === '/outputs' || url.pathname === '/deliveries' || url.pathname === '/integrations' || url.pathname === '/audit') && !authorized(url)) {
    res.writeHead(401, { 'content-type': 'text/plain' }).end('token required')
    return
  }
  if (url.pathname === '/health') {
    const reads = integrationReads()
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      ok: true,
      stt: info().stt,
      replay: info().replay,
      integrations: {
        google: reads.googleActive ? 'connected' : 'demo',
        notion: reads.notionActive ? 'connected' : 'demo',
        claude: process.env.ANTHROPIC_API_KEY ? 'configured' : 'demo',
      },
    }))
    return
  }
  if (url.pathname === '/state') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ state: session.state(), live: info(), coded: session.coded }))
    return
  }
  if (url.pathname === '/outputs') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(session.outputs ?? null))
    return
  }
  if (url.pathname === '/deliveries') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(session.deliveries))
    return
  }
  if (url.pathname === '/connect') {
    if (!localRequest(req)) {
      res.writeHead(403, { 'content-type': 'text/plain' }).end('Google connect is only available on localhost')
      return
    }
    if (!googleOAuthConfigured(process.env)) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env; demo mode works without them.')
      return
    }
    pendingOAuthState = randomUUID()
    res.writeHead(302, { location: googleAuthUrl(process.env, oauthRedirectUri(process.env), pendingOAuthState) }).end()
    return
  }
  if (url.pathname === '/oauth/callback') {
    if (!localRequest(req)) {
      res.writeHead(403, { 'content-type': 'text/plain' }).end('OAuth callback is only available on localhost')
      return
    }
    try {
      const code = url.searchParams.get('code')
      if (!code) throw new Error('missing code')
      if (!pendingOAuthState || url.searchParams.get('state') !== pendingOAuthState) throw new Error('invalid OAuth state')
      pendingOAuthState = undefined
      await exchangeGoogleCode(fetch, process.env, code, oauthRedirectUri(process.env))
      await refreshIntegrationReads(process.env, patients, fetch)
      res.writeHead(200, { 'content-type': 'text/plain' }).end('Google connected. You can close this tab.')
    } catch (error) {
      res.writeHead(400, { 'content-type': 'text/plain' }).end(`Google connection failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    return
  }
  if (url.pathname === '/integrations') {
    const reads = integrationReads()
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ google: reads.googleActive ? 'connected' : 'demo', notion: reads.notionActive ? 'connected' : 'demo', errors: reads.errors }))
    return
  }
  if (url.pathname === '/audit') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ entries: readAuditEntries(process.env), verification: verifyAudit(process.env) }))
    return
  }
  if (url.pathname === '/visit') {
    // the whole visit as the engine sees it: for the studio and the live test runner
    res.writeHead(200, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        patient: session.patient.id,
        patientName: session.patient.full,
        idConfirmed: session.idConfirmed,
        bullets: session.bullets.map(b => b.text),
        plans: session.plans,
        orders: session.orders,
        obs: session.obs,
        followup: session.followup ?? null,
        utterances: session.utterances,
        insights: session.insights(),
      }),
    )
    return
  }
  if (url.pathname === '/document') {
    addDocument(req, res)
    return
  }
  res.writeHead(404).end()
})

const KINDS: DocKind[] = ['lab_report', 'letter', 'medicine_box', 'medicine_list', 'clinical_photo', 'other']

/**
 * POST /document?name=<file>&kind=<DocKind>, body = the file. Only from this computer: patient documents
 * never come in over the network. The file is read and dropped; only what was read is kept.
 */
function addDocument(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type' }).end()
    return
  }
  if (req.method !== 'POST') {
    res.writeHead(405).end()
    return
  }
  if (!/^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress ?? '')) {
    res.writeHead(403, { 'content-type': 'text/plain' }).end('Documents can only be added from this computer.')
    return
  }
  const url = new URL(req.url ?? '', 'http://localhost')
  const name = (url.searchParams.get('name') ?? 'document').slice(0, 120)
  const kind = KINDS.find(k => k === url.searchParams.get('kind')) ?? 'other'
  const mime = String(req.headers['content-type'] ?? '').split(';')[0].trim()
  const limit = MAX_BYTES.pdf + 1024
  if (Number(req.headers['content-length'] ?? 0) > limit) {
    res.writeHead(413, { 'content-type': 'text/plain' }).end('File too large.')
    return
  }
  const parts: Buffer[] = []
  let size = 0
  req.on('data', (c: Buffer) => {
    size += c.length
    if (size > limit) req.destroy()
    else parts.push(c)
  })
  req.on('end', () => {
    const bytes = Buffer.concat(parts)
    const doc = session.addDocument(name, kind)
    res.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ id: doc.id }))
    void readDocument({ name, mime, bytes, kind }).then(outcome => {
      if (process.env.DEBUG_INPUT) console.log(`document ${doc.id} ${name}: ${outcome.status}${'error' in outcome ? ` (${outcome.error})` : ''}`)
      session.documentRead(doc.id, outcome)
    })
  })
}

const wss = new WebSocketServer({
  server: http,
  path: '/ws',
  verifyClient: (info, cb) => {
    if (!process.env.CONSULT_TOKEN) {
      // Browser websocket clients carry Origin; non-browser local clients/simulator may not.
      if (!info.origin) return cb(true)
      return cb(configuredOrigins.includes(info.origin), 403, 'origin not allowed')
    }
    const url = new URL(info.req.url ?? '/', `http://${info.req.headers.host ?? 'localhost'}`)
    cb(url.searchParams.get('token') === process.env.CONSULT_TOKEN, 401, 'token required')
  },
})

// One microphone at a time: the studio page wins over the glasses while its mic is on.
let studioMicUntil = 0

wss.on('connection', (ws: WebSocket) => {
  let role: 'glasses' | 'viewer' | 'studio' = 'viewer'
  clients.add(ws)
  ws.send(JSON.stringify({ type: 'live', info: info() } satisfies ServerMsg))
  const off = session.on(msg => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg)))
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      if (!stt || !session.listening) return
      if (role === 'studio') studioMicUntil = Date.now() + 1500
      else if (Date.now() < studioMicUntil) return
      stt.write(data as Buffer)
      return
    }
    let msg: ClientMsg
    try {
      msg = JSON.parse(String(data))
    } catch {
      return
    }
    if (process.env.DEBUG_INPUT) console.log(new Date().toISOString().slice(11, 19), session.screen, JSON.stringify(msg))
    switch (msg.type) {
      case 'hello':
        role = msg.role
        break
      case 'gesture':
        session.gesture(msg.gesture)
        break
      case 'menu':
        session.menu(msg.action)
        break
      case 'replay':
        session.replay(msg.visit, msg.speed ?? 1)
        break
      case 'hear':
        if (typeof msg.text === 'string' && msg.text.trim() && msg.text.length <= 1000) {
          if (msg.speaker) session.hear(msg.speaker, msg.text)
          else session.heardLive(msg.text)
        }
        break
      case 'reset':
        session.reset(msg.patient)
        break
      case 'correct':
        session.correct(msg.index, { text: msg.text, speaker: msg.speaker })
        break
      case 'strike':
        session.strike()
        break
      case 'consent':
        session.consent(msg.ok)
        break
      case 'patient':
        // open a patient from today's list (the studio's picker, and the test runner)
        session.reset(msg.id)
        session.push()
        break
      case 'speaker':
        session.setSpeaker(msg.mode)
        broadcast({ type: 'live', info: info() })
        break
    }
  })
  ws.on('close', () => {
    off()
    clients.delete(ws)
  })
})

http.listen(PORT, HOST, () => {
  console.log(`consult server on http://${HOST}:${PORT} (ws /ws) · speech-to-text=${STT_ON ? 'local whisper' : 'off'} · replay=${REPLAY || 'off'} · speaker=${session.speaker} · documents=${readerMode()}`)
})

process.on('SIGINT', () => {
  stt?.stop()
  process.exit(0)
})
