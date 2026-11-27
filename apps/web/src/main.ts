// Consult Studio: speak to Consult in the browser and watch G2's lens over a real consultation room.
import './style.css'
import type { ClientMsg, Coded, LensState, LiveInfo, ServerMsg, SpeakerMode, Utterance, VisitOutputs } from '../../../packages/protocol/index'
import { Mic } from './mic'

const PHOTO_VISIT = 'https://images.unsplash.com/photo-1750853764006-ea07a889f823?auto=format&fit=crop&w=2400&q=80'
const PHOTO_CLOSED = 'https://images.unsplash.com/photo-1758691462071-757bca955439?auto=format&fit=crop&w=2400&q=80'

const HEADLINES: Record<string, [string, string]> = {
  idle: ['Connecting to Consult.', 'One moment.'],
  brief: ['Before they sit down.', 'Three lines, then eyes up.'],
  listen: ['Look at the patient.', 'Not the screen.'],
  paused: ['Paused.', 'Nothing is heard.'],
  basis: ['Every note shows its reason.', 'What was heard, and the source.'],
  close: ['One tap closes the visit.', 'Four apps, no typing.'],
  sent: ['Closed in one tap.', 'Next patient in a breath.'],
}

const MARK = `<svg width="28" height="14" viewBox="0 0 30 15" aria-hidden="true"><rect x="0.75" y="0.75" width="28.5" height="13.5" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="6" y="6.5" width="12" height="2" fill="currentColor"/></svg>`
const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`
const PLUS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>`
const MINUS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M4 12h16"/></svg>`

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
<div class="scene">
  <img class="photo" id="photoVisit" src="${PHOTO_VISIT}" alt="A patient seated across the desk, seen from the doctor's chair">
  <img class="photo hidden" id="photoClosed" src="${PHOTO_CLOSED}" alt="A doctor's hand resting on a patient's arm">
  <div class="warm"></div><div class="shade"></div>
  <header class="top">
    <div>
      <div class="brand">${MARK}<span>Consult</span><small>Studio · concept for Even G2</small></div>
      <h1 id="headline"></h1>
    </div>
    <div class="squares">
      <button class="sq" id="mic" type="button" aria-label="Turn the microphone on">${MIC}</button>
      <button class="sq" id="more" type="button" aria-label="Show what Consult understood" aria-expanded="false">${PLUS}</button>
    </div>
  </header>
  <section class="hud" id="hud" aria-label="What the doctor sees on the G2 lens" aria-live="polite"></section>
  <section class="caption">
    <div class="chip"><span class="dot" id="dot"></span><span id="chipText">Microphone off</span></div>
    <p class="line" id="line"></p>
  </section>
  <nav class="controls" id="controls" aria-label="Visit controls"></nav>
  <aside class="drawer" id="drawer" aria-label="What Consult understood"></aside>
  <section class="outputs" id="outputs" aria-label="What one tap wrote"></section>
</div>`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
let state: LensState = { screen: 'idle', status: 'Connecting…', clock: '', bullets: [] }
let live: LiveInfo = { stt: 'loading', speaker: 'auto', replay: false }
let coded: Coded[] = []
let outputs: VisitOutputs | undefined
let lastFinal: Utterance | undefined
let partial = ''
let speaking = false
let ws: WebSocket | undefined

function send(m: ClientMsg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
}

const mic = new Mic(pcm => {
  if (ws?.readyState === WebSocket.OPEN && (state.screen === 'listen' || state.screen === 'basis')) ws.send(pcm)
})

function connect() {
  ws = new WebSocket(`ws://${location.hostname || 'localhost'}:8787/ws`)
  ws.binaryType = 'arraybuffer'
  ws.onopen = () => send({ type: 'hello', role: 'studio' })
  ws.onclose = () => {
    state = { screen: 'idle', status: 'Reconnecting…', clock: '', bullets: [] }
    render()
    setTimeout(connect, 1200)
  }
  ws.onmessage = e => {
    const m = JSON.parse(String(e.data)) as ServerMsg
    switch (m.type) {
      case 'state':
        if (m.state.screen === 'brief' && state.screen !== 'brief') {
          coded = []
          outputs = undefined
          lastFinal = undefined
        }
        state = m.state
        break
      case 'live':
        live = m.info
        break
      case 'hearing':
        speaking = m.speaking
        partial = m.partial ?? (m.speaking ? partial : '')
        break
      case 'utterance':
        lastFinal = m.utterance
        partial = ''
        break
      case 'coded':
        coded = m.items
        break
      case 'outputs':
        outputs = m.outputs
        break
    }
    render()
  }
}

