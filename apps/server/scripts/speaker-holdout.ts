// Scores the one-microphone speaker guess on lines it was never tuned on.
// Usage: node --import tsx scripts/speaker-holdout.ts [eval/speaker-blind.json]  (default eval/speaker-holdout.json)
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { guessSpeaker } from '../src/engine/speaker'
import { repoRoot } from '../src/engine/rules'

const { lines } = JSON.parse(readFileSync(resolve(repoRoot, process.argv[2] ?? 'eval/speaker-holdout.json'), 'utf8')) as { lines: [string, string, string | null][] }
let right = 0
for (const [who, text, prev] of lines) {
  const turn = prev ? { speaker: prev[0] === 'D' ? ('doctor' as const) : ('patient' as const), question: prev.endsWith('?') } : undefined
  const guess = guessSpeaker(text, turn)
  const ok = guess === (who === 'D' ? 'doctor' : 'patient')
  if (ok) right++
  else console.log(`wrong: [${who}] ${text}  -> ${guess}`)
}
console.log(`held-out speaker guess: ${right}/${lines.length} (${Math.round((100 * right) / lines.length)}%)`)
