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
import { onReports, readAuditEntries, reportDesk, verifyAudit } from './node-services'
import { MAX_REPORT_BYTES, REPORT_TYPES } from './reports-desk'
import { aiName, deepseekReady } from './integrations/deepseek'
import { elevenReady, elevenSay } from './elevenlabs'
import { keepPdf, noteHtml, renderPdf } from './note-pdf'
import { startTelegramIntake, telegramIntakeReady } from './integrations/telegram-intake'
import { LivePartner } from './live-partner'
import { Tts, ttsPython } from './tts'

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
// DEFAULT_PATIENT=rayan: the studio and the glasses open on that patient's brief (a demo booked for whoever presents)
if (process.env.DEFAULT_PATIENT && patients.some(p => p.id === process.env.DEFAULT_PATIENT)) session.reset(process.env.DEFAULT_PATIENT)
const clients = new Set<WebSocket>()

// Reports: earlier uploads on this machine, the invented demo reports, then Telegram intake when a bot token is set.
reportDesk.restore()
if (process.env.REPORTS_DEMO !== 'off') reportDesk.loadDemo()
onReports(view => session.setReports(view))
if (telegramIntakeReady(process.env)) startTelegramIntake({ env: process.env, fetchImpl: fetch, desk: reportDesk, patients, log: line => console.log(line) })

