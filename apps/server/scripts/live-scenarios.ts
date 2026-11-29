// Live runner: every visit in eval/scenarios/bank.json, spoken aloud by two Windows voices (doctor and patient),
// streamed to the running server exactly as G2's microphone would send it (16 kHz PCM, real time),
// transcribed by the local Whisper, read by the engine with the speaker GUESSED (one microphone),
// and drawn by the glasses app in the Even simulator, whose lens is captured at every new suggestion.
//
// Needs: the server (STT on) on :8787, the glasses app + simulator with --automation-port 9898.
// Usage: node --import tsx scripts/live-scenarios.ts [scenario-id ...]
// Writes eval/out/live/<scenario>/*.png and eval/out/scenarios-live.json.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import WebSocket from 'ws'
import type { Insight, LensState, ServerMsg, VisitOutputs } from '../../../packages/protocol/index'
import { check, loadBank, newRun, pad, type Run, type Scenario } from './scenario-lib'
import { patients, repoRoot } from '../src/engine/rules'

const SERVER = process.env.SERVER ?? 'http://127.0.0.1:8787'
const SIM = process.env.SIM ?? 'http://127.0.0.1:9898/api'
const RATE = 16000
const GAP = 1.4 // seconds between turns
const TAP_WAIT = 3.5 // a pause after the line before a tap, so the suggestion can arrive
const voiceDir = resolve(repoRoot, '.local/voice')
const outDir = resolve(repoRoot, 'eval/out/live')

const VOICE = { male: 'Microsoft David Desktop', female: 'Microsoft Zira Desktop' }

/** WAV → raw 16-bit PCM (the data chunk). */
function pcmOf(file: string): Buffer {
  const b = readFileSync(file)
  let i = 12
  while (i < b.length - 8) {
    const id = b.toString('ascii', i, i + 4)
    const size = b.readUInt32LE(i + 4)
    if (id === 'data') return b.subarray(i + 8, i + 8 + size)
    i += 8 + size
  }
  throw new Error(`no data chunk in ${file}`)
}

const silence = (sec: number) => Buffer.alloc(Math.round(sec * RATE) * 2)

interface Timeline {
  pcm: Buffer
  lines: { who: 'D' | 'P'; text: string; start: number; end: number }[]
  taps: { at: number; text: string }[]
}

/** Speak every line once (cached), then lay the visit out on one audio track. */
function build(sc: Scenario): Timeline {
  // a walk-in ("new") has no record yet: voice them as on the fixture list's default
  const p = patients.find(x => x.id === sc.patient) ?? { sex: undefined }
  const voice = (who: 'D' | 'P') => (who === 'P' ? (p.sex === 'F' ? VOICE.female : VOICE.male) : p.sex === 'F' ? VOICE.male : VOICE.female)
  const dir = resolve(voiceDir, sc.id)
  mkdirSync(dir, { recursive: true })
  const spoken = sc.lines.filter(Array.isArray) as ['D' | 'P', string][]
  const files = spoken.map(([who, text], i) => ({ who, text, out: resolve(dir, `${String(i).padStart(3, '0')}-${who}.wav`), voice: voice(who), rate: who === 'D' ? 1 : 0 }))
  const todo = files.filter(f => !existsSync(f.out) || !existsSync(f.out + '.txt') || readFileSync(f.out + '.txt', 'utf8') !== f.text)
  if (todo.length) {
    const manifest = resolve(dir, 'manifest.json')
    writeFileSync(manifest, JSON.stringify(todo.map(f => ({ text: f.text, voice: f.voice, rate: f.rate, out: f.out }))))
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolve(repoRoot, 'apps/server/scripts/tts.ps1'), manifest], { stdio: 'pipe' })
    for (const f of todo) writeFileSync(f.out + '.txt', f.text)
  }
  const parts: Buffer[] = [silence(1)]
  let t = 1
  const tl: Timeline = { pcm: Buffer.alloc(0), lines: [], taps: [] }
  let k = 0
  for (const line of sc.lines) {
    if (!Array.isArray(line)) {
      tl.taps.push({ at: t + TAP_WAIT - GAP - 0.5, text: line.tap })
      parts.push(silence(TAP_WAIT))
      t += TAP_WAIT
      continue
    }
    const f = files[k++]
    const pcm = pcmOf(f.out)
    const d = pcm.length / 2 / RATE
    tl.lines.push({ who: f.who, text: f.text, start: t, end: t + d })
    parts.push(pcm, silence(GAP))
    t += d + GAP
  }
  // keep the microphone "held" with silence while the last sentence is transcribed, so the simulator's
  // own microphone (this computer's) never leaks into the visit
  parts.push(silence(5))
  tl.pcm = Buffer.concat(parts)
  return tl
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function shot(dir: string, name: string) {
  try {
    const r = await fetch(`${SIM}/screenshot/glasses`)
    if (r.ok) writeFileSync(resolve(dir, `${name}.png`), Buffer.from(await r.arrayBuffer()))
  } catch {
    /* simulator not running: the run still counts, without pictures */
  }
}

