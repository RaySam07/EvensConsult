// One-command judge path: install if needed, start the server, glasses app and Even simulator together.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const serverPort = Number(process.env.PORT ?? 8787)
const automationPort = Number(process.env.AUTOMATION_PORT ?? 9898)
const children = []

function ensureSetup() {
  const needed = ['apps/server/node_modules', 'apps/glasses/node_modules', 'apps/web/node_modules', 'apps/site/node_modules']
  if (needed.every(x => existsSync(resolve(root, x)))) return
  console.log('Installing dependencies once (npm run setup)…')
  const r = spawnSync(npm, ['run', 'setup'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status) process.exit(r.status ?? 1)
}

function start(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', detached: process.platform !== 'win32', ...opts })
  children.push(child)
  child.on('exit', code => {
    if (!stopping) console.log(`${cmd} exited (${code ?? 0}); stopping demo`)
    stop(code ?? 0)
  })
  return child
}

let stopping = false
function killChild(c) {
  if (!c.pid) return
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-c.pid, 'SIGTERM')
  } catch {
    try { c.kill('SIGTERM') } catch {}
  }
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const c of children) killChild(c)
  setTimeout(() => process.exit(code), 400)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

async function waitHttp(url, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`timed out waiting for ${url}`)
}

function simulatorCommand() {
  const bin = resolve(root, 'apps/glasses/node_modules/.bin/evenhub-simulator')
  const args = ['http://127.0.0.1:5173', '--automation-port', String(automationPort), '--no-aid']
  if (process.platform === 'win32') return { cmd: process.execPath, args: [resolve(root, 'apps/glasses/node_modules/@evenrealities/evenhub-simulator/bin/index.js'), ...args] }
  if (process.platform === 'linux' && existsSync('/usr/bin/xvfb-run') && !process.env.DISPLAY) return { cmd: '/usr/bin/xvfb-run', args: ['-a', bin, ...args] }
  return { cmd: bin, args }
}

ensureSetup()
start(process.execPath, ['tools/env.mjs', '--cwd', 'apps/server', 'STT=off', `PORT=${serverPort}`, '--', 'node', '--import', 'tsx', 'src/index.ts'])
await waitHttp(`http://127.0.0.1:${serverPort}/health`)
start(process.execPath, [resolve(root, 'apps/glasses/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'], { cwd: resolve(root, 'apps/glasses') })
await waitHttp('http://127.0.0.1:5173')
const sim = simulatorCommand()
start(sim.cmd, sim.args)
console.log('\nConsult demo is running.')
console.log('Tap the lens to start. The zero-key demo replays the Menon visit; no credentials are needed.')
console.log('Press Ctrl+C here to stop the server, glasses app and simulator.\n')
