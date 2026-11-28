#!/usr/bin/env node
// Renders the machine-generated adversarial clinical-language matrix as an inspectable report.
// The report never hides failures: every case row is carried over from bench.json.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const freshBench = resolve(root, 'eval/out/bench.json')
const portableBench = resolve(root, 'docs/proof/bench.json')
const benchPath = existsSync(freshBench) ? freshBench : portableBench
if (!existsSync(benchPath)) throw new Error('bench evidence is missing; run npm run bench')
const bench = JSON.parse(readFileSync(benchPath, 'utf8'))
// The archive cannot carry gitignored eval/out; keep the tracked fallback synchronized
// with the exact bench evidence used for this report.
mkdirSync(resolve(root, 'docs/proof'), { recursive: true })
if (benchPath === freshBench) copyFileSync(freshBench, portableBench)
const adversarial = bench.adversarialLanguage
if (!adversarial?.results?.length) throw new Error('bench evidence has no adversarialLanguage results')

function categoryFor(label) {
  const x = label.toLowerCase()
  if (/blood-pressure|blood pressure|pulse|temperature|oxygen saturation|respiratory rate/.test(x)) return 'Observations and corrections'
  if (/cancelled test|follow-up|review|order/.test(x)) return 'Orders and follow-up correction'
  if (/arb plus|methotrexate plus|ssri plus|ssri with stopped|potassium-rich food/.test(x)) return 'Medication interaction safety'
  if (/allergy|allergic|reaction|rash|penicillin|sulfa|co-trimoxazole|trimethoprim|opioid|opiate|macrolide|doxycycline|tetracycline|azithromycin|nsaid|bee venom|latex/.test(x)) return 'Allergy and medication-class safety'
  if (/^plan:|dose|frequency|course duration|start plan|prescription|prescrib|stop replaces|avoid aspirin|paracetamol instead/.test(x)) return 'Treatment plans and prescribing language'
  if (/medicine|medication|use|exposure|taken|started|nonadherence|anticoagulant|positive mention/.test(x)) return 'Medication use and reconciliation'
  if (/symptom|chest|headache|breath|faint|throat|vomiting|diarrhoea|weight|cough|temp/.test(x)) return 'Symptoms, negation and attribution'
  return 'Other clinical-language boundaries'
}

function clean(text) {
  return String(text).replace(/\s+/g, ' ').trim()
}

function formatValue(value) {
  if (value === undefined) return 'undefined'
  if (typeof value === 'string') return clean(value) || '(empty)'
  return JSON.stringify(value)
}

function formatActual(actual) {
  if (actual === undefined) return '—'
  if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) return formatValue(actual)
  return Object.entries(actual).map(([key, value]) => `${key}: ${formatValue(value)}`).join(' · ')
}

function escapeCell(text) {
  return clean(text).replace(/\|/g, '\\|')
}

const results = adversarial.results.map((result, index) => ({ ...result, index: index + 1, category: categoryFor(result.label) }))
const preferredOrder = [
  'Medication use and reconciliation',
  'Medication interaction safety',
  'Allergy and medication-class safety',
  'Treatment plans and prescribing language',
  'Symptoms, negation and attribution',
  'Observations and corrections',
  'Orders and follow-up correction',
  'Other clinical-language boundaries',
]
const present = new Set(results.map(x => x.category))
const categories = [...preferredOrder.filter(x => present.has(x)), ...[...present].filter(x => !preferredOrder.includes(x))]
const byCategory = new Map(categories.map(category => [category, results.filter(x => x.category === category)]))
const passed = results.filter(x => x.pass).length
const failed = results.length - passed
const summary = bench.summary ?? {}
const recalibration = bench.recalibration ?? {}
const engine = bench.engineMs ?? {}

const lines = [
  '# Adversarial clinical-language evidence',
  '',
  `Generated: ${new Date().toISOString()}`,
  `Bench evidence date: ${bench.date}`,
  'Command: `npm run bench` · report command: `npm run evidence:adversarial`',
  '',
  'This report expands the machine-readable adversarial matrix in `bench.json` into a case-by-case human review artifact. Every scripted patient, transcript and record is invented. These are deterministic language-safety regression cases, not clinical validation. Failed rows, if any ever occur, are shown as **fail** rather than hidden.',
  '',
  '## Summary',
  '',
  '| Metric | Evidence |',
  '| --- | --- |',
  `| Adversarial language cases | ${passed}/${results.length} passing${failed ? ` · ${failed} failing` : ''} |`,
  `| Scenario safety catches | ${summary.catches}/${summary.needed} expected · ${summary.controlFalseAlarms} control false alarms |`,
  `| Mishearing recalibration | ${recalibration.fixed}/${recalibration.planted} planted fixed · ${recalibration.untouched}/${recalibration.clean} ordinary sentences untouched |`,
  `| Browser/server LensState equivalence | ${summary.sameLens} |`,
  `| Engine cost per sentence | p50 ${engine.p50} ms · p95 ${engine.p95} ms · max ${engine.max} ms |`,
  '',
  '## Category totals',
  '',
  'Categories are presentational groupings of the same complete case list; each case appears exactly once.',
  '',
  '| Category | Cases | Passing | Failing |',
  '| --- | ---: | ---: | ---: |',
  ...categories.map(category => {
    const rows = byCategory.get(category)
    const ok = rows.filter(x => x.pass).length
    return `| ${category} | ${rows.length} | ${ok} | ${rows.length - ok} |`
  }),
  '',
  '## Complete case index',
]

for (const category of categories) {
  lines.push('', `### ${category}`, '', '| # | Case | Result | Observed actual output |', '| ---: | --- | --- | --- |')
  for (const row of byCategory.get(category)) {
    lines.push(`| ${row.index} | ${escapeCell(row.label)} | ${row.pass ? 'pass' : '**fail**'} | ${escapeCell(formatActual(row.actual))} |`)
  }
}

lines.push('', '## Reproduce', '', '```bash', 'npm run bench', 'npm run evidence:adversarial', '```', '', '`npm run bench` exits nonzero if any adversarial case fails. This renderer reads the resulting evidence and preserves every row; it is not a second clinical decision layer.')

const outDir = resolve(root, 'docs/proof')
mkdirSync(outDir, { recursive: true })
const out = resolve(outDir, 'adversarial-report.md')
writeFileSync(out, `${lines.join('\n')}\n`)
console.log(`adversarial evidence report written to ${out}`)
console.log(`${passed}/${results.length} passing${failed ? ` · ${failed} failing` : ''}`)
