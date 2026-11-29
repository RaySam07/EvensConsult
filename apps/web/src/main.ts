// Consult Studio: the working dashboard. Speak to Consult in the browser, watch the G2 lens,
// see what was heard, how it was coded, and what one tap wrote.
import '@fontsource/hanken-grotesk/300.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/hanken-grotesk/500.css'
import '@fontsource/oxanium/300.css'
import '@fontsource/oxanium/400.css'
import '@fontsource/doto/700.css'
import './style.css'
import type { ClientMsg, Coded, Delivery, DocKind, DocView, Insight, LensState, LiveInfo, MemoryView, ServerMsg, SpeakerMode, Utterance, VisitOutputs } from '../../../packages/protocol/index'
import { Mic } from './mic'

interface AuditEntry {
  at?: string
  type?: string
  writer?: string
  delivery?: string
  status?: string
  detail?: string
  ok?: boolean
  hash?: string
}

const SCREENS: Record<string, string> = {
  idle: 'Connecting',
  brief: 'Brief',
  listen: 'Listening',
  paused: 'Paused',
  basis: 'Why this note',
  close: 'Close visit',
  sent: 'Sent',
}

const MARK = `<svg width="26" height="13" viewBox="0 0 30 15" aria-hidden="true"><rect x="0.75" y="0.75" width="28.5" height="13.5" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="6" y="6.5" width="12" height="2" fill="#7dff6e"/></svg>`
const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
<header class="bar">
  <div class="brand">${MARK}<b>Consult Studio</b><span>Concept for Even G2</span></div>
  <div class="visit" id="visit"></div>
  <div class="right">
    <span class="engine" id="engine"></span>
    <button class="mic" id="mic" type="button">${MIC}<span id="micText">Mic off</span></button>
  </div>
</header>
<main class="grid">
  <section class="tile dark lens-tile" aria-label="What the doctor sees on the G2 lens">
    <div class="lt-head">
      <div><span class="k">G2 lens · 576 × 288</span><span class="screen" id="screenName"></span></div>
      <span class="vclock" id="vclock">00:00</span>
    </div>
    <div class="glass"><div class="hud" id="hud" aria-live="polite"></div></div>
    <div class="caption">
      <span class="chip"><i class="dot" id="dot"></i><span id="chipText">Microphone off</span></span>
      <p class="line" id="line"></p>
    </div>
    <nav class="controls" id="controls" aria-label="Visit controls"></nav>
    <form class="textline" id="textline"><select id="textwho" aria-label="Speaker for text input"><option value="auto">Auto voice</option><option value="doctor">Doctor</option><option value="patient">Patient</option></select><input id="spoken" autocomplete="off" placeholder="Type a spoken sentence or close command" aria-label="Type a spoken sentence or close command" /><button type="submit">Hear</button></form>
  </section>
  <section class="tile panel understood" id="understood" aria-label="What Consult understood"></section>
  <section class="tile panel transcript" aria-label="Transcript">
    <div class="ph"><h2>Transcript</h2><span class="k" id="tcount"></span></div>
    <div class="tlist" id="tlist"></div>
  </section>
  <section class="tile panel outputs" aria-label="What one tap wrote">
    <div class="ph"><h2>One tap wrote</h2><span class="k">Notion · Calendar · Gmail</span></div>
    <div class="cards" id="outputs"></div>
  </section>
  <section class="tile panel audit" aria-label="Local audit trail">
    <div class="ph"><h2>Local audit trail</h2><span class="k" id="auditStatus">hash-chained metadata · no transcript content</span></div>
    <div class="audit-list" id="audit"></div>
  </section>
