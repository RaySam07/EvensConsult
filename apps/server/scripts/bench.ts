// Consult bench: measured, not claimed. Run: MEMORY=off node --import tsx scripts/bench.ts
//   1. recalibration on planted mishearings and on ordinary sentences that must stay untouched
//   2. whole visits (clean and misheard): does the lens end the same, does the note fire on the right line
//   3. engine time per sentence
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { Lexicon, recalibrate } from '../src/engine/recalibrate'
import { loadVisit, repoRoot } from '../src/engine/rules'
import { Session } from '../src/session'

const lex = new Lexicon()
const record = ['warfarin', 'coumadin', 'amlodipine', 'norvasc']
const planted: [string, string][] = [
  ["I've been on warfare in for years.", 'warfarin'],
  ['I took ibu profane a few times this week.', 'ibuprofen'],
  ['I take amlo dipping every morning.', 'amlodipine'],
  ['Can I have para set a mall instead?', 'paracetamol'],
  ['My son gave me some brew fen.', 'brufen'],
  ["I'm on met forming for the sugar.", 'metformin'],
  ["I'm on war farin and amlo dipine.", 'warfarin'],
  ['The chemist gave me some nuro fen.', 'nurofen'],
  ["I've been taking a spear in daily.", 'aspirin'],
  ["I'm allergic to pennicilin.", 'penicillin'],
  ['I take a tor va statin at night.', 'atorvastatin'],
  ['She takes trama dol for her back.', 'tramadol'],
  ['Doctor gave me sertra lean last year.', 'sertraline'],
  ['He is on clopidogrel and asprin.', 'aspirin'],
  ['I was given some diclo fenac for my knee.', 'diclofenac'],
  ['They put me on simva statin.', 'simvastatin'],
]
const clean = [
  "I'm on my way to work in the morning.", "It's a lot worse when I walk the dog.", 'I have a dog named Max.', 'We went to the beach on Sunday.',
  'My daughter Anna drove me here.', 'I take the bus to the clinic.', 'Any advice on sleeping better?', "I'm an adult, I can manage.",
  'The panel said it was fine.', "I've been taking it easy since Tuesday.", 'The pain comes and goes, mostly in the afternoon.',
  "I tried to rest but it didn't help.", 'I gave up smoking last year.', 'Nothing really helps, to be honest.', 'My wife says I snore a lot.',
  "I've been on holiday for two weeks.", 'It started when I was lifting boxes.', 'I feel a pressure in my chest.', 'I drink a lot of coffee.',
  "I'm on the night shift this week.", 'The doctor in London said it was stress.', 'My father had a heart attack at sixty.',
  'I was in the war, fair enough.', 'I prefer the morning appointments.', 'Give me a minute to think.', 'I tried a new diet last month.',
  'The box was too heavy to carry.', 'She gave me a lift to the station.', "I'm on a train most days.", 'I take my time on the stairs now.',
  'Is it something serious?', "I've been more tired than usual.", 'My ankles swell in the evening.', 'I get breathless on the hill.',
]

let fixed = 0
const misses: string[] = []
for (const [s, want] of planted) {
  const r = recalibrate(s, { lexicon: lex, learned: [], record })
  if (r.text.toLowerCase().includes(want)) fixed++
  else misses.push(`${s} -> ${r.text}`)
}
let untouched = 0
const falses: string[] = []
for (const s of clean) {
  const r = recalibrate(s, { lexicon: lex, learned: [], record })
  if (r.text === s) untouched++
  else falses.push(`${s} -> ${r.text}`)
}

function run(name: string) {
  const v = loadVisit(name)
  const s = new Session()
  s.start()
  const notes: { at: number; text: string }[] = []
  const times: number[] = []
  for (const u of v.utterances) {
    const t0 = performance.now()
    s.hear(u.speaker, u.text, u.at)
    times.push(performance.now() - t0)
    const g = s.state().suggestion
    if (g && !notes.some(n => n.text === `${g.verb}: ${g.text}`)) notes.push({ at: u.at, text: `${g.verb}: ${g.text}` })
  }
  return { bullets: s.bullets.map(b => b.text), notes, plans: s.plans, ms: times }
}
const a = run('menon')
const b = run('menon-misheard')
const same = JSON.stringify(a.bullets) === JSON.stringify(b.bullets) && JSON.stringify(a.notes) === JSON.stringify(b.notes) && JSON.stringify(a.plans) === JSON.stringify(b.plans)
const all = [...a.ms, ...b.ms].sort((x, y) => x - y)
const p50 = all[Math.floor(all.length * 0.5)]
const p95 = all[Math.floor(all.length * 0.95)]

const result = {
  date: new Date().toISOString(),
  recalibration: { planted: planted.length, fixed, untouched, clean: clean.length, misses, falses },
  visit: { clean: a, misheard: b, sameLens: same },
  engineMs: { p50: +p50.toFixed(2), p95: +p95.toFixed(2), max: +all.at(-1)!.toFixed(2) },
}
mkdirSync(resolve(repoRoot, 'eval/out'), { recursive: true })
writeFileSync(resolve(repoRoot, 'eval/out/bench.json'), JSON.stringify(result, null, 2))
console.log(`recalibration  planted fixed ${fixed}/${planted.length} · ordinary sentences untouched ${untouched}/${clean.length}`)
if (misses.length) console.log('  missed:', misses)
if (falses.length) console.log('  false fixes:', falses)
console.log(`menon visit    misheard copy ends with the same lens, notes and plan: ${same ? 'yes' : 'NO'}`)
console.log(`               notes: ${b.notes.map(n => `${n.at}s ${n.text}`).join(' | ')}`)
console.log(`engine time    p50 ${p50.toFixed(2)} ms · p95 ${p95.toFixed(2)} ms per sentence (recalibrate + extract + rules)`)
process.exit(0)
