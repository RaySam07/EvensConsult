#!/usr/bin/env node
// Verifies that the zero-key browser guided loop reaches the honest demo sent state.
// Maintainers can run it with npm run demo:check; it is not required for the core product.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outFile = join(root, 'docs/proof/guided-loop.json')
const screenshotFile = join(root, 'docs/proof/guided-loop-sent.png')
const demoUrl = process.env.TRY_URL ?? 'http://127.0.0.1:5176/try?guided=1'
const chromeCandidates = [
  process.env.CHROME_PATH,
  '/opt/.devin/chrome/chrome/linux-156.0.8078.47/chrome-linux64/chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const chrome = chromeCandidates.find(existsSync)
if (!chrome) throw new Error('Chrome/Chromium not found; set CHROME_PATH')
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function reachable(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1200) })).ok } catch { return false }
}
let siteProcess
if (!(await reachable(demoUrl))) {
  if (process.env.TRY_URL) throw new Error(`TRY_URL ${demoUrl} is not reachable; start that server before demo:check`)
  if (!existsSync(join(root, 'apps/site/dist/try.html'))) throw new Error('apps/site/dist/try.html is missing; run npm run build before demo:check')
  siteProcess = spawn(process.execPath, [join(root, 'apps/site/node_modules/vite/bin/vite.js'), 'preview', '--port', '5176', '--host', '127.0.0.1'], { cwd: join(root, 'apps/site'), stdio: 'ignore' })
  const started = Date.now()
  while (!(await reachable(demoUrl))) {
    if (Date.now() - started > 12000) throw new Error(`Timed out waiting for ${demoUrl}`)
    await sleep(250)
  }
}
const port = 29400 + (process.pid % 500)
const profile = mkdtempSync(join(tmpdir(), 'guided-loop-chrome-'))
const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1365,850', 'about:blank'], { stdio: 'ignore' })
async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) return page
    } catch {}
    await sleep(150)
  }
  throw new Error('Timed out waiting for Chrome CDP')
}
const page = await target()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
let nextId = 0
const pending = new Map()
const networkRequests = []
ws.onmessage = event => {
  const msg = JSON.parse(event.data)
  if (msg.method === 'Network.requestWillBeSent') networkRequests.push(msg.params?.request?.url ?? '')
  if (!msg.id || !pending.has(msg.id)) return
  const [done, fail] = pending.get(msg.id)
  pending.delete(msg.id)
  msg.error ? fail(new Error(msg.error.message)) : done(msg.result)
}
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++nextId
  pending.set(id, [res, rej])
  ws.send(JSON.stringify({ id, method, params }))
})
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.exception?.value ?? result.exceptionDetails.text
    throw new Error(detail ?? 'Runtime.evaluate failed')
  }
  return result.result?.value
}
let result
const started = Date.now()
try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Page.navigate', { url: demoUrl })
  let snap = {}
  let lastEvalError
  while (Date.now() - started < 60000) {
    try {
      snap = await evaluate(`({screen:window.__consultState?.screen,text:document.body?.innerText ?? ''})`) ?? {}
    } catch (error) {
      // Chrome can evaluate after navigation starts but before the new document is ready.
      lastEvalError = error instanceof Error ? error.message : String(error)
      if (!/execution context|inspected target|frame|navigat/i.test(lastEvalError)) throw error
      snap = {}
    }
    if (snap.screen === 'sent') break
    await sleep(500)
  }
  const text = snap.text ?? ''
  if (snap.screen === 'sent') {
    await evaluate(`document.querySelector('#lens')?.scrollIntoView({block:'center'})`)
    await sleep(250)
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    if (shot.data) writeFileSync(screenshotFile, Buffer.from(shot.data, 'base64'))
  }
  const restart = snap.screen === 'sent'
    ? await evaluate(`(async () => {
      const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
      const button = document.querySelector('#guided')
      const status = document.querySelector('#guided-status')
      const waitFor = async (predicate, timeout = 5000) => {
        const started = Date.now()
        while (!predicate()) {
          if (Date.now() - started > timeout) return false
          await sleep(100)
        }
        return true
      }
      button.click()
      const secondStarted = await waitFor(() => button.textContent === 'Stop guided loop' && window.__consultState?.screen === 'listen')
      button.click()
      const stopReturnedControl = await waitFor(() => button.textContent === 'Play guided loop')
      button.click()
      const thirdStarted = await waitFor(() => button.textContent === 'Stop guided loop' && window.__consultState?.screen === 'listen')
      button.click()
      const stoppedAgain = await waitFor(() => button.textContent === 'Play guided loop')
      return {
        secondStarted,
        stopReturnedControl,
        thirdStarted,
        stoppedAgain,
        visibleStatus: status?.textContent ?? '',
        finalScreen: window.__consultState?.screen ?? '',
      }
    })()`)
    : { secondStarted: false, stopReturnedControl: false, thirdStarted: false, stoppedAgain: false, visibleStatus: '', finalScreen: '' }
  const httpRequests = networkRequests.filter(u => /^https?:\/\//.test(u))
  const localRequests = httpRequests.filter(u => {
    try { return new URL(u).hostname === '127.0.0.1' || new URL(u).hostname === 'localhost' || new URL(u).hostname === '[::1]' } catch { return false }
  })
  const externalRequests = [...new Set(httpRequests.filter(u => !localRequests.includes(u)))]
  result = {
    generatedAt: new Date().toISOString(),
    screenshot: 'docs/proof/guided-loop-sent.png',
    url: demoUrl,
    serving: process.env.TRY_URL ? 'caller-supplied TRY_URL' : 'production vite preview',
    result: snap.screen === 'sent' ? 'pass' : 'fail',
    elapsedMs: Date.now() - started,
    evaluationError: snap.screen === 'sent' ? undefined : lastEvalError,
    checks: {
      reachedSent: snap.screen === 'sent',
      exactFollowupVisible: text.includes('Wednesday 10:30 am'),
      honestDemoBoundaryVisible: /Delivery state[\s\S]*demo/.test(text) || text.includes('Demo · nothing sent'),
      guidedLoopCanRestartAfterStop: restart.secondStarted && restart.stopReturnedControl && restart.thirdStarted && restart.stoppedAgain,
      guidedLoopStatusVisible: restart.visibleStatus.includes('Guided loop'),
      zeroExternalNetworkRequests: externalRequests.length === 0,
    },
    network: {
      localRequestCount: localRequests.length,
      externalRequests,
    },
    restartChecks: restart,
  }
  if (!Object.values(result.checks).every(Boolean)) result.result = 'fail'
  mkdirSync(join(root, 'docs/proof'), { recursive: true })
  writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n')
  console.log(`guided loop ${result.result} in ${result.elapsedMs}ms`)
  if (result.result !== 'pass') process.exitCode = 1
} finally {
  try { ws.close() } catch {}
  if (process.platform === 'win32') {
    // Chrome spawns helper processes that hold profile locks; kill the whole tree
    // and wait for the exit before removing the profile directory.
    const { spawnSync } = await import('node:child_process')
    if (browser.pid) spawnSync('taskkill', ['/pid', String(browser.pid), '/T', '/F'], { stdio: 'ignore' })
    if (siteProcess?.pid) spawnSync('taskkill', ['/pid', String(siteProcess.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    browser.kill('SIGTERM')
    siteProcess?.kill('SIGTERM')
  }
  await Promise.allSettled([
    browser.exitCode == null ? new Promise(r => browser.once('exit', r)) : null,
    siteProcess && siteProcess.exitCode == null ? new Promise(r => siteProcess.once('exit', r)) : null,
    sleep(1500),
  ])
  rmSync(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
}
