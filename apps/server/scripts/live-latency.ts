// True latency from the live run: from where each spoken line's VOICE stops (not the end of its audio file,
// which carries the synthetic voice's trailing silence) to its last sentence arriving on screen.
// Rebuilds each visit's timeline exactly as scripts/live-scenarios.ts laid it out.
// Usage: node --import tsx scripts/live-latency.ts [results.json]
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadBank } from './scenario-lib'
import { repoRoot } from '../src/engine/rules'

const RATE = 16000
const GAP = 1.4
const TAP_WAIT = 3.5
const file = resolve(repoRoot, process.argv[2] ?? 'eval/out/scenarios-live-full.json')
const results = JSON.parse(readFileSync(file, 'utf8')).results as { id: string; heard: { at: number; text: string }[] }[]
const bank = new Map(loadBank(repoRoot).map(s => [s.id, s]))

function pcm(path: string): Int16Array {
  const b = readFileSync(path)
  let i = 12
  while (i < b.length - 8) {
    const id = b.toString('ascii', i, i + 4)
    const size = b.readUInt32LE(i + 4)
    if (id === 'data') return new Int16Array(b.buffer.slice(b.byteOffset + i + 8, b.byteOffset + i + 8 + size))
    i += 8 + size
  }
  return new Int16Array()
}

const lags: number[] = []
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? [])
for (const r of results) {
  const sc = bank.get(r.id)
  if (!sc) continue
  let t = 1
  let k = 0
  const lines: { text: string; start: number; voiceEnd: number }[] = []
  for (const line of sc.lines) {
    if (!Array.isArray(line)) {
      t += TAP_WAIT
      continue
    }
    const x = pcm(resolve(repoRoot, '.local/voice', sc.id, `${String(k++).padStart(3, '0')}-${line[0]}.wav`))
    let last = x.length - 1
    while (last > 0 && Math.abs(x[last]) < 600) last--
    lines.push({ text: line[1], start: t, voiceEnd: t + last / RATE })
    t += x.length / RATE + GAP
  }
  // the last sentence that belongs to each line
  const lastFor = new Map<number, number>()
  for (const h of r.heard) {
    const hw = words(h.text)
    let best = -1
    let score = 0
    lines.forEach((l, i) => {
      if (l.start > h.at + 0.5) return
      const lw = words(l.text)
      const c = [...hw].filter(w => lw.has(w)).length / Math.max(1, hw.size)
      if (c > score) [best, score] = [i, c]
    })
    if (best >= 0 && score >= 0.4) lastFor.set(best, Math.max(lastFor.get(best) ?? 0, h.at))
  }
  for (const [i, at] of lastFor) lags.push(Math.round((at - lines[i].voiceEnd) * 1000))
}
lags.sort((a, b) => a - b)
const q = (p: number) => lags[Math.min(lags.length - 1, Math.floor(p * lags.length))]
console.log(`${lags.length} lines · voice stops → its text on screen: median ${q(0.5)} ms · p90 ${q(0.9)} ms · max ${lags.at(-1)} ms`)
