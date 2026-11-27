// Live-path test: streams a 16 kHz mono PCM file to the running server as if it were a microphone,
// in real time, then prints what Consult heard, the lens and the codes.
// Usage: npx tsx scripts/voice-test.ts <file.pcm> [patient|doctor|auto]
import { readFileSync } from 'node:fs'
import WebSocket from 'ws'
import type { ServerMsg } from '../../../packages/protocol/index'

const [file, mode = 'patient'] = process.argv.slice(2)
const pcm = readFileSync(file)
const ws = new WebSocket(process.env.URL ?? 'ws://localhost:8787/ws')
const heard: string[] = []
let last: Extract<ServerMsg, { type: 'state' }>['state'] | undefined
let coded: Extract<ServerMsg, { type: 'coded' }>['items'] = []
const t0 = Date.now()

ws.on('message', d => {
  const m = JSON.parse(String(d)) as ServerMsg
  if (m.type === 'utterance') heard.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m.utterance.speaker}: ${m.utterance.text}`)
  if (m.type === 'state') last = m.state
  if (m.type === 'coded') coded = m.items
})

ws.on('open', async () => {
  ws.send(JSON.stringify({ type: 'hello', role: 'studio' }))
  ws.send(JSON.stringify({ type: 'speaker', mode }))
  ws.send(JSON.stringify({ type: 'menu', action: 'start' }))
  await new Promise(r => setTimeout(r, 300))
  for (let i = 0; i < pcm.length; i += 3200) {
    ws.send(pcm.subarray(i, i + 3200))
    await new Promise(r => setTimeout(r, 100))
  }
  await new Promise(r => setTimeout(r, 4000))
  console.log('HEARD\n  ' + heard.join('\n  '))
  console.log('LENS', last?.screen, '\n  bullets:', last?.bullets.map(b => b.text).join(' | '), '\n  suggestion:', last?.suggestion ? `${last.suggestion.verb}: ${last.suggestion.text}` : '-')
  console.log('CODES\n  ' + coded.map(c => `${c.system} ${c.code} ${c.name}  <- ${c.text}`).join('\n  '))
  ws.close()
})
