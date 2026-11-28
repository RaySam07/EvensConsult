#!/usr/bin/env node
// Credential/network preflight. Reports configuration classes only; never prints secret values.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const env = { ...process.env }
for (const file of [resolve(root, '.env'), resolve(root, 'apps/server/.env')]) {
  if (!existsSync(file)) continue
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match || line.startsWith('#')) continue
    if (env[match[1]] === undefined) env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
  }
}

const failures = []
const warnings = []
const passes = []
const pass = s => passes.push(s)
const warn = s => warnings.push(s)
const fail = s => failures.push(s)
const has = k => !!env[k]?.trim()
const pair = (a, b, label) => {
  if (has(a) && has(b)) pass(`${label} credentials are present`)
  else if (!has(a) && !has(b)) warn(`${label} is not configured; honest demo fallback remains active`)
  else fail(`${label} configuration is incomplete: set both ${a} and ${b}`)
}

pair('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'Google OAuth')
pair('NOTION_TOKEN', 'NOTION_DATABASE_ID', 'Notion')
if (has('ANTHROPIC_API_KEY')) pass('Claude writer key is present')
else warn('Claude writer is not configured; deterministic wording remains active')

const redirect = env.GOOGLE_REDIRECT_URI ?? 'http://localhost:8787/oauth/callback'
try {
  const u = new URL(redirect)
  if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') pass('Google OAuth redirect is loopback')
  else fail('GOOGLE_REDIRECT_URI must stay on localhost for the implemented loopback flow')
} catch {
  fail('GOOGLE_REDIRECT_URI is not a valid URL')
}

const host = env.HOST ?? '127.0.0.1'
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host)
if (loopback) pass(`server binds to loopback host ${host}`)
else if (has('CONSULT_TOKEN')) pass(`LAN host ${host} has a token gate`)
else fail(`HOST=${host} requires CONSULT_TOKEN`)
if (!has('CONSULT_TOKEN')) warn('CONSULT_TOKEN is unset; acceptable only for loopback zero-key/demo use')
if (has('CONSULT_TOKEN') && (env.CONSULT_TOKEN ?? '').length < 16) fail('CONSULT_TOKEN is too short; use at least 16 random characters')
if ((env.CONSULT_ORIGINS ?? '').split(',').map(x => x.trim()).includes('*')) fail('CONSULT_ORIGINS must never include wildcard * for clinical state')
else if ((env.CONSULT_TOKEN ?? '').length < 16) warn('CONSULT_TOKEN is short; use a strong random token for any real deployment')
else pass('CONSULT_TOKEN is present')

if (env.GMAIL_TRANSPORT === 'smtp') {
  const missing = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'CLINIC_EMAIL', 'NURSE_EMAIL'].filter(key => !has(key))
  for (const key of missing) fail(`SMTP fallback requires ${key}`)
  if (!missing.length) pass('SMTP fallback fields are present')
  if (has('GOOGLE_CLIENT_ID') && has('GOOGLE_CLIENT_SECRET')) warn('GMAIL_TRANSPORT=smtp forces SMTP even when Google OAuth is connected; unset it to exercise the Gmail API path')
  if (!has('PATIENT_EMAIL_OVERRIDE')) warn('PATIENT_EMAIL_OVERRIDE is unset; patient letters would use fixture addresses in a demo configuration')
} else {
  pass('Gmail API transport selected or demo mode remains active')
  if (has('SMTP_USER') && has('SMTP_PASS')) pass('SMTP fallback credentials are available if Google OAuth is absent')
}

const tokenFile = env.GOOGLE_TOKEN_FILE ?? resolve(root, '.local/google.json')
if (existsSync(tokenFile)) {
  const mode = statSync(tokenFile).mode & 0o777
  if (mode === 0o600) pass('Google token file is owner-only')
  else fail(`Google token file mode is ${mode.toString(8)}; expected 600`)
} else warn('No Google token file yet; run /connect after configuring OAuth')

if (!has('CLINIC_EMAIL')) warn('CLINIC_EMAIL is unset; real note copies and SMTP .ics fallback need it')
if (env.STT === 'off') pass('live speech-to-text is intentionally off for replay/demo mode')
else {
  const python = env.STT_PYTHON || 'python'
  const probe = spawnSync(python, ['-c', 'import faster_whisper'], { encoding: 'utf8', timeout: 5000 })
  if (probe.status === 0) {
    pass('local faster-whisper speech-to-text dependency is importable')
    if ((env.STT_DEVICE ?? 'cuda') === 'cuda' && spawnSync('nvidia-smi', ['-L'], { encoding: 'utf8', timeout: 3000 }).status !== 0) warn('STT_DEVICE defaults to cuda but no NVIDIA GPU is visible; set STT_DEVICE=cpu or STT=off')
  } else warn(`live speech needs the Python worker dependencies; run: ${python} -m pip install -r apps/stt/requirements.txt (or set STT=off for replay)`)
}
if (!existsSync(resolve(root, '.env'))) warn('.env does not exist; zero-key demo still works')

console.log('Consult preflight')
for (const s of passes) console.log(`  pass  ${s}`)
for (const s of warnings) console.log(`  warn  ${s}`)
for (const s of failures) console.log(`  FAIL  ${s}`)
console.log(`${passes.length} pass · ${warnings.length} warning · ${failures.length} failure`)
if (failures.length) process.exit(1)
