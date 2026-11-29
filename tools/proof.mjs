// State-driven simulator proof reel. Starts the real server, glasses app and EvenHub simulator,
// then drives the simulator input API and captures the glasses framebuffer at each meaningful state.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePng, encodeGif, encodePng, flattenOverBlack, flattenPngBuffer } from './imaging.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const proofDir = resolve(root, 'docs/proof')
const serverPort = Number(process.env.PROOF_SERVER_PORT ?? 8791)
const automationPort = Number(process.env.PROOF_AUTOMATION_PORT ?? 9898)
const vitePort = 5173
const speed = Number(process.env.PROOF_SPEED ?? 5)
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const scenarios = [
  { name: 'menon', patient: 'menon', target: { verb: 'Note', text: 'INR 3.8 · on warfarin · bleeding risk' } },
  { name: 'allergy', patient: 'patel', target: { verb: 'Note', text: 'Amoxicillin · penicillin allergy' } },
  { name: 'redflag', patient: 'nasser', target: { verb: 'Check', text: 'urgent same-day review' } },
  { name: 'missing', patient: 'chen', target: { verb: 'Ask', text: 'Any blood or weight loss?' } },
  { name: 'control', patient: 'ali', target: null },
]

const children = []
function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', ...opts })
  child.output = ''
  child.stdout.on('data', d => (child.output += d))
  child.stderr.on('data', d => (child.output += d))
  children.push(child)
  return child
}

function killChild(c) {
  if (!c.pid) return
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-c.pid, 'SIGTERM')
  } catch {
    try { c.kill('SIGTERM') } catch {}
  }
}

function cleanup() {
  for (const c of children.splice(0)) killChild(c)
}
process.on('SIGINT', () => {
  cleanup()
  process.exit(130)
})
process.on('exit', cleanup)

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function waitHttp(url, timeoutMs = 15000) {
  const start = Date.now()
  let last = 'not started'
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
      last = `HTTP ${res.status}`
    } catch (e) {
      last = e instanceof Error ? e.message : String(e)
    }
    await sleep(200)
  }
  throw new Error(`timed out waiting for ${url}: ${last}`)
}

