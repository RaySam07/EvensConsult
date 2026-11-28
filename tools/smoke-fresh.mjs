// Fresh-clone smoke: proves the committed tree installs, tests, builds and serves
// without relying on this working copy's node_modules, .env or .local state.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const port = Number(process.env.SMOKE_PORT ?? 8897)
const tmp = mkdtempSync(join(tmpdir(), 'consult-fresh-'))
const repo = join(tmp, 'repo')
let server

function run(cmd, args, cwd = root) {
  // Real executables (git.exe) spawn directly; .cmd shims need a shell on Windows,
  // but shell+array concatenates unescaped (DEP0190) — build a quoted string instead.
  const needsShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)
  const quote = a => (/[\s"]/.test(a) ? '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"' : a)
  const r = needsShell
    ? spawnSync([cmd, ...args].map(quote).join(' '), { cwd, stdio: 'inherit', shell: true })
    : spawnSync(cmd, args, { cwd, stdio: 'inherit' })
  if (r.status) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`)
}

function kill(child) {
  if (!child?.pid) return
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  } catch {
    try { child.kill('SIGTERM') } catch {}
  }
}

async function waitJson(url, timeoutMs = 20000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url)
      if (r.ok) return await r.json()
      last = new Error(`${url}: HTTP ${r.status}`)
    } catch (e) {
      last = e
    }
    await new Promise(r => setTimeout(r, 250))
  }
  throw last ?? new Error(`timed out waiting for ${url}`)
}

try {
  console.log(`fresh clone smoke in ${tmp}`)
  run('git', ['clone', '--quiet', root, repo])
  run(npm, ['run', 'setup'], repo)
  run(npm, ['test'], repo)
  run(npm, ['run', 'build'], repo)
  server = spawn(process.execPath, ['tools/env.mjs', '--cwd', 'apps/server', 'STT=off', `PORT=${port}`, '--', 'node', '--import', 'tsx', 'src/index.ts'], {
    cwd: repo,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })
  server.stderr.on('data', d => process.stderr.write(d))
  const health = await waitJson(`http://127.0.0.1:${port}/health`)
  if (!health.ok || health.integrations?.google !== 'demo' || health.integrations?.notion !== 'demo') throw new Error(`unexpected health: ${JSON.stringify(health)}`)
  const state = await waitJson(`http://127.0.0.1:${port}/state`)
  if (state.state?.screen !== 'brief' || !state.state?.brief?.name) throw new Error(`unexpected state: ${JSON.stringify(state)}`)
  console.log('fresh clone smoke passed: setup, tests, build, health and brief state')
} finally {
  kill(server)
  if (!process.env.SMOKE_KEEP) rmSync(tmp, { recursive: true, force: true })
  else console.log(`kept smoke clone at ${repo}`)
}
