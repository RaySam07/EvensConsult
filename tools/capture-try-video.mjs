#!/usr/bin/env node
// Captures a captioned, zero-key /try walkthrough with the browser's own CDP screenshots.
// This is a maintainer media tool; it is not needed to run the product or the proof harness.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = join(root, 'docs/media')
const frameDir = join(tmpdir(), `consult-video-frames-${process.pid}`)
mkdirSync(outDir, { recursive: true })
mkdirSync(frameDir, { recursive: true })

const chromeCandidates = [
  process.env.CHROME_PATH,
  '/opt/.devin/chrome/chrome/linux-156.0.8078.47/chrome-linux64/chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/MicrosoftEdge/Application/msedge.exe',
  'C:/Program Files/MicrosoftEdge/Application/msedge.exe',
].filter(Boolean)
const chrome = chromeCandidates.find(existsSync)
if (!chrome) throw new Error('Chrome/Chromium not found; set CHROME_PATH')

const port = 29300 + (process.pid % 500)
const profile = join(tmpdir(), `consult-video-chrome-${process.pid}`)
const demoUrl = process.env.TRY_URL ?? 'http://127.0.0.1:5175/try'
const output = join(outDir, 'even-consult-try-demo.mp4')

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1200) })
    return r.ok
  } catch { return false }
}

let siteProcess
if (!(await reachable(demoUrl))) {
  siteProcess = spawn(process.execPath, [join(root, 'apps/site/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5175', '--strictPort'], { cwd: join(root, 'apps/site'), stdio: 'ignore' })
  const started = Date.now()
  while (!(await reachable(demoUrl))) {
    if (Date.now() - started > 12000) throw new Error(`Timed out waiting for ${demoUrl}`)
    await sleep(250)
  }
}

const browser = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1365,850', '--force-device-scale-factor=1', 'about:blank',
], { stdio: 'ignore' })

async function cleanup() {
  if (process.platform === 'win32') {
    // Chrome spawns helper processes that hold profile locks; kill the whole tree
    // and wait for the exit before removing the profile directory.
    const { spawnSync } = await import('node:child_process')
    if (browser.pid) spawnSync('taskkill', ['/pid', String(browser.pid), '/T', '/F'], { stdio: 'ignore' })
    if (siteProcess?.pid) spawnSync('taskkill', ['/pid', String(siteProcess.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try { browser.kill('SIGTERM') } catch {}
    try { siteProcess?.kill('SIGTERM') } catch {}
  }
  await Promise.allSettled([
    browser.exitCode == null ? new Promise(r => browser.once('exit', r)) : null,
    siteProcess && siteProcess.exitCode == null ? new Promise(r => siteProcess.once('exit', r)) : null,
    sleep(1500),
  ])
  rmSync(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
  rmSync(frameDir, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
}
process.on('SIGINT', async () => { await cleanup(); process.exit(130) })
process.on('SIGTERM', async () => { await cleanup(); process.exit(143) })

async function cdpTarget() {
  const started = Date.now()
  for (;;) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) return page
    } catch {}
    if (Date.now() - started > 6000) throw new Error('Timed out waiting for headless Chrome CDP')
    await sleep(150)
  }
}

const target = await cdpTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })

let nextId = 0
const pending = new Map()
ws.onmessage = event => {
  const msg = JSON.parse(event.data)
  if (!msg.id || !pending.has(msg.id)) return
  const { resolve: done, reject: fail } = pending.get(msg.id)
  pending.delete(msg.id)
  if (msg.error) fail(new Error(msg.error.message))
  else done(msg.result)
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text ?? 'Runtime.evaluate failed')
  return result.result?.value
}

let recording = true
let frame = 0
let captureStarted = 0
let captureStopped = 0
async function captureLoop() {
  captureStarted = Date.now()
  while (recording) {
    const started = Date.now()
    try {
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 })
      if (shot.data) writeFileSync(join(frameDir, `frame-${String(++frame).padStart(4, '0')}.jpg`), Buffer.from(shot.data, 'base64'))
    } catch {}
    const elapsed = Date.now() - started
    await sleep(Math.max(20, 180 - elapsed))
  }
  captureStopped = Date.now()
}