async function input(action) {
  const res = await fetch(`http://127.0.0.1:${automationPort}/api/input`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  if (!res.ok) throw new Error(`simulator input ${action} failed ${res.status}`)
}

async function screenshot(file) {
  const res = await fetch(`http://127.0.0.1:${automationPort}/api/screenshot/glasses`)
  if (!res.ok) throw new Error(`screenshot failed ${res.status}`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  // The simulator framebuffer stores black pixels as transparent green. Flatten immediately so
  // screenshots and GIFs remain legible in browsers, image viewers and ffmpeg.
  // Pure-JS flatten: no ImageMagick/ffmpeg dependency on any platform.
  writeFileSync(file, flattenPngBuffer(readFileSync(file)))
}

function connectWs() {
  const ws = new WebSocket(`ws://127.0.0.1:${serverPort}/ws`)
  const waiters = new Set()
  const states = []
  ws.addEventListener('message', event => {
    let msg
    try {
      msg = JSON.parse(String(event.data))
    } catch {
      return
    }
    if (msg.type === 'state') {
      states.push({ at: Date.now(), state: msg.state })
      for (const w of [...waiters]) {
        if (w.pred(msg.state)) {
          clearTimeout(w.timer)
          waiters.delete(w)
          w.resolve(msg.state)
        }
      }
    }
  })
  const opened = new Promise((resolveOpen, rejectOpen) => {
    ws.addEventListener('open', resolveOpen, { once: true })
    ws.addEventListener('error', rejectOpen, { once: true })
  })
  return {
    states,
    opened,
    send(msg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
    },
    waitState(pred, label, timeoutMs = 12000) {
      return new Promise((resolveWait, rejectWait) => {
        const w = { pred, resolve: resolveWait }
        w.timer = setTimeout(() => {
          waiters.delete(w)
          rejectWait(new Error(`timed out waiting for ${label}`))
        }, timeoutMs)
        waiters.add(w)
      })
    },
    close() {
      ws.close()
    },
  }
}

function simulatorCommand() {
  const bin = resolve(root, 'apps/glasses/node_modules/.bin/evenhub-simulator')
  const args = [`http://127.0.0.1:${vitePort}`, '--automation-port', String(automationPort), '--no-aid']
  if (process.platform === 'win32') return { cmd: process.execPath, args: [resolve(root, 'apps/glasses/node_modules/@evenrealities/evenhub-simulator/bin/index.js'), ...args] }
  if (process.platform === 'linux' && existsSync('/usr/bin/xvfb-run') && !process.env.DISPLAY) return { cmd: '/usr/bin/xvfb-run', args: ['-a', bin, ...args] }
  return { cmd: bin, args }
}

async function main() {
  mkdirSync(proofDir, { recursive: true })
  // The proof directory is shared with bench, guided-loop and integration evidence.
  // Replace only the artifacts owned by this simulator run instead of wiping those proofs.
  for (const sc of scenarios) rmSync(resolve(proofDir, sc.name), { recursive: true, force: true })
  for (const owned of ['report.md', 'contact.png', 'menon.gif']) rmSync(resolve(proofDir, owned), { force: true })

  run(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: resolve(root, 'apps/server'),
    env: { ...process.env, CONSULT_DOTENV: 'off', PORT: String(serverPort), STT: 'off', INTEGRATIONS: 'off', MEMORY: 'off', REPLAY: '' },
  })
  await waitHttp(`http://127.0.0.1:${serverPort}/health`)

  run(process.execPath, [resolve(root, 'apps/glasses/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'], {
    cwd: resolve(root, 'apps/glasses'),
    env: { ...process.env, VITE_SERVER_URL: `ws://127.0.0.1:${serverPort}/ws` },
  })
  await waitHttp(`http://127.0.0.1:${vitePort}`)

  const simCmd = simulatorCommand()
  const sim = run(simCmd.cmd, simCmd.args)
  try {
    await waitHttp(`http://127.0.0.1:${automationPort}/api/ping`, 20000)
  } catch (error) {
    throw new Error(`simulator did not start. Install WebKitGTK on Linux (libwebkit2gtk-4.1-0) or run on a desktop OS. ${error instanceof Error ? error.message : error}\n${sim.output.slice(-1200)}`)
  }

  const ws = connectWs()
  await ws.opened
  ws.send({ type: 'hello', role: 'viewer' })
  await sleep(1200) // let the glasses app connect and draw before judging pixels

  const report = []
  let failures = 0
  for (const [index, sc] of scenarios.entries()) {
    const dir = resolve(proofDir, sc.name)
    mkdirSync(dir, { recursive: true })
    const startCount = ws.states.length
    const shots = []
    const take = async (label, file) => {
      await sleep(300)
      const path = resolve(dir, file)
      await screenshot(path)
      shots.push(file)
      report.push(`- ${sc.name}/${file}: ${label}`)
    }
    const row = { scenario: sc.name, pass: true, notes: [] }
    try {
      ws.send({ type: 'reset', patient: sc.patient })
      await ws.waitState(s => s.screen === 'brief' && s.clock, 'brief')
      await take('brief', '01-brief.png')

      // Live mode correctly refuses to start until the patient agrees. The proof patient is invented,
      // but still exercises the same affirmative-consent gate a clinic uses.
      ws.send({ type: 'consent', ok: true })
      await input('click')
      await ws.waitState(s => s.screen === 'listen', 'listening after simulator click')
      await take('listening', '02-listening.png')

      const replayWallStart = Date.now()
      ws.send({ type: 'replay', visit: sc.name, speed })
      if (sc.target) {
        await ws.waitState(s => s.suggestion?.text === sc.target.text, `target ${sc.target.text}`, 25000)
        await take(`${sc.target.verb}: ${sc.target.text}`, '03-suggestion.png')
        await input('down')
        await ws.waitState(s => s.screen === 'basis', 'basis after swipe down', 5000)
        await take('why screen', '04-basis.png')
        await input('click')
        await ws.waitState(s => s.screen === 'listen' && s.suggestion?.text !== sc.target.text, 'suggestion handled', 5000)
      }
      await ws.waitState(s => s.screen === 'close', 'close screen', 30000)
      await take('close visit', `${sc.target ? '05' : '03'}-close.png`)
      await input('click')
      await ws.waitState(s => s.screen === 'sent', 'sent screen', 8000)
      await sleep(700)
      await take('honest delivery state', `${sc.target ? '06' : '04'}-sent.png`)

      const seen = ws.states.slice(startCount).map(x => x.state)
      if (sc.target) {
        const hit = ws.states.slice(startCount).find(x => x.state.suggestion?.text === sc.target.text && x.state.suggestion.verb === sc.target.verb)
        if (!hit) throw new Error('target never appeared in the state stream')
        row.expected = `${sc.target.verb} “${sc.target.text}”`
        row.shown = `${hit.state.suggestion.verb} “${hit.state.suggestion.text}”`
        row.time = `${hit.state.clock || 'clock unavailable'} lens · +${((hit.at - replayWallStart) / 1000).toFixed(1)}s wall`
      } else if (seen.some(s => s.suggestion)) throw new Error(`control false alarm: ${seen.find(s => s.suggestion)?.suggestion?.text}`)
      else {
        row.expected = 'no suggestion'
        row.shown = 'no suggestion'
        row.time = 'full scripted visit'
      }
      row.notes.push(sc.target ? `caught ${sc.target.verb} “${sc.target.text}”` : 'zero suggestions in control')
    } catch (error) {
      row.pass = false
      row.notes.push(error instanceof Error ? error.message : String(error))
      failures++
    }
    row.shots = shots
    sc.result = row
    report.push('')
  }

  const pngsIn = dir => (existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.png')).sort().map(f => resolve(dir, f)) : [])
  const pngs = scenarios.flatMap(sc => pngsIn(resolve(proofDir, sc.name)))
  if (pngs.length) {
    // Contact sheet: ImageMagick montage when available (adds labels), otherwise a
    // zero-dependency pure-JS tile grid so the artifact regenerates everywhere.
    const montage = spawnSync('montage', [...pngs, '-label', '%f', '-tile', '4x', '-geometry', '576x288+8+8', resolve(proofDir, 'contact.png')], { cwd: root })
    if (montage.error || montage.status !== 0) {
      const tiles = pngs.map(f => decodePng(readFileSync(f)))
      if (tiles.length) {
        const tw = tiles[0].width
        const th = tiles[0].height
        const cols = 4
        const pad = 8
        const rows = Math.ceil(tiles.length / cols)
        const sheetW = cols * (tw + pad) + pad
        const sheetH = rows * (th + pad) + pad
        const sheet = Buffer.alloc(sheetW * sheetH * 4)
        for (let i = 0; i < sheetW * sheetH; i++) sheet[i * 4 + 3] = 255
        tiles.forEach((t, n) => {
          const ox = pad + (n % cols) * (tw + pad)
          const oy = pad + Math.floor(n / cols) * (th + pad)
          for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
            const s = (y * tw + x) * 4
            const d = ((oy + y) * sheetW + ox + x) * 4
            sheet[d] = t.data[s]
            sheet[d + 1] = t.data[s + 1]
            sheet[d + 2] = t.data[s + 2]
            sheet[d + 3] = 255
          }
        })
        writeFileSync(resolve(proofDir, 'contact.png'), encodePng(sheetW, sheetH, sheet))
      }
    }
    const menon = pngsIn(resolve(proofDir, 'menon'))
    if (menon.length) {
      const frames = menon.map(f => {
        const { data } = decodePng(readFileSync(f))
        return flattenOverBlack(data)
      })
      const { width, height } = decodePng(readFileSync(menon[0]))
      writeFileSync(resolve(proofDir, 'menon.gif'), encodeGif(width, height, frames, 70))
    }
  }

  let consoleText = ''
  try {
    const raw = JSON.parse(await (await fetch(`http://127.0.0.1:${automationPort}/api/console`)).text())
    const entries = (raw.entries ?? []).filter(e => {
      const msg = String(e.message ?? '')
      return !msg.includes('[EvenAppBridge] EvenHub event') && !msg.includes('[Simulator] Flutter Bridge intercepted') && !msg.includes('audioEvent')
    })
    consoleText = entries.length ? entries.map(e => `${e.level ?? 'log'}: ${e.message}`).join('\n') : 'no warnings, errors or failed fetches captured'
  } catch (error) {
    consoleText = `console unavailable: ${error instanceof Error ? error.message : error}`
  }

  const lines = [
    '# Simulator proof report',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Command: \`npm run proof\` · replay speed ${speed}x · state-driven screenshots after a 300 ms settle`,
    '',
    '| Scenario | Result | Expected | Shown | Time | Evidence |',
    '| --- | --- | --- | --- | --- | --- |',
    ...reportRows(scenarios),
    '',
    '## Screenshots',
    ...report,
    '',
    '## Simulator console',
    '```',
    consoleText.slice(-4000) || '(none captured)',
    '```',
  ]
  writeFileSync(resolve(proofDir, 'report.md'), lines.join('\n'))
  console.log(lines.slice(0, 12).join('\n'))
  console.log(`proof artifacts written to ${proofDir}`)
  ws.close()
  cleanup()
  setTimeout(() => process.exit(failures ? 1 : 0), 700)

  function reportRows(list) {
    return list.map(sc => {
      const row = sc.result
      return `| ${sc.name} | ${row?.pass ? 'pass' : 'FAIL'} | ${row?.expected ?? '—'} | ${row?.shown ?? '—'} | ${row?.time ?? '—'} | ${(row?.notes ?? []).join('; ')} |`
    })
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack : error)
  writeFileSync(resolve(proofDir, 'report.md'), `# Simulator proof report\n\nFAILED before completion: ${error instanceof Error ? error.message : error}\n`)
  cleanup()
  process.exitCode = 1
})
