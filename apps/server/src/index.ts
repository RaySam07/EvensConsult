import { createServer } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, LiveInfo, ServerMsg } from '../../../packages/protocol/index'
import { Session } from './session'
import { Stt } from './stt'
import { patients } from './engine/rules-data'
import { exchangeGoogleCode, googleAuthUrl, googleOAuthConfigured, oauthRedirectUri } from './integrations/google'
import { integrationReads, refreshIntegrationReads } from './integrations/runtime'

const PORT = Number(process.env.PORT ?? 8787)
const STT_ON = process.env.STT !== 'off'
// With live speech-to-text, starting a visit listens. Without it, it replays the sample visit.
const REPLAY = process.env.REPLAY ?? (STT_ON ? '' : 'menon')
const SPEED = Number(process.env.SPEED ?? 1)

if (process.env.INTEGRATIONS !== 'off') await refreshIntegrationReads(process.env, patients, fetch)

const session = new Session({ replay: REPLAY || undefined, speed: SPEED })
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

function info(): LiveInfo {
  return { stt: !STT_ON ? 'off' : stt?.ready ? 'ready' : 'loading', device: stt?.device, speaker: session.speaker, replay: !!REPLAY }
}

const stt = STT_ON
  ? new Stt({
      ready: () => broadcast({ type: 'live', info: info() }),
      speech: () => session.listening && broadcast({ type: 'hearing', speaking: true }),
      partial: text => {
        if (!session.listening) return
        broadcast({ type: 'hearing', speaking: true, partial: text })
        session.preview(text)
      },
      final: (text, ms) => {
        if (!session.listening) return
        if (process.env.DEBUG_INPUT) console.log(`heard (${ms} ms): ${text}`)
        broadcast({ type: 'hearing', speaking: false })
        session.heardLive(text)
      },
    })
  : undefined

const http = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
    return
  }
  if (req.url === '/state') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ state: session.state(), live: info(), coded: session.coded }))
    return
  }
  if (req.url === '/outputs') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(session.outputs ?? null))
    return
  }
  if (req.url === '/deliveries') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(session.deliveries))
    return
  }
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  if (url.pathname === '/connect') {
    if (!googleOAuthConfigured(process.env)) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env; demo mode works without them.')
      return
    }
    res.writeHead(302, { location: googleAuthUrl(process.env, oauthRedirectUri(process.env)) }).end()
    return
  }
  if (url.pathname === '/oauth/callback') {
    try {
      const code = url.searchParams.get('code')
      if (!code) throw new Error('missing code')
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
  res.writeHead(404).end()
})

const wss = new WebSocketServer({
  server: http,
  path: '/ws',
  verifyClient: (info, cb) => {
    if (!process.env.CONSULT_TOKEN) return cb(true)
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
      case 'reset':
        session.reset(msg.patient)
        break
      case 'correct':
        session.correct(msg.index, { text: msg.text, speaker: msg.speaker })
        break
      case 'strike':
        session.strike()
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

http.listen(PORT, () => {
  console.log(`consult server on http://localhost:${PORT} (ws /ws) · speech-to-text=${STT_ON ? 'local whisper' : 'off'} · replay=${REPLAY || 'off'} · speaker=${session.speaker}`)
})

process.on('SIGINT', () => {
  stt?.stop()
  process.exit(0)
})