</main>
<p class="fine">Codes from the U.S. National Library of Medicine: RxNorm (RxNav) and ICD-10-CM (public domain). Consult suggests what to check and what to rule out; the doctor decides. It never makes a diagnosis. A concept for Even G2, not an official Even Realities product, not for clinical use.</p>`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
let state: LensState = { screen: 'idle', status: 'Connecting…', clock: '', bullets: [] }
let live: LiveInfo = { stt: 'loading', speaker: 'auto', replay: false }
let coded: Coded[] = []
let outputs: VisitOutputs | undefined
let deliveries: Delivery[] = []
let said: Utterance[] = []
let mem: MemoryView | undefined
let leads: Insight[] = []
let docs: DocView[] = []
let docKind: DocKind = 'other'
let docError = ''
let editing: number | undefined
let lastTranscript = ''
let partial = ''
let notice = ''
let patient = ''
let speaking = false
let audit: AuditEntry[] = []
let auditVerification: { valid?: boolean; count?: number } | undefined
let auditRequested = 0
let ws: WebSocket | undefined

function send(m: ClientMsg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
}

const mic = new Mic(pcm => {
  if (ws?.readyState === WebSocket.OPEN && (state.screen === 'listen' || state.screen === 'basis' || state.screen === 'close')) ws.send(pcm)
})

async function loadAudit() {
  const now = Date.now()
  if (now - auditRequested < 1500) return
  auditRequested = now
  try {
    const token = import.meta.env.VITE_CONSULT_TOKEN as string | undefined
    const q = token ? `?token=${encodeURIComponent(token)}` : ''
    const r = await fetch(`http://${location.hostname || 'localhost'}:8787/audit${q}`)
    if (!r.ok) return
    const body = (await r.json()) as { entries?: AuditEntry[]; verification?: { valid?: boolean; count?: number } }
    audit = body.entries ?? []
    auditVerification = body.verification
    renderAudit()
  } catch {
    // Studio remains usable when the API is temporarily unreachable.
  }
}

function connect() {
  const base = `ws://${location.hostname || 'localhost'}:8787/ws`
  const token = import.meta.env.VITE_CONSULT_TOKEN as string | undefined
  ws = new WebSocket(token ? `${base}?token=${encodeURIComponent(token)}` : base)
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
          deliveries = []
          said = []
          leads = []
        }
        state = m.state
        break
      case 'live':
        live = m.info
        break
      case 'hearing':
        speaking = m.speaking
        partial = m.partial ?? (m.speaking ? partial : '')
        if (m.partial) notice = ''
        break
      case 'utterance': {
        const i = said.findIndex(u => u.id !== undefined && u.id === m.utterance.id)
        if (i >= 0) said[i] = m.utterance
        else said.push(m.utterance)
        partial = ''
        break
      }
      case 'transcript':
        said = m.utterances
        break
      case 'memory':
        mem = m.memory
        break
      case 'coded':
        coded = m.items
        break
      case 'outputs':
        outputs = m.outputs
        break
      case 'deliveries':
        deliveries = m.items
        void loadAudit()
        break
      case 'insights':
        leads = m.items
        break
      case 'documents':
        docs = m.items
        break
    }
    render()
  }
}