async function waitFor(expression, timeoutMs, label) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await evaluate(expression)) return
    await sleep(150)
  }
  throw new Error(`Timed out waiting for ${label}`)
}

async function caption(text, ms) {
  await evaluate(`window.__consultCaption && (window.__consultCaption(${JSON.stringify(text)}), true)`)
  await sleep(ms)
}
async function click(selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)})?.click()`)
}
async function clickMenu(match) {
  await evaluate(`[...document.querySelectorAll('#menu button')].find(b=>b.textContent.toLowerCase().includes(${JSON.stringify(String(match).toLowerCase())}))?.click()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 850, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: demoUrl })
  await sleep(2200)
  await evaluate(`(() => {
    const style = document.createElement('style')
    style.textContent = \`
      .try-shell{grid-template-columns:minmax(760px,1fr) 370px!important}
      .transcript-panel{display:none!important}
      .try-stage{min-width:0}
      #consult-video-caption{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;max-width:min(920px,calc(100vw - 48px));padding:.72rem 1.05rem;border:1px solid rgba(108,255,183,.55);border-radius:999px;background:rgba(2,7,5,.91);color:#edf8f1;font:800 17px/1.25 Inter,system-ui,sans-serif;text-align:center;box-shadow:0 18px 60px rgba(0,0,0,.55);backdrop-filter:blur(10px)}\`
    document.head.append(style)
    const el = document.createElement('div')
    el.id = 'consult-video-caption'
    document.body.append(el)
    window.__consultCaption = text => { el.textContent = text }
  })()`)

  const capture = captureLoop()
  await caption('Invented patient. Zero keys. The real session engine and lens layout.', 3200)
  await evaluate(`document.querySelector('input[name="speed"][value="3"]')?.click()`)
  await sleep(500)
  await caption('The brief is already on the lens before the patient sits down.', 3400)
  await click('[data-gesture="tap"]')
  await caption('One tap starts the visit. Speech becomes short, reviewable bullets.', 6900)
  await caption('When a medicine risk matters, one quiet Note appears — never a diagnosis.', 1000)
  await waitFor(`window.__consultState?.suggestion?.id?.startsWith('lab-inr')`, 16000, 'the warfarin/NSAID Note')
  await sleep(350)
  await click('[data-gesture="down"]')
  await waitFor(`window.__consultState?.screen === 'basis'`, 2500, 'the basis screen')
  await caption('Swipe down: what was heard, which record fact mattered, why, and the source.', 4300)
  await click('[data-gesture="up"]')
  await caption('The doctor stays in control: inspect it, dismiss it, or keep listening.', 2600)
  await clickMenu('end')
  await caption('End the visit. The exact outputs are previewed before anything leaves.', 4300)
  await evaluate(`document.querySelector('#voice-command').value='add CBC'; document.querySelector('#close-command').requestSubmit()`)
  await caption('Short gated voice edits update the preview without becoming transcript facts.', 4300)
  await click('[data-gesture="tap"]')
  await caption('One tap closes the visit. Zero-key delivery is honestly labelled demo.', 5200)
  await caption('Same engine. Same lens. Browser, simulator and glasses.', 3600)
  recording = false
  await capture

  if (frame < 20) throw new Error(`Too few frames captured: ${frame}`)
  const seconds = Math.max(1, (captureStopped - captureStarted) / 1000)
  const fps = Math.max(3, Math.min(8, frame / seconds)).toFixed(2)
  const ffmpeg = spawn('ffmpeg', [
    '-y', '-framerate', fps, '-i', join(frameDir, 'frame-%04d.jpg'),
    '-vf', 'scale=1364:-2,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-movflags', '+faststart', output,
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let err = ''
  ffmpeg.stderr.on('data', d => { err += d })
  const code = await new Promise(r => ffmpeg.on('close', r))
  if (code !== 0) throw new Error(`ffmpeg failed: ${err.slice(-1000)}`)
  console.log(`captured ${frame} frames in ${seconds.toFixed(1)}s`)
  console.log(output)
} finally {
  recording = false
  try { ws.close() } catch {}
  await cleanup()
}