// ---------- the lens ----------
function hud(s: LensState): string {
  const head = `<div class="t status l2">${esc(s.status)}</div><div class="t clock l1">${esc(s.clock)}</div>`
  const bullets = (dim = false) => {
    const shown = s.bullets.slice(-3)
    const lv = dim ? [1, 1, 1] : shown.length === 3 ? [2, 3, 4] : shown.length === 2 ? [3, 4] : [4]
    return shown.map((b, i) => `<div class="t b l${lv[i]}" style="top:${18 + i * 14}%">${esc(b.text)}</div>`).join('')
  }
  switch (s.screen) {
    case 'brief':
      return `${head}<div class="t name">${esc(s.brief?.name ?? '')}</div>
        <div class="t labels">${(s.brief?.rows ?? []).map(r => esc(r[0])).join('\n')}</div>
        <div class="t values">${(s.brief?.rows ?? []).map(r => esc(r[1])).join('\n')}</div>
        <div class="t hint">Tap to start the visit</div>`
    case 'listen': {
      const g = s.suggestion
      const box = g
        ? `<div class="t box${g.verb === 'Note' ? ' note' : ''}"><span class="v">${g.verb === 'Note' ? '▲ Note' : g.verb}</span><span class="x">${esc(g.text)}</span></div>`
        : ''
      return head + bullets() + box
    }
    case 'paused':
      return head + bullets(true)
    case 'basis': {
      const b = s.suggestion?.basis ?? {}
      const rows: [string, string][] = []
      if (b.heard) rows.push([`Heard ${b.at ?? ''}`, b.heard])
      if (b.record) rows.push(['Record', b.record])
      if (b.risk) rows.push(['Why', b.risk])
      if (b.source) rows.push(['Source', b.source])
      return `${head}<div class="t labels" style="top:17%">${rows.map(r => esc(r[0])).join('\n')}</div>
        <div class="t values" style="top:17%">${rows.map(r => esc(r[1])).join('\n')}</div>
        <div class="t hint">Tap: handled · Double tap: back</div>`
    }
    case 'close':
      return `${head}<div class="t labels" style="top:17%;opacity:1">${(s.close ?? []).map(c => '▶ ' + esc(c.label)).join('\n')}</div>
        <div class="t values" style="left:62%;top:17%;opacity:.6">${(s.close ?? []).map(c => esc(c.app)).join('\n')}</div>
        <div class="t box" style="top:79%"><span class="x" style="font-size:3.4cqw;opacity:.85">Tap: send all · Double tap: back</span></div>`
    case 'sent':
      return `${head}<div class="t big">${(s.sent ?? []).length} of ${(s.sent ?? []).length} sent</div>
        <div class="t values" style="left:2.8%;top:38%">${(s.sent ?? []).map(esc).join('\n')}</div>
        <div class="t hint">Tap: next patient</div>`
    default:
      return `<div class="t status l2">Consult</div><div class="t name" style="top:42%">${esc(s.status || 'Connecting…')}</div>`
  }
}

