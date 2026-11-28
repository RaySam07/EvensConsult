#!/usr/bin/env node
// Submission readiness audit. It flags stale or missing evidence; it never hides a failure.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const failures = []
const warnings = []
const passes = []
const pass = s => passes.push(s)
const warn = s => warnings.push(s)
const fail = s => failures.push(s)
const file = p => join(root, p)

function checkFile(path, label = path) {
  if (!existsSync(file(path)) || statSync(file(path)).size === 0) fail(`${label} is missing or empty`)
  else pass(`${label} exists`)
}

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
}

function numberWord(n) {
  const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
  if (n < 20) return ones[n]
  if (n < 100) return `${tens[Math.floor(n / 10)]}${n % 10 ? `-${ones[n % 10]}` : ''}`
  if (n < 1000) return `${ones[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberWord(n % 100)}` : ''}`
  return String(n)
}

for (const p of [
  'README.md', 'SAFETY.md', 'docs/SUBMISSION.md', 'docs/demo-script.md', 'docs/RELEASE.md',
  'docs/proof/report.md', 'docs/proof/contact.png', 'docs/proof/menon.gif', 'docs/proof/adversarial-report.md', 'docs/proof/writer-validation.md', 'docs/proof/writer-validation.json',
  'docs/proof/integration-sandbox/report.md', 'docs/proof/integration-sandbox/requests.json', 'docs/proof/integration-sandbox/final-state.json',
  'docs/proof/smtp-fallback-sandbox/report.md', 'docs/proof/smtp-fallback-sandbox/messages.json', 'docs/proof/smtp-fallback-sandbox/final-state.json',
  'docs/media/even-consult-submission-cut.mp4', 'docs/media/submission-poster.jpg',
  'apps/site/public/media/even-consult-submission-cut.mp4', 'apps/site/public/media/submission-poster.jpg',
  'apps/glasses/out.ehpk', 'dist/EvenConsult-hackathon-submission.zip',
]) checkFile(p)

const report = existsSync(file('docs/proof/report.md')) ? readFileSync(file('docs/proof/report.md'), 'utf8') : ''
const passRows = (report.match(/\| (menon|allergy|redflag|missing|control) \| pass \|/g) ?? []).length
if (passRows === 5) pass('simulator report has 5/5 passing scenarios')
else fail(`simulator report has ${passRows}/5 passing scenario rows`)
if (/\| (menon|allergy|redflag|missing|control) \| fail \|/.test(report)) fail('simulator report contains an explicit failure row')

const sandboxReport = existsSync(file('docs/proof/integration-sandbox/report.md')) ? readFileSync(file('docs/proof/integration-sandbox/report.md'), 'utf8') : ''
if (sandboxReport.includes('LOCAL SANDBOX') || sandboxReport.includes('localhost fakes')) pass('integration sandbox is explicitly labelled as local-only')
else fail('integration sandbox report does not clearly disclose the local-only boundary')
if (/\| [^|]+ \| FAIL \|/.test(sandboxReport)) fail('integration sandbox report contains an explicit failure')
else pass('integration sandbox report has no failing checks')
if (existsSync(file('docs/proof/integration-sandbox/final-state.json'))) {
  const final = JSON.parse(readFileSync(file('docs/proof/integration-sandbox/final-state.json'), 'utf8'))
  if ((final.deliveries ?? []).length === 4 && final.deliveries.every(d => d.status === 'sent') && final.deliveries.some(d => d.id === 'letter' && d.label === 'Letter in Hindi') && final.outputs?.writer === 'claude') pass('integration sandbox delivered four sandbox writes, relabelled the Claude-translated letter and marked writer provenance')
  else fail('integration sandbox final deliveries do not match the expected sandbox proof')
}

const smtpReport = existsSync(file('docs/proof/smtp-fallback-sandbox/report.md')) ? readFileSync(file('docs/proof/smtp-fallback-sandbox/report.md'), 'utf8') : ''
if (smtpReport.includes('localhost SMTP') && smtpReport.includes('not live validation')) pass('SMTP fallback sandbox is explicitly labelled as local-only')
else fail('SMTP fallback sandbox does not clearly disclose the local-only boundary')
const smtpPasses = (smtpReport.match(/^\| [^|]+ \| pass \|$/gm) ?? []).length
if (smtpPasses === 12 && !/\| [^|]+ \| FAIL \|/.test(smtpReport)) pass('SMTP fallback sandbox has 12/12 passing checks')
else fail(`SMTP fallback sandbox has ${smtpPasses}/12 passing checks or an explicit failure`)
if (existsSync(file('docs/proof/smtp-fallback-sandbox/final-state.json'))) {
  const final = JSON.parse(readFileSync(file('docs/proof/smtp-fallback-sandbox/final-state.json'), 'utf8'))
  if ((final.deliveries ?? []).length === 4 && final.deliveries.every(d => d.status === 'sent') && final.integrations?.google === 'demo' && final.deliveries.some(d => String(d.detail).includes('SMTP .ics invite'))) pass('SMTP fallback delivered four sandbox writes with Google honestly demo')
  else fail('SMTP fallback final deliveries do not match the expected sandbox proof')
}

const evidencePage = existsSync(file('apps/site/public/evidence/index.html')) ? readFileSync(file('apps/site/public/evidence/index.html'), 'utf8') : ''
const sandboxPasses = (sandboxReport.match(/^\| [^|]+ \| pass \|$/gm) ?? []).length
if (evidencePage) {
  if (sandboxPasses && evidencePage.includes(`<div class="metric">${sandboxPasses}/`)) pass(`evidence index matches ${sandboxPasses} integration sandbox checks`)
  else fail('evidence index integration sandbox metric is stale')
  const evidenceTargets = [...evidencePage.matchAll(/(?:href|src)="(\/(?:evidence|media)\/[^"]+)"/g)].map(m => m[1])
  const missingEvidence = evidenceTargets.filter(target => {
    let local = target.split('#')[0].split('?')[0]
    if (local.startsWith('/evidence/proof/')) local = `docs/proof/${local.slice('/evidence/proof/'.length)}`
    else if (local === '/evidence/bench.json') local = 'eval/out/bench.json'
    else if (local === '/evidence/LIVE-VALIDATION.md' || local === '/evidence/LIVE-VALIDATION.html') local = 'docs/LIVE-VALIDATION.md'
    else if (local.startsWith('/media/')) local = `apps/site/public/media/${local.slice('/media/'.length)}`
    else return false
    if (local.endsWith('.html') && local.startsWith('docs/proof/')) local = local.replace(/\.html$/, '.md')
    return !existsSync(file(local))
  })
  const rendered = file('apps/site/dist/evidence/proof/report.html')
  const adversarialRendered = file('apps/site/dist/evidence/proof/adversarial-report.html')
  const writerRendered = file('apps/site/dist/evidence/proof/writer-validation.html')
  const renderedOk = existsSync(rendered) && !readFileSync(rendered, 'utf8').includes('Â') && existsSync(adversarialRendered) && !readFileSync(adversarialRendered, 'utf8').includes('Â') && existsSync(writerRendered) && !readFileSync(writerRendered, 'utf8').includes('Â')
  const guidedFile = file('docs/proof/guided-loop.json')
  const guided = existsSync(guidedFile) ? JSON.parse(readFileSync(guidedFile, 'utf8')) : undefined
  const guidedOk = guided?.result === 'pass'
    && guided?.serving === 'production vite preview'
    && guided?.checks?.reachedSent === true
    && guided?.checks?.exactFollowupVisible === true
    && guided?.checks?.honestDemoBoundaryVisible === true
    && guided?.checks?.guidedLoopCanRestartAfterStop === true
    && guided?.checks?.guidedLoopStatusVisible === true
    && guided?.checks?.zeroExternalNetworkRequests === true
    && Array.isArray(guided?.network?.externalRequests)
    && guided.network.externalRequests.length === 0
    && guided?.restartChecks?.secondStarted === true
    && guided?.restartChecks?.stopReturnedControl === true
    && guided?.restartChecks?.thirdStarted === true
    && guided?.restartChecks?.stoppedAgain === true
    && guided?.screenshot === 'docs/proof/guided-loop-sent.png'
    && existsSync(file('docs/proof/guided-loop-sent.png'))
  if (evidenceTargets.length >= 10 && missingEvidence.length === 0 && renderedOk && guidedOk) pass(`all ${evidenceTargets.length} evidence-page artifact links resolve, markdown renders as UTF-8 HTML and guided loop proof passes`)
  else fail(`evidence-page artifact links missing or markdown/guided proof invalid: ${missingEvidence.join(', ') || 'too few links found, HTML missing or guided loop proof not passing'}`)
}


if (existsSync(file('docs/proof/integration-sandbox/audit.jsonl'))) {
  const lines = readFileSync(file('docs/proof/integration-sandbox/audit.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
  let previous = 'genesis'
  let valid = lines.length > 0
  const entries = []
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line)
      const { previous: seen, hash, ...entry } = parsed
      const expected = createHash('sha256').update(`${previous}:${JSON.stringify(entry)}`).digest('hex')
      if (seen !== previous || hash !== expected) valid = false
      entries.push(entry)
      previous = hash
    } catch {
      valid = false
    }
  }
  if (valid && entries.some(e => e.type === 'consent') && entries.some(e => e.type === 'approve') && entries.some(e => e.type === 'delivery')) pass(`integration sandbox audit hash chain validates across ${entries.length} events`)
  else fail('integration sandbox audit hash chain is missing, invalid or incomplete')
  const forbiddenKeys = new Set(['transcript', 'soap', 'letterBody', 'body', 'text'])
  if (entries.every(e => !Object.keys(e).some(k => forbiddenKeys.has(k)))) pass('integration sandbox audit contains decision metadata without transcript or clinical output content')
  else fail('integration sandbox audit contains transcript or clinical output content')
} else fail('integration sandbox audit artifact is missing')

if (existsSync(file('docs/proof/integration-sandbox/requests.json'))) {
  const requests = JSON.parse(readFileSync(file('docs/proof/integration-sandbox/requests.json'), 'utf8'))
  const records = requests.records ?? []
  const has = (service, method, part) => records.some(r => r.service === service && r.method === method && String(r.url).includes(part))
  if (has('google', 'POST', '/oauth2/v4/token') && has('google', 'POST', '/gmail/v1/users/me/messages/send') && has('google', 'POST', '/calendar/v3/calendars/primary/events') && has('notion', 'POST', '/pages') && has('claude', 'POST', '/v1/messages')) pass('integration sandbox recorded OAuth, Gmail, Calendar, Notion and Claude write requests')
  else fail('integration sandbox requests are missing an expected OAuth or Track 04 write')
}

if (existsSync(file('docs/proof/writer-validation.json'))) {
  const writer = JSON.parse(readFileSync(file('docs/proof/writer-validation.json'), 'utf8'))
  const writerReport = existsSync(file('docs/proof/writer-validation.md')) ? readFileSync(file('docs/proof/writer-validation.md'), 'utf8') : ''
  const writerRows = (writerReport.match(/^\| \d+ \|/gm) ?? []).length
  const writerFailRows = (writerReport.match(/\| \*\*fail\*\* \|/g) ?? []).length
  const writerOk = writer.generatedAt
    && writerReport.includes(`Generated: ${writer.generatedAt}`)
    && writer.passed === writer.total
    && writer.results?.length === writer.total
    && writer.results.every((x) => x.pass)
    && writerRows === writer.total
    && writerFailRows === 0
    && writerReport.includes(`| Writer-validation cases | ${writer.passed}/${writer.total} passing |`)
    && evidencePage.includes(`<div class="metric">${writer.passed}/${writer.total}</div>`)
    && readFileSync(file('tools/build-submission-video.mjs'), 'utf8').includes(`${writer.passed}/${writer.total} Claude writer guard cases`)
    && readFileSync(file('apps/site/index.html'), 'utf8').includes(`<dt>${writer.passed}/${writer.total}</dt><dd>zero-network Claude writer-validation cases pass before doctor preview</dd>`)
    && readFileSync(file('apps/site/index.html'), 'utf8').includes('production guided browser loop makes zero external HTTP(S) requests')
  if (writerOk) pass(`writer-validation evidence is current and complete across ${writer.total} cases`)
  else fail('writer-validation evidence is missing, stale, incomplete or has a failing case')
} else fail('writer-validation evidence JSON is missing; run npm run evidence:writer')

if (existsSync(file('eval/out/bench.json'))) {
  const bench = JSON.parse(readFileSync(file('eval/out/bench.json'), 'utf8'))
  const r = bench.recalibration
  const s = bench.summary
  if (r?.fixed === 16 && r?.planted === 16 && r?.untouched === 34 && r?.clean === 34 && !r?.misses?.length && !r?.falses?.length) pass('bench correction evidence matches 16/16 and 34/34')
  else fail('bench correction evidence does not match 16/16 fixed and 34/34 untouched')
  const adv = bench.adversarialLanguage
  const adversarialReport = existsSync(file('docs/proof/adversarial-report.md')) ? readFileSync(file('docs/proof/adversarial-report.md'), 'utf8') : ''
  const adversarialRows = (adversarialReport.match(/^\| \d+ \|/gm) ?? []).length
  const adversarialFailRows = (adversarialReport.match(/\| \*\*fail\*\* \|/g) ?? []).length
  const adversarialReportOk = adversarialReport.includes(`Bench evidence date: ${bench.date}`)
    && adversarialReport.includes(`| Adversarial language cases | ${adv?.passed}/${adv?.total} passing`)
    && adversarialRows === adv?.total
    && adversarialFailRows === (adv?.total ?? 0) - (adv?.passed ?? 0)
  if (adversarialReportOk) pass(`adversarial evidence report is current and complete across ${adv.total} cases`)
  else fail('adversarial evidence report is missing, stale, incomplete or does not preserve failure rows')
  const portable = existsSync(file('docs/proof/bench.json')) ? JSON.parse(readFileSync(file('docs/proof/bench.json'), 'utf8')) : undefined
  const portableOk = portable?.adversarialLanguage?.passed === adv?.passed && portable?.summary?.catches === s?.catches && portable?.recalibration?.fixed === r?.fixed
  const readme = existsSync(file('README.md')) ? readFileSync(file('README.md'), 'utf8') : ''
  const siteIndex = existsSync(file('apps/site/index.html')) ? readFileSync(file('apps/site/index.html'), 'utf8') : ''
  const videoScript = existsSync(file('tools/build-submission-video.mjs')) ? readFileSync(file('tools/build-submission-video.mjs'), 'utf8') : ''
  const adversarialMetric = `${adv?.passed}/${adv?.total}`
  const untouchedMetric = `${r?.untouched}/${r?.clean}`
  const adversarialWords = numberWord(adv?.passed ?? -1)
  const untouchedWords = numberWord(r?.untouched ?? -1)
  const copyOk = readme.includes(`**${adversarialMetric}** adversarial`)
    && new RegExp(`\\| Ordinary sentences left untouched \\| \\*\\*${untouchedMetric.replace('/', '\\/')}\\*\\* \\|`).test(readme)
    && videoScript.includes(`${untouchedMetric} ordinary sentences untouched`)
    && videoScript.includes(`${adversarialMetric} adversarial clinical language checks`)
    && evidencePage.includes(`${untouchedWords} ordinary sentences untouched`)
    && evidencePage.includes(`passes ${adversarialWords} medication-use`)
    && evidencePage.includes('missing cough blood/weight-loss question')
    && !evidencePage.includes('home-blood-pressure order')
    && siteIndex.includes(`${adversarialWords} adversarial clinical-language checks`)
    && siteIndex.includes(`<dt>${sandboxPasses}/${sandboxPasses}</dt>`)
    && siteIndex.includes(`${numberWord(sandboxPasses)} OAuth-to-delivery`)
  if (s?.catches === 4 && s?.needed === 4 && s?.controlFalseAlarms === 0 && s?.sameLens === '5/5' && s?.mishearings === '7/7' && adv?.passed === adv?.total && adv?.total >= 172 && adv?.results?.every((x) => x.pass) && portableOk && copyOk) pass(`bench safety evidence and published metrics match 4/4, zero false alarms, 5/5 equivalence, ${adversarialMetric} adversarial language and archive fallback`)
  else fail('bench safety summary, archive fallback or published metric copy does not match the evidence')
  if ((bench.engineMs?.p95 ?? Infinity) < 15) pass(`engine p95 is ${bench.engineMs.p95} ms`)
  else fail('engine p95 is missing or unexpectedly high')
  const performanceCopyOk = siteIndex.includes('<b>&lt;5 ms</b>') && siteIndex.includes('kept below five milliseconds') && readme.includes('**&lt;5 ms median · &lt;15 ms p95**')
  if ((bench.engineMs?.p50 ?? Infinity) < 5 && (bench.engineMs?.p95 ?? Infinity) < 15 && performanceCopyOk) pass(`engine median is ${bench.engineMs.p50} ms and the published upper bounds are conservative`)
  else fail('engine performance is missing, over a published bound, or the published performance copy drifted')
} else fail('eval/out/bench.json is missing; run npm run bench')

const ffprobe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file('docs/media/even-consult-submission-cut.mp4')], { encoding: 'utf8' })
if (ffprobe.status === 0) {
  const duration = Number(ffprobe.stdout.trim())
  if (duration > 70 && duration <= 180) pass(`submission video is ${duration.toFixed(1)} seconds`)
  else fail(`submission video duration is ${duration.toFixed(1)} seconds, outside the 70-180 second target`)
} else warn('ffprobe unavailable; video duration was not checked')

const zipPath = file('dist/EvenConsult-hackathon-submission.zip')
if (existsSync(zipPath)) {
  const listing = spawnSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' })
  if (listing.status !== 0) fail('submission zip cannot be listed')
  else {
    const names = listing.stdout.split('\n')
    for (const needed of ['SUBMISSION_MANIFEST.txt', 'apps/glasses/out.ehpk', 'docs/media/even-consult-submission-cut.mp4', 'apps/site/public/media/even-consult-submission-cut.mp4']) {
      if (names.some(n => n.endsWith(needed))) pass(`archive contains ${needed}`)
      else fail(`archive is missing ${needed}`)
    }
    if (names.some(n => /(?:^|\/)(?:\.git|node_modules|\.env(?!\.example)|\.local)(?:\/|$)/.test(n))) fail('archive contains forbidden state or dependency paths')
    else pass('archive exclusion guard is clean')
  }
  const manifestEntry = (listing.stdout || '').split('\n').find(n => n.endsWith('SUBMISSION_MANIFEST.txt'))?.trim() || 'SUBMISSION_MANIFEST.txt'
  const manifest = spawnSync('unzip', ['-p', zipPath, manifestEntry], { encoding: 'utf8' })
  const zipCommit = manifest.stdout.match(/^commit: ([0-9a-f]{40})$/m)?.[1]
  const head = git(['rev-parse', 'HEAD'])
  if (zipCommit === head) pass('submission archive was built from current HEAD')
  else warn(`submission archive commit ${zipCommit ?? 'unknown'} does not match HEAD ${head}; rerun npm run submission before upload`)
}

const tracked = git(['ls-files']).split('\n').filter(Boolean)
const copyFiles = tracked.filter(p => !p.startsWith('.omx/') && !p.startsWith('node_modules/') && !p.endsWith('package-lock.json'))
const forbidden = []
for (const p of copyFiles) {
  if (!existsSync(file(p))) continue
  const text = readFileSync(file(p), 'utf8')
  const forbiddenCopy = new RegExp(`${'google'}\\s+${'docs'}|${'sla'}${'ck'}`, 'i')
  if (forbiddenCopy.test(text)) forbidden.push(p)
}
if (forbidden.length) fail(`non-Track-04 app copy appears in: ${forbidden.join(', ')}`)
else pass('product and submission copy stay inside Claude/Gmail/Calendar/Notion')

const secretPatterns = [/sk-ant-api03-[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{35}/, /ya29\.[0-9A-Za-z_-]{20,}/, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, /xox[baprs]-[0-9A-Za-z-]{20,}/]
const leaked = []
for (const p of tracked) {
  if (!existsSync(file(p)) || statSync(file(p)).size > 2_000_000) continue
  const text = readFileSync(file(p), 'utf8')
  if (secretPatterns.some(rx => rx.test(text))) leaked.push(p)
}
if (tracked.some(p => p === '.env' || p.startsWith('.local/'))) leaked.push('.env/.local tracked')
if (leaked.length) fail(`possible secrets or forbidden state tracked: ${leaked.join(', ')}`)
else pass('no high-confidence secrets, .env or .local state are tracked')

console.log('Submission readiness audit')
for (const s of passes) console.log(`  pass  ${s}`)
for (const s of warnings) console.log(`  warn  ${s}`)
for (const s of failures) console.log(`  FAIL  ${s}`)
console.log(`${passes.length} pass · ${warnings.length} warning · ${failures.length} failure`)
if (failures.length) process.exit(1)