interface LiveResult {
  id: string
  fails: string[]
  heard: { at: number; speaker: string; text: string; sttMs?: number; lagMs?: number; expected?: string }[]
  shown: { text: string; verb: string; atAudio: number; afterLineMs?: number }[]
  leads: string[]
  wrongSpeaker: number
  lines: number
  a?: string
}

async function play(sc: Scenario): Promise<LiveResult> {
  const tl = build(sc)
  const dir = resolve(outDir, sc.id)
  mkdirSync(dir, { recursive: true })
  const run: Run = newRun(sc.id, sc.patient)
  const shown: LiveResult['shown'] = []
  const heard: LiveResult['heard'] = []
  let outputs: VisitOutputs | undefined
  let state: LensState | undefined
  let t0 = 0
  const now = () => (Date.now() - t0) / 1000
  const ws = new WebSocket(SERVER.replace(/^http/, 'ws') + '/ws')
  await new Promise<void>((ok, bad) => {
    ws.once('open', () => ok())
    ws.once('error', bad)
  })
  let shots = 0
  ws.on('message', d => {
    const m = JSON.parse(String(d)) as ServerMsg
    // On connecting, the server replays the previous visit's screen and leads: count nothing before this visit starts.
    if (!t0) return
    if (m.type === 'state') {
      state = m.state
      for (const b of m.state.bullets) run.bullets.add(b.text)
      const g = m.state.suggestion
      if (t0 && g && run.shown.at(-1) !== g.text) {
        run.shown.push(g.text)
        const at = now()
        const lastLine = [...tl.lines].reverse().find(l => l.end <= at)
        shown.push({ text: g.text, verb: g.verb, atAudio: +at.toFixed(2), afterLineMs: lastLine ? Math.round((at - lastLine.end) * 1000) : undefined })
        const n = ++shots
        setTimeout(() => shot(dir, `${String(n).padStart(2, '0')}-${g.verb}-${g.text.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`), 900)
      }
    }
    if (m.type === 'insights') for (const i of m.items as Insight[]) run.leads.set(i.id, i)
    if (m.type === 'utterance' && t0) heard.push({ at: +now().toFixed(2), speaker: m.utterance.speaker, text: m.utterance.text })
    if (m.type === 'outputs') outputs = m.outputs
  })
  const send = (o: object) => ws.send(JSON.stringify(o))
  send({ type: 'hello', role: 'studio' })
  send({ type: 'speaker', mode: 'auto' })
  send({ type: 'patient', id: sc.patient })
  await sleep(1200)
  await shot(dir, '00-brief')
  // the patient's consent, as their phone gives it (live visits need it before listening starts)
  send({ type: 'consent', ok: true })
  await sleep(300)
  send({ type: 'menu', action: 'start' })
  await sleep(400)
  t0 = Date.now()
  const CHUNK = 3200 // 100 ms
  const taps = [...tl.taps]
  for (let i = 0, k = 0; i < tl.pcm.length; i += CHUNK, k++) {
    const due = t0 + k * 100
    const wait = due - Date.now()
    if (wait > 0) await sleep(wait)
    ws.send(tl.pcm.subarray(i, i + CHUNK))
    while (taps.length && now() >= taps[0].at) {
      const tap = taps.shift()!
      if (state?.suggestion?.text.includes(tap.text)) send({ type: 'gesture', gesture: 'tap' })
    }
  }
  await sleep(500)
  await shot(dir, '98-listen-end')
  const visit = (await (await fetch(`${SERVER}/visit`)).json()) as {
    patient: string; patientName: string; idConfirmed: boolean; bullets: string[]; plans: string[]; orders: string[]; obs: string[]; followup: string | null; insights: Insight[]
  }
  for (const b of visit.bullets) run.bullets.add(b)
  for (const i of visit.insights) run.leads.set(i.id, i)
  run.plans = visit.plans
  run.orders = visit.orders
  run.obs = visit.obs
  run.followup = visit.followup ?? undefined
  run.finalPatient = visit.patient
  run.finalName = visit.patientName
  run.idConfirmed = visit.idConfirmed
  send({ type: 'menu', action: 'end' })
  await sleep(1200)
  await shot(dir, '99-close')
  send({ type: 'gesture', gesture: 'tap' })
  await sleep(1500)
  run.outputs = outputs
  ws.close()
  const fails = check(sc, run)
  // Whisper may split one spoken line into several sentences: match each sentence to its line by shared words,
  // then judge the speaker per sentence, and the lag from the end of the line to the text of its last part.
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? [])
  for (const h of heard) {
    const hw = words(h.text)
    let best: (typeof tl.lines)[number] | undefined
    let score = 0
    for (const l of tl.lines) {
      if (l.start > h.at + 0.5) continue
      const lw = words(l.text)
      const common = [...hw].filter(w => lw.has(w)).length / Math.max(1, hw.size)
      if (common > score) [best, score] = [l, common]
    }
    if (best && score >= 0.4) {
      h.expected = best.who === 'D' ? 'doctor' : 'patient'
      if (h.at >= best.end - 0.2) h.lagMs = Math.round((h.at - best.end) * 1000)
    }
  }
  const wrongSpeaker = heard.filter(h => h.expected && h.expected !== h.speaker).length
  return {
    id: sc.id,
    fails,
    heard,
    shown,
    leads: [...run.leads.values()].map(l => `${l.verb}: ${l.text} [${l.state}]`),
    wrongSpeaker,
    lines: tl.lines.length,
    a: outputs?.note.soap.a,
  }
}