// ---------- controls ----------
type Btn = { label: string; primary?: boolean; act: () => void }
function controls(): Btn[] {
  const g = (x: ClientMsg) => () => send(x)
  switch (state.screen) {
    case 'brief':
      return [
        { label: 'Start visit', primary: true, act: async () => { await ensureMic(); send({ type: 'menu', action: 'start' }) } },
        { label: 'Play the sample visit', act: () => send({ type: 'replay', visit: 'menon', speed: 1 }) },
      ]
    case 'listen':
      return [
        ...(state.suggestion ? [{ label: 'Handled', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Why?', act: g({ type: 'gesture', gesture: 'down' }) }] : []),
        { label: 'Pause', act: g({ type: 'menu', action: 'pause' }) },
        { label: 'End visit', act: g({ type: 'menu', action: 'end' }) },
      ]
    case 'basis':
      return [{ label: 'Handled', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Back', act: g({ type: 'gesture', gesture: 'double' }) }]
    case 'paused':
      return [{ label: 'Resume', primary: true, act: g({ type: 'menu', action: 'pause' }) }, { label: 'End visit', act: g({ type: 'menu', action: 'end' }) }]
    case 'close':
      return [{ label: 'Send all', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Back', act: g({ type: 'gesture', gesture: 'double' }) }]
    case 'sent':
      return [{ label: 'Next patient', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }]
    default:
      return []
  }
}

async function ensureMic() {
  if (mic.on) return
  try {
    await mic.start()
  } catch {
    lastFinal = undefined
    partial = 'Allow the microphone to speak to Consult.'
  }
  render()
}

function renderControls() {
  const nav = $('controls')
  nav.replaceChildren()
  for (const b of controls()) {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = `btn${b.primary ? ' primary' : ''}`
    el.textContent = b.label
    el.onclick = () => b.act()
    nav.append(el)
  }
  const seg = document.createElement('div')
  seg.className = 'seg'
  seg.setAttribute('role', 'group')
  seg.setAttribute('aria-label', 'Who is speaking')
  const lbl = document.createElement('span')
  lbl.className = 'lbl'
  lbl.textContent = 'Voice'
  seg.append(lbl)
  for (const [mode, label] of [['patient', 'Patient'], ['doctor', 'Doctor'], ['auto', 'Both']] as [SpeakerMode, string][]) {
    const el = document.createElement('button')
    el.type = 'button'
    el.textContent = label
    el.setAttribute('aria-pressed', String(live.speaker === mode))
    el.onclick = () => send({ type: 'speaker', mode })
    seg.append(el)
  }
  nav.append(seg)
  const eng = document.createElement('span')
  eng.className = 'engine'
  eng.textContent = live.stt === 'ready' ? `Whisper large-v3-turbo · on this ${live.device === 'cuda' ? 'GPU' : 'computer'} · no audio kept` : live.stt === 'loading' ? 'Loading Whisper…' : 'Speech-to-text off'
  nav.append(eng)
}

// ---------- drawer ----------
function renderDrawer() {
  const symptoms = coded.filter(c => c.system === 'ICD-10-CM')
  const meds = coded.filter(c => c.system === 'RxNorm')
  const g = state.suggestion
  const rows = (items: Coded[], rx = false) =>
    items.length
      ? items.map(c => `<div class="row"><div>${esc(c.text)}<small>${esc(c.name)}</small></div><span class="code${rx ? ' rx' : ''}">${rx ? 'RxNorm ' : ''}${esc(c.code)}</span></div>`).join('')
      : `<div class="empty">Nothing yet.</div>`
  $('drawer').innerHTML = `
    <h2>What Consult understood</h2>
    ${g ? `<div class="sec"><h3>On the lens now</h3><div class="basis"><b>${g.verb === 'Note' ? '▲ Note' : g.verb}: ${esc(g.text)}</b>
      ${g.basis.heard ? `<span>Heard ${esc(g.basis.at ?? '')}: ${esc(g.basis.heard)}</span>` : ''}
      ${g.basis.record ? `<span>Record: ${esc(g.basis.record)}</span>` : ''}
      ${g.basis.risk ? `<span>Why: ${esc(g.basis.risk)}</span>` : ''}
      ${g.basis.source ? `<span>Source: ${esc(g.basis.source)}</span>` : ''}</div></div>` : ''}
    <div class="sec"><h3>Findings · ICD-10-CM</h3>${rows(symptoms)}</div>
    <div class="sec"><h3>Medicines · RxNorm</h3>${rows(meds, true)}</div>
    <p class="fine">Codes from the U.S. National Library of Medicine: RxNorm (RxNav) and ICD-10-CM (public domain). Consult suggests; the doctor decides. Never a diagnosis. Concept for Even G2, not an official Even Realities product, not for clinical use. Photos: Unsplash.</p>`
}

// ---------- outputs ----------
function renderOutputs() {
  const box = $('outputs')
  const show = state.screen === 'sent' && !!outputs
  box.classList.toggle('show', show)
  $('photoClosed').classList.toggle('hidden', !show)
  $('photoVisit').classList.toggle('hidden', show)
  if (!show || !outputs) return box.replaceChildren()
  const o = outputs
  box.innerHTML = `
    <article class="card"><span class="k">Google Docs · visit note</span><h4>${esc(o.note.title)}</h4>
      <pre>S  ${esc(o.note.soap.s)}\nO  ${esc(o.note.soap.o)}\nA  ${esc(o.note.soap.a)}\nP  ${esc(o.note.soap.p)}</pre>
      <p class="codes">${o.note.codes.map(esc).join('<br>')}</p></article>
    <article class="card"><span class="k">Google Calendar · follow-up</span><h4>${esc(o.followup ? o.followup.title : 'No follow-up said')}</h4><p>${esc(o.followup?.when ?? '')}</p></article>
    <article class="card"><span class="k">Gmail · to ${esc(o.letter?.to ?? '')}</span><h4>${esc(o.letter?.subject ?? '')}</h4><pre>${esc(o.letter?.body ?? '')}</pre></article>
    <article class="card"><span class="k">Slack · #nurse-station</span><h4>${esc(o.orders.length ? o.orders.join(', ') : 'No orders said')}</h4><p>Orders the doctor said out loud, sent the moment the visit closed.</p></article>`
}

// ---------- caption ----------
function renderCaption() {
  const listening = state.screen === 'listen' || state.screen === 'basis'
  $('dot').classList.toggle('live', mic.on && listening)
  $('chipText').textContent = !mic.on ? 'Microphone off' : !listening ? 'Microphone ready' : speaking ? `Hearing · ${live.speaker === 'auto' ? 'both voices' : live.speaker}` : `Listening · ${live.speaker === 'auto' ? 'both voices' : live.speaker}`
  const line = $('line')
  if (partial) line.innerHTML = `<i>${esc(partial)}</i>`
  else if (lastFinal) line.innerHTML = `<span class="who">${lastFinal.speaker}</span>${esc(lastFinal.text)}`
  else line.textContent = state.screen === 'brief' ? 'Start the visit, then speak. Consult turns what you say into the doctor’s lens.' : ''
}

function render() {
  const [a, b] = HEADLINES[state.screen] ?? HEADLINES.idle
  $('headline').innerHTML = `${esc(a)}<span>${esc(b)}</span>`
  $('hud').innerHTML = hud(state)
  $('hud').style.opacity = state.screen === 'sent' ? '0' : '1'
  renderControls()
  renderDrawer()
  renderOutputs()
  renderCaption()
  const m = $('mic')
  m.classList.toggle('on', mic.on)
  m.setAttribute('aria-label', mic.on ? 'Turn the microphone off' : 'Turn the microphone on')
}

$('mic').onclick = async () => {
  if (mic.on) mic.stop()
  else await ensureMic()
  render()
}
$('more').onclick = () => {
  const open = $('drawer').classList.toggle('open')
  $('more').innerHTML = open ? MINUS : PLUS
  $('more').setAttribute('aria-expanded', String(open))
}
window.addEventListener('keydown', e => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault()
    send({ type: 'gesture', gesture: 'tap' })
  }
})

render()
connect()
