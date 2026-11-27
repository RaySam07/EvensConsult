import { createServer } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, LiveInfo, ServerMsg } from '../../../packages/protocol/index'
import { Session } from './session'
import { Stt } from './stt'

const PORT = Number(process.env.PORT ?? 8787)
const STT_ON = process.env.STT !== 'off'
// With live speech-to-text, starting a visit listens. Without it, it replays the sample visit.
const REPLAY = process.env.REPLAY ?? (STT_ON ? '' : 'menon')
const SPEED = Number(process.env.SPEED ?? 1)

const session = new Session({ replay: REPLAY || undefined, speed: SPEED })
const clients = new Set<WebSocket>()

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

const http = createServer((req, res) => {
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
  res.writeHead(404).end()
})

const wss = new WebSocketServer({ server: http, path: '/ws' })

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