// ---------- the lens: the same 576 × 288 layout as G2, scaled ----------
function hud(s: LensState): string {
  const head = `<div class="t status l2">${esc(s.status)}${s.screen === 'listen' && s.availability ? ` · ${esc(s.availability.source)}` : ''}</div><div class="t clock l1">${esc(s.clock)}</div>`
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
        <div class="t box" style="top:79%"><span class="x" style="font-size:3.4cqw;opacity:.85">Tap: send all · Double: back · say edits</span></div>`
    case 'sent': {
      const failed = s.sentTitle?.includes('failed')
      return `${head}<div class="t big">${esc(s.sentTitle ?? 'Sending…')}</div>
        <div class="t values" style="left:2.8%;top:38%">${(s.sent ?? []).map(esc).join('\n')}</div>
        <div class="t hint">${failed ? 'Tap next · swipe up to retry' : 'Tap for next patient'}</div>`
    }
    default:
      return `<div class="t status l2">Consult</div><div class="t name" style="top:42%">${esc(s.status || 'Connecting…')}</div>`
  }
}

// ---------- controls: what the ring and the menu do, as buttons ----------
type Btn = { label: string; primary?: boolean; act: () => void }
function controls(): Btn[] {
  const g = (x: ClientMsg) => () => send(x)
  switch (state.screen) {
    case 'brief': {
      const sample = { label: 'Play the sample visit', act: () => send({ type: 'replay', visit: 'menon', speed: 1 }) }
      if (state.consent === 'needed' || state.consent === 'declined') {
        return [
          { label: 'Patient agrees', primary: true, act: g({ type: 'consent', ok: true }) },
          { label: 'Not today', act: g({ type: 'consent', ok: false }) },
          ...(state.consent === 'needed' ? [{ label: 'Patient agreed (verbal)', act: async () => { await ensureMic(); send({ type: 'menu', action: 'verbal-consent' }) } }] : []),
          sample,
        ]
      }
      return [
        { label: 'Start visit', primary: true, act: async () => { await ensureMic(); send({ type: 'menu', action: 'start' }) } },
        sample,
      ]
    }
    case 'listen':
      return [
        ...(state.suggestion ? [{ label: 'Handled', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Why?', act: g({ type: 'gesture', gesture: 'down' }) }] : []),
        ...(state.bullets.length ? [{ label: 'Strike last line', act: g({ type: 'strike' }) }] : []),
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
    notice = 'Allow the microphone to speak to Consult.'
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
  // today's list: open any patient's record before the visit starts
  if (state.screen === 'brief' && live.patients?.length) {
    const pick = document.createElement('select')
    pick.className = 'pick'
    pick.setAttribute('aria-label', 'Patient')
    for (const p of live.patients) {
      const o = document.createElement('option')
      o.value = p.id
      o.textContent = `${p.name} · ${p.reason}`
      o.selected = !!state.brief?.name && p.name === state.brief.name
      pick.append(o)
    }
    pick.onchange = () => send({ type: 'patient', id: pick.value })
    nav.append(pick)
  }
  const seg = document.createElement('div')
  seg.className = 'seg'
  seg.setAttribute('role', 'group')
  seg.setAttribute('aria-label', 'Whose voice the microphone hears')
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
}

// ---------- documents and photos: read into the same facts as speech ----------
const KIND_LABEL: [DocKind, string][] = [
  ['other', 'Let Consult tell'],
  ['lab_report', 'Lab report'],
  ['letter', 'Letter'],
  ['medicine_box', 'Medicine box'],
  ['medicine_list', 'Medicine list'],
  ['clinical_photo', 'Clinical photo (not read)'],
]
const DOC_STATE: Record<DocView['status'], string> = { reading: 'reading…', read: 'read', photo: 'attached', 'other-patient': 'not this patient', off: 'reading off', failed: 'failed' }

function renderDocs(): string {
  const listening = state.screen === 'listen' || state.screen === 'basis' || state.screen === 'paused' || state.screen === 'close'
  const add = listening
    ? `<div class="row docadd">
        <select id="dockind" aria-label="What is it">${KIND_LABEL.map(([k, l]) => `<option value="${k}"${k === docKind ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <label class="btn">Add document or photo<input type="file" id="docfile" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" hidden></label>
      </div>`
    : `<div class="empty">Start the visit to add a lab report, a letter, or a photo of a medicine box.</div>`
  const list = docs
    .map(d => {
      const cost = d.cost ? ` · ${d.cost.estimate ? '~' : ''}$${d.cost.usd.toFixed(3)}` : ''
      return `<div class="row doc ${d.status}"><div>${esc(d.label)}<small>${esc(d.name)}${d.by === 'mock' ? ' · demo reading' : d.model ? ` · read by ${esc(d.model.split('/').pop() ?? d.model)}` : ''}</small>${d.lines.map(l => `<small>${esc(l)}</small>`).join('')}${d.error ? `<small class="err">${esc(d.error)}</small>` : ''}</div><span class="code">${DOC_STATE[d.status]}${cost}</span></div>`
    })
    .join('')
  return `<div class="sec docs"><h3>Documents${docs.length ? ` · ${docs.length}` : ''}</h3>${add}${docError ? `<div class="row doc failed"><small class="err">${esc(docError)}</small></div>` : ''}${list}</div>`
}

async function upload(f: File) {
  docError = ''
  try {
    const r = await fetch(`http://${location.hostname || 'localhost'}:8787/document?name=${encodeURIComponent(f.name)}&kind=${docKind}`, {
      method: 'POST',
      headers: { 'content-type': f.type || 'application/octet-stream' },
      body: f,
    })
    if (!r.ok) docError = (await r.text()) || `Upload failed (${r.status})`
  } catch {
    docError = 'Could not reach the Consult server.'
  }
  render()
}

// ---------- what Consult understood ----------
function renderUnderstood() {
  const symptoms = coded.filter(c => c.system === 'ICD-10-CM')
  const meds = coded.filter(c => c.system === 'RxNorm')
  const g = state.suggestion
  const rows = (items: Coded[], rx = false) =>
    items.length
      ? items.map(c => `<div class="row"><div>${esc(c.text)}<small>${esc(c.name)}</small></div><span class="code${rx ? ' rx' : ''}">${rx ? 'RxNorm ' : ''}${esc(c.code)}</span></div>`).join('')
      : `<div class="empty">Nothing yet.</div>`
  const briefRows = state.screen === 'brief' && state.brief
    ? `<div class="sec"><h3>Brief sources</h3>${state.brief.rows.map(r => `<div class="row"><div>${esc(r[0])} · ${esc(r[1])}</div><span class="code">${esc(r[2] ?? 'Record')}</span></div>`).join('')}</div>`
    : ''
  $('understood').innerHTML = `
    <div class="ph"><h2>Understood</h2><span class="k">${coded.length} coded</span></div>
    ${briefRows}
    <div class="basis${g ? '' : ' none'}">
      ${g
        ? `<b><i>${g.verb === 'Note' ? '▲ Note' : g.verb}</i>${esc(g.text)}</b>
          ${g.basis.heard ? `<span><em>Heard ${esc(g.basis.at ?? '')}</em>${esc(g.basis.heard)}</span>` : ''}
          ${g.basis.record ? `<span><em>Record</em>${esc(g.basis.record)}</span>` : ''}
          ${g.basis.risk ? `<span><em>Why</em>${esc(g.basis.risk)}</span>` : ''}
          ${g.basis.source ? `<span><em>Source</em>${esc(g.basis.source)}</span>` : ''}`
        : `<span>No suggestion on the lens. Consult stays quiet until something matters.</span>`}
    </div>
    ${renderDocs()}
    <div class="sec"><h3>Investigator · ${leads.length ? `${leads.length} lead${leads.length > 1 ? 's' : ''}` : 'listening'}</h3>${
      leads.length
        ? leads
            .map(
              l => `<div class="row lead ${l.state}" title="${esc([l.basis.heard && `Heard ${l.basis.at ?? ''} ${l.basis.heard}`, l.basis.record && `Record: ${l.basis.record}`, l.basis.risk && `Why: ${l.basis.risk}`, l.safetynet && `Safety-net: ${l.safetynet}`, l.basis.source && `Source: ${l.basis.source}`].filter(Boolean).join('\n'))}">
                <div><span class="verb v-${l.verb.toLowerCase()}">${l.verb === 'Note' ? '▲ Note' : l.verb}</span>${esc(l.text)}<small>${esc(l.basis.risk ?? '')}</small>${l.plan ? `<small>Next: ${esc(l.plan)}</small>` : ''}</div>
                <span class="code">${{ showing: 'on lens', waiting: 'next', handled: 'handled', resolved: 'covered' }[l.state]} · ${esc(l.at)}</span>
              </div>`,
            )
            .join('')
        : `<div class="empty">Side effects, allergies, interactions, readings and what to rule out appear here as the visit goes. The lens shows one at a time.</div>`
    }</div>
    <div class="sec"><h3>Findings · ICD-10-CM</h3>${rows(symptoms)}</div>
    <div class="sec"><h3>Medicines · RxNorm</h3>${rows(meds, true)}</div>
    <div class="sec"><h3>Remembered · ${esc(mem?.patient ?? '')}</h3>${
      mem?.visits.length
        ? mem.visits.map(v => `<div class="row"><div>${esc(v.line)}</div><span class="code">${esc(v.date)}</span></div>`).join('')
        : `<div class="empty">No past visits yet.</div>`
    }</div>
    <div class="sec"><h3>Learned from your fixes</h3>${
      mem?.learned.length
        ? mem.learned.map(l => `<div class="row"><div><s>${esc(l.heard)}</s> → ${esc(l.correct)}</div><span class="code">×${l.count}</span></div>`).join('')
        : `<div class="empty">Click any transcript line to fix it. Consult remembers the fix next time.</div>`
    }</div>`
}

/** Show the words Consult corrected by itself or learned, with what was actually heard on hover. */
function marked(u: Utterance) {
  let html = esc(u.text)
  for (const f of u.fixes ?? []) {
    const to = esc(f.to)
    const tip = f.why === 'doctor' ? 'You fixed this' : f.why === 'learned' ? `Learned fix · heard “${f.from}”` : `Sounds like · heard “${f.from}”`
    html = html.replace(to, `<mark title="${esc(tip)}">${to}</mark>`)
  }
  return html
}

// ---------- transcript ----------
function renderTranscript() {
  const list = $('tlist')
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40
  if (editing !== undefined && list.querySelector('.u.edit')) return // don't wipe a line being fixed
  const html =
    said
      .map((u, i) =>
        editing === i
          ? `<div class="u ${u.speaker} edit" data-i="${i}"><span class="who">${u.speaker}<em>${mmss(u.at)}</em></span><div class="fix"><textarea rows="2">${esc(u.text)}</textarea><div class="fixbar"><button type="button" data-save>Save fix</button><button type="button" data-flip>Said by ${u.speaker === 'doctor' ? 'patient' : 'doctor'}</button><button type="button" data-cancel>Cancel</button></div></div></div>`
          : `<div class="u ${u.speaker}" data-i="${i}" tabindex="0" title="Click to fix this line"><span class="who">${u.speaker}<em>${mmss(u.at)}</em></span><p>${marked(u)}</p></div>`,
      )
      .join('') +
    (partial ? `<div class="u partial"><span class="who">hearing</span><p>${esc(partial)}</p></div>` : '') +
    (!said.length && !partial ? `<div class="empty">Start the visit and speak, or play the sample visit. Every sentence lands here as it is heard.</div>` : '')
  $('tcount').textContent = said.length ? `${said.length} lines` : ''
  if (html === lastTranscript) return // the lens clock ticks every second; the transcript only redraws when it changes
  lastTranscript = html
  list.innerHTML = html
  if (atEnd) list.scrollTop = list.scrollHeight
}

// ---------- what one tap wrote ----------
type OutputCard = { id: Delivery['id']; label: string; apps: string; status?: Delivery['status']; detail?: string; url?: string }

function outputCards(): OutputCard[] {
  if (deliveries.length) return deliveries
  return (state.close ?? []).map(c => ({ id: c.id, label: c.label, apps: c.app }))
}

function outputContent(o: VisitOutputs, id: Delivery['id']) {
  if (id === 'note') {
    return `<h4>${esc(o.note.title)}</h4>
      <pre><b>S</b>  ${esc(o.note.soap.s)}
<b>O</b>  ${esc(o.note.soap.o)}
<b>A</b>  ${esc(o.note.soap.a)}
<b>P</b>  ${esc(o.note.soap.p)}</pre>
      <p class="codes">${o.note.codes.map(esc).join('<br>')}</p>`
  }
  if (id === 'followup') return `<h4>${esc(o.followup?.title ?? 'No follow-up said')}</h4><p>${esc(o.followup?.when ?? '')}</p>`
  if (id === 'letter') return `<h4>${esc(o.letter?.subject ?? 'No letter')}</h4><pre>${esc(o.letter?.body ?? '')}</pre>`
  return `<h4>${esc(o.orders.length ? o.orders.join(', ') : 'No orders said')}</h4><p>Orders the doctor said out loud.</p>`
}

function renderOutputs() {
  const box = $('outputs')
  const cards = outputCards()
  if (!cards.length) {
    box.innerHTML = `<article class="card wait"><span class="k">Outputs</span><p>The delivery list appears when the visit closes.</p></article>`
    return
  }
  box.innerHTML = cards
    .map(d => {
      const status = d.status ? ` · ${esc(d.status)}` : outputs?.preview ? ' · preview' : ''
      const writer = outputs?.writer === 'claude' ? ' · Claude rewrite' : outputs ? ' · deterministic' : ''
      const extra = `${d.detail ? `<p>${esc(d.detail)}</p>` : ''}${d.url ? `<p>${esc(d.url)}</p>` : ''}`
      if (!outputs) return `<article class="card wait"><span class="k">${esc(d.label)} · ${esc(d.apps)}</span><p>Written when the visit closes.</p></article>`
      return `<article class="card"><span class="k">${esc(d.label)} · ${esc(d.apps)}${status}${writer}</span>${outputContent(outputs, d.id)}${extra}</article>`
    })
    .join('')
}

function renderAudit() {
  const box = $('audit')
  $('auditStatus').textContent = auditVerification?.valid === false ? 'chain invalid · inspect locally' : auditVerification?.count ? `verified · ${auditVerification.count} events · no transcript content` : 'hash-chained metadata · no transcript content'
  if (!audit.length) {
    box.innerHTML = `<div class="empty">No local audit events yet. Consent, writer provenance, approval, corrections, retries and delivery metadata appear here.</div>`
    return
  }
  box.innerHTML = audit
    .slice(-8)
    .reverse()
    .map(e => {
      const what = [e.type, e.delivery, e.status ?? (e.ok === undefined ? '' : e.ok ? 'ok' : 'declined'), e.writer].filter(Boolean).join(' · ')
      const detail = [e.detail, e.hash ? `chain …${e.hash.slice(-8)}` : ''].filter(Boolean).join(' · ')
      const at = e.at ? new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''
      return `<div class="row audit-row"><div>${esc(what)}<small>${esc(detail)}</small></div><span class="code">${esc(at)}</span></div>`
    })
    .join('')
}

// ---------- the live line under the lens ----------
function renderCaption() {
  const listening = state.screen === 'listen' || state.screen === 'basis' || state.screen === 'close'
  $('dot').classList.toggle('live', mic.on && listening)
  const who = live.speaker === 'auto' ? 'both voices' : live.speaker
  $('chipText').textContent = !mic.on ? 'Microphone off' : !listening ? 'Microphone ready' : speaking ? `Hearing · ${who}` : `Listening · ${who}`
  const last = said.at(-1)
  const line = $('line')
  if (notice) line.innerHTML = `<i>${esc(notice)}</i>`
  else if (partial) line.innerHTML = `<i>${esc(partial)}</i>`
  else if (last) line.innerHTML = `<span class="who">${last.speaker}</span>${esc(last.text)}`
  else line.textContent = state.screen === 'brief' ? 'Start the visit, then speak. Consult turns what is said into the doctor’s lens.' : ''
}

function render() {
  $('screenName').textContent = SCREENS[state.screen] ?? ''
  $('vclock').textContent = state.clock || '00:00'
  if (state.brief?.name) patient = state.brief.name
  $('visit').textContent = state.screen === 'idle' ? '' : patient || mem?.patient || 'Visit in progress'
  $('hud').innerHTML = hud(state)
  $('engine').textContent =
    live.stt === 'ready' ? `Whisper large-v3-turbo · ${live.device === 'cuda' ? 'GPU' : 'this computer'} · no audio kept` : live.stt === 'loading' ? 'Loading Whisper…' : 'Speech-to-text off'
  $('engine').classList.toggle('ok', live.stt === 'ready')
  renderControls()
  renderUnderstood()
  renderTranscript()
  renderOutputs()
  renderAudit()
  renderCaption()
  const m = $('mic')
  m.classList.toggle('on', mic.on)
  $('micText').textContent = mic.on ? 'Mic on' : 'Mic off'
  m.setAttribute('aria-pressed', String(mic.on))
}

// ---------- fixing a line: words or speaker ----------
// the documents controls are redrawn with the panel, so listen once on the panel itself
$('understood').addEventListener('change', e => {
  const t = e.target as HTMLInputElement | HTMLSelectElement
  if (t.id === 'dockind') docKind = t.value as DocKind
  if (t.id === 'docfile') {
    const f = (t as HTMLInputElement).files?.[0]
    if (f) void upload(f)
  }
})

$('tlist').addEventListener('click', e => {
  const t = e.target as HTMLElement
  const row = t.closest<HTMLElement>('.u[data-i]')
  if (!row) return
  const i = Number(row.dataset.i)
  const u = said[i]
  if (t.closest('[data-save]')) {
    const text = row.querySelector('textarea')!.value
    editing = undefined
    send({ type: 'correct', index: u.id ?? i, text })
  } else if (t.closest('[data-flip]')) {
    editing = undefined
    send({ type: 'correct', index: u.id ?? i, speaker: u.speaker === 'doctor' ? 'patient' : 'doctor' })
  } else if (t.closest('[data-cancel]')) editing = undefined
  else if (editing === undefined) editing = i
  else return
  renderTranscript()
  row.ownerDocument.querySelector<HTMLTextAreaElement>('.u.edit textarea')?.focus()
})

$('textline').addEventListener('submit', event => {
  event.preventDefault()
  const input = $('spoken') as HTMLInputElement
  const text = input.value.trim()
  if (!text) return
  const who = ($('textwho') as HTMLSelectElement).value
  send({ type: 'hear', text, ...(who === 'auto' ? {} : { speaker: who as 'doctor' | 'patient' }) })
  input.value = ''
  input.focus()
})

$('mic').onclick = async () => {
  if (mic.on) mic.stop()
  else await ensureMic()
  render()
}
window.addEventListener('keydown', e => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault()
    send({ type: 'gesture', gesture: 'tap' })
  }
})

render()
connect()
void loadAudit()
setInterval(() => void loadAudit(), 5000)