function readBody(req: import('node:http').IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) {
        reject(new Error('report is larger than 15 MB'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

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

// The live partner reasons over each patient sentence; in test mode a voiced doctor answers the patient.
// Only the studio tab that switched the test doctor on speaks it: every other tab would be a second voice.
// Kokoro makes the voice on this machine; without it the tab uses the browser's own voice.
let doctorTab: WebSocket | undefined
// The voice is off unless TTS=on: in the studio the doctor's questions are text, and the patient speaks.
const voicePython = process.env.TTS === 'on' ? ttsPython(process.env) : undefined
const tts = voicePython ? new Tts(voicePython) : undefined
const partner = new LivePartner(process.env, fetch, session, async (text, ms) => {
  // ElevenLabs when its key is set (the demo doctor); otherwise Kokoro with TTS=on; otherwise the doctor asks by text
  const eleven = await elevenSay(process.env, text)
  const spoken = eleven ? undefined : await tts?.say(text)
  const voiceMs = eleven?.ms ?? spoken?.ms
  if (voiceMs !== undefined && (process.env.LATENCY || process.env.DEBUG_INPUT)) console.log(`[voice] ${eleven ? 'ElevenLabs' : 'Kokoro'} ${voiceMs} ms`)
  // while the doctor's voice plays, every microphone (studio and glasses) is ignored: her words are never the patient's.
  // MP3 at 128 kbit/s is 16,000 bytes a second; Kokoro says its own length.
  const seconds = eleven ? (eleven.audio.length * 0.75) / 16_000 : spoken?.seconds ?? 0
  if (seconds && doctorTab?.readyState === doctorTab?.OPEN) doctorSpeakingUntil = Date.now() + seconds * 1000 + 600
  if (doctorTab?.readyState === doctorTab?.OPEN)
    doctorTab?.send(JSON.stringify({ type: 'say', text, ms, audio: eleven?.audio ?? spoken?.wav, audioMime: eleven ? eleven.mime : spoken ? 'audio/wav' : undefined, voiceMs } satisfies ServerMsg))
})
session.on(msg => {
  if (msg.type === 'utterance') partner.utterance(msg.utterance)
  else if (msg.type === 'state') partner.screen(msg.state.screen)
})

function info(): LiveInfo {
  return {
    stt: !STT_ON ? 'off' : stt?.ready ? 'ready' : 'loading',
    device: stt?.device,
    speaker: session.speaker,
    replay: !!REPLAY,
    doctorBot: partner.doctorOn,
    voice: elevenReady(process.env) ? 'elevenlabs' : tts?.ready ? 'kokoro' : 'browser',
    patients: patients.map(p => ({ id: p.id, name: Number.isFinite(p.age) && p.age ? `${p.name}, ${p.age}` : p.name, reason: p.reason })),
  }
}

const stt = STT_ON
  ? new Stt({
      ready: () => broadcast({ type: 'live', info: info() }),
      speech: () => {
        partner.activity()
        if (session.listening) broadcast({ type: 'hearing', speaking: true })
      },
      end: () => session.listening && broadcast({ type: 'hearing', speaking: false }),
      partial: text => {
        partner.activity()
        if (!session.listening) return
        broadcast({ type: 'hearing', speaking: true, partial: text })
        session.preview(text)
      },
      final: (text, ms, span) => {
        if (!session.listening) return
        if (process.env.DEBUG_INPUT) console.log(`[heard] whisper ${ms} ms · ${text}`)
        else if (process.env.LATENCY) console.log(`[heard] whisper ${ms} ms · ${text.length} chars`)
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
  if (req.method === 'OPTIONS' && url.pathname === '/reports') {
    res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, x-report-title', 'access-control-max-age': '600' }).end()
    return
  }
  if ((url.pathname === '/health' || url.pathname === '/state' || url.pathname === '/visit' || url.pathname === '/outputs' || url.pathname === '/note.pdf' || url.pathname === '/deliveries' || url.pathname === '/integrations' || url.pathname === '/audit' || url.pathname.startsWith('/reports') || url.pathname === '/patients') && !authorized(url)) {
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
        deepseek: deepseekReady(process.env) ? 'configured' : 'off',
        ai: aiName(process.env),
        telegram: telegramIntakeReady(process.env) ? 'listening' : 'off',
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
  if (url.pathname === '/note.pdf') {
    // the visit's note as a clean PDF, from what the close screen shows now (a copy stays in .local/notes)
    const outputs = session.outputs
    if (!outputs) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('End the visit first: the note is written on the close screen.')
      return
    }
    try {
      const when = new Date()
      const bytes = await renderPdf(noteHtml(outputs, session.noteData(when)), process.env)
      if (process.env.MEMORY !== 'off') keepPdf(bytes, session.patient.name, when)
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="even-consult-note.pdf"`, 'cache-control': 'no-store' }).end(bytes)
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain' }).end(`Could not make the PDF: ${(e as Error).message}`)
    }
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
  if (url.pathname === '/reports' && req.method === 'POST') {
    // The studio files a report: raw bytes, the patient in the query, an optional title header.
    try {
      const patient = url.searchParams.get('patient') ?? session.patient.id
      const mime = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (!REPORT_TYPES[mime]) throw new Error('send a photo (JPEG, PNG, WebP), a PDF or text')
      const bytes = await readBody(req, MAX_REPORT_BYTES)
      const title = decodeURIComponent(String(req.headers['x-report-title'] ?? '')).slice(0, 60)
      const file = reportDesk.add(patient, bytes, mime, 'studio', title || undefined)
      res.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify(file))
    } catch (error) {
      res.writeHead(400, { 'content-type': 'text/plain' }).end(error instanceof Error ? error.message : String(error))
    }
    return
  }
  if (url.pathname === '/reports') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reportDesk.view(url.searchParams.get('patient') ?? session.patient.id)))
    return
  }
  if (url.pathname === '/patients') {
    // Invented demo patients: the day's list for the studio's picker and record column. No email.
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(patients.map(p => ({ id: p.id, name: p.name, reason: p.reason, age: p.age, slot: p.slot, medicines: p.medicines.map(m => m.text), allergies: p.allergies, walkIn: p.walkIn }))))
    return
  }
  if (url.pathname === '/reports/file') {
    const file = reportDesk.bytes(url.searchParams.get('id') ?? '')
    if (!file) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-type': file.mime, 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff' }).end(file.bytes)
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
/** Until when the test doctor's voice is playing: microphones are ignored meanwhile. */
let doctorSpeakingUntil = 0

wss.on('connection', (ws: WebSocket) => {
  let role: 'glasses' | 'viewer' | 'studio' = 'viewer'
  clients.add(ws)
  ws.send(JSON.stringify({ type: 'live', info: info() } satisfies ServerMsg))
  const off = session.on(msg => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg)))
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      if (!stt || !session.listening) return
      if (Date.now() < doctorSpeakingUntil) return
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
        partner.setDoctor(false)
        session.replay(msg.visit, msg.speed ?? 1)
        broadcast({ type: 'live', info: info() })
        break
      case 'doctorbot':
        doctorTab = msg.on ? ws : undefined
        partner.setDoctor(!!msg.on)
        if (partner.doctorOn) session.setSpeaker('patient')
        broadcast({ type: 'live', info: info() })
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
    if (ws === doctorTab) {
      doctorTab = undefined
      partner.setDoctor(false)
      broadcast({ type: 'live', info: info() })
    }
  })
})

http.listen(PORT, HOST, () => {
  console.log(`consult server on http://${HOST}:${PORT} (ws /ws) · speech-to-text=${STT_ON ? 'local whisper' : 'off'} · replay=${REPLAY || 'off'} · speaker=${session.speaker} · reports=${deepseekReady(process.env) ? aiName(process.env) : 'rules only'} · documents=${readerMode()}${telegramIntakeReady(process.env) ? ' · telegram intake on' : ''}`)
})

process.on('SIGINT', () => {
  stt?.stop()
  process.exit(0)
})
