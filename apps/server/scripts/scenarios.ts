// Text runner: plays every visit in eval/scenarios/bank.json straight into the engine (no audio),
// once with the true speakers and once with Consult guessing who spoke (as it must with one microphone).
// Usage: node --import tsx scripts/scenarios.ts [scenario-id]
// Writes eval/out/scenarios-text.json.
process.env.MEMORY = 'off'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { check, loadBank, pad } from './scenario-lib'

const { playText } = await import('./play-text')
const { repoRoot } = await import('../src/engine/rules')

const only = process.argv[2]
const bank = loadBank(repoRoot).filter(s => !only || s.id === only)
const results: { id: string; mode: string; fails: string[]; leads: string[]; shown: string[]; a?: string }[] = []
let wrongSpeaker = 0
let totalLines = 0
for (const mode of ['script', 'auto'] as const) {
  let pass = 0
  console.log(`\n== ${mode === 'script' ? 'true speakers' : 'speaker guessed from one microphone'} ==`)
  for (const sc of bank) {
    const r = playText(sc, mode === 'auto')
    const fails = check(sc, r)
    if (!fails.length) pass++
    results.push({ id: sc.id, mode, fails, leads: [...r.leads.values()].map(l => `${l.verb}: ${l.text} [${l.state}]`), shown: r.shown, a: r.outputs?.note.soap.a })
    if (mode === 'auto') wrongSpeaker += r.misattributed ?? 0
    if (mode === 'auto') totalLines += r.sentences ?? 0
    console.log(`${fails.length ? 'FAIL' : 'pass'}  ${pad(sc.id, 32)} ${mode === 'auto' && r.misattributed ? `(${r.misattributed} line${r.misattributed > 1 ? 's' : ''} to the wrong speaker) ` : ''}${fails.join(' | ')}`)
    if (only) {
      console.log('  leads:', [...r.leads.values()].map(l => `${l.verb}: ${l.text} [${l.state}]`).join('\n         '))
      console.log('  shown:', r.shown.join(' → '))
      console.log('  lines:', [...r.bullets].join(' | '))
      console.log('  plans:', r.plans.join(' | '), ' orders:', r.orders.join(' | '), ' obs:', r.obs.join(' | '), ' f/u:', r.followup)
      console.log('  A:', r.outputs?.note.soap.a)
    }
  }
  console.log(`${pass}/${bank.length} visits clean${mode === 'auto' ? ` · speaker right on ${totalLines - wrongSpeaker}/${totalLines} sentences` : ''}`)
}
mkdirSync(resolve(repoRoot, 'eval/out'), { recursive: true })
writeFileSync(resolve(repoRoot, 'eval/out/scenarios-text.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2))