const wanted = process.argv.slice(2)
const bank = loadBank(repoRoot).filter(s => !wanted.length || wanted.includes(s.id))
mkdirSync(outDir, { recursive: true })
const health = await fetch(`${SERVER}/state`).then(r => r.json()).catch(() => undefined)
if (health?.live?.stt !== 'ready') {
  console.error('server speech-to-text is not ready:', health?.live)
  process.exit(1)
}
const results: LiveResult[] = []
for (const sc of bank) {
  const r = await play(sc)
  results.push(r)
  const lags = r.heard.map(h => h.lagMs).filter((x): x is number => x !== undefined)
  console.log(
    `${r.fails.length ? 'FAIL' : 'pass'}  ${pad(sc.id, 32)} heard ${r.heard.length}/${r.lines} · speaker wrong ${r.wrongSpeaker} · median lag ${lags.length ? lags.sort((a, b) => a - b)[Math.floor(lags.length / 2)] : '-'} ms  ${r.fails.join(' | ')}`,
  )
  writeFileSync(resolve(repoRoot, 'eval/out/scenarios-live.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2))
  await sleep(4000) // a breather for a laptop GPU between visits
}
const pass = results.filter(r => !r.fails.length).length
const lags = results.flatMap(r => r.heard.map(h => h.lagMs)).filter((x): x is number => x !== undefined).sort((a, b) => a - b)
const q = (p: number) => lags[Math.min(lags.length - 1, Math.floor(p * lags.length))]
const heardLines = results.reduce((n, r) => n + r.heard.length, 0)
const totalLines = results.reduce((n, r) => n + r.lines, 0)
const wrong = results.reduce((n, r) => n + r.wrongSpeaker, 0)
console.log(`\n${pass}/${results.length} visits clean · ${heardLines} sentences for ${totalLines} spoken lines · speaker wrong on ${wrong} · end of speech → text on screen: median ${q(0.5)} ms, p90 ${q(0.9)} ms`)
