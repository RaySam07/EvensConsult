// Consult Studio: the working dashboard. Speak to Consult in the browser, watch the G2 lens,
// see what was heard, how it was coded, and what one tap wrote.
import '@fontsource/hanken-grotesk/300.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/hanken-grotesk/500.css'
import '@fontsource/oxanium/300.css'
import '@fontsource/oxanium/400.css'
import '@fontsource/doto/700.css'
import './style.css'
import type { CaseLine, CaseLink, ClientMsg, Coded, CueState, Delivery, DocKind, DocView, Insight, LensState, LiveInfo, LiveLink, MemoryView, ReportFile, ReportsView, ServerMsg, SpeakerMode, Utterance, VisitOutputs } from '../../../packages/protocol/index'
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
const EVEN = `<svg class="er" viewBox="0 0 18 14" width="20" height="15.5" aria-hidden="true"><path fill="currentColor" d="M6.1 0H17.3V2.8H6.1V0Z"/><path fill="currentColor" fill-rule="evenodd" d="M3.3 0H.5V14h2.8v-2.8h2.8V14h11.2v-2.8H6.1V8.4h11.2V5.6H6.1V2.8H3.3V0Zm0 8.4h2.8V5.6H3.3v2.8Z"/></svg>`
const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

const app = document.querySelector<HTMLDivElement>('#app')!

// Recording view: for filming beside the G2 simulator. The simulator shows the lens, so the studio shows the person,
// their report, the words as they are spoken and the reasoning, large and without the dashboard around them.
function recordingView(on: boolean) {
  document.body.classList.toggle('rec', on)
  const b = document.getElementById('viewbtn')
  if (b) {
    b.setAttribute('aria-pressed', String(on))
    b.textContent = on ? 'Full studio' : 'Recording view'
  }
  try {
    localStorage.setItem('consult.rec', on ? '1' : '0')
  } catch {
    // private window: the view simply is not remembered
  }
}
const recAtStart = (() => {
  if (new URLSearchParams(location.search).has('record')) return true
  try {
    return localStorage.getItem('consult.rec') === '1'
  } catch {
    return false
  }
})()
app.innerHTML = `
<header class="bar">
  <div class="brand" aria-label="Even Realities × Consult">${EVEN}<b>Even Realities</b><i>×</i>${MARK}<b>Consult</b></div>
  <div class="visit" id="visit"></div>
  <div class="right">
    <span class="engine" id="engine"></span>
    <button class="viewbtn" id="viewbtn" type="button" aria-pressed="false">Recording view</button>
    <button class="mic" id="mic" type="button">${MIC}<span id="micText">Mic off</span></button>
  </div>
</header>
<nav class="flow" id="flow" aria-label="How a visit moves through the apps"></nav>
<main class="grid">
  <div class="col src">
    <section class="tile panel patient" id="patient" aria-label="The patient's record"></section>
    <section class="tile panel reports" id="reports" aria-label="The patient's reports"></section>
  </div>
  <div class="col mid">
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
    <div class="ask" id="ask" hidden aria-live="polite"></div>
    <nav class="controls" id="controls" aria-label="Visit controls"></nav>
    <form class="textline" id="textline"><select id="textwho" aria-label="Speaker for text input"><option value="auto">Auto voice</option><option value="doctor">Doctor</option><option value="patient">Patient</option></select><input id="spoken" autocomplete="off" placeholder="Type a spoken sentence or close command" aria-label="Type a spoken sentence or close command" /><button type="submit">Hear</button></form>
  </section>
  <section class="tile panel transcript" aria-label="Transcript">
    <div class="ph"><h2>Transcript</h2><span class="k" id="tcount"></span></div>
    <div class="tlist" id="tlist"></div>
  </section>
  </div>
  <div class="col why">
    <section class="tile panel reasoning" id="reasoning" aria-label="Reasoning behind the lens"></section>
    <section class="tile panel understood" id="understood" aria-label="What Consult understood"></section>
  </div>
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
recordingView(recAtStart)
document.getElementById('viewbtn')!.addEventListener('click', () => recordingView(!document.body.classList.contains('rec')))

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
let state: LensState = { screen: 'idle', status: 'Connecting…', clock: '', bullets: [] }
let live: LiveInfo = { stt: 'loading', speaker: 'auto', replay: false }
let coded: Coded[] = []
/** What DeepSeek heard in the patient's words: every symptom, its timing and triggers, as the history would say it. */
let heard: { text: string; at: number }[] = []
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
let reports: ReportsView | undefined
let reportPick: string | undefined
let reportNote = ''
type RosterPatient = { id: string; name: string; reason: string; age?: number; slot?: string; medicines?: string[]; allergies?: string[]; walkIn?: boolean }
let roster: RosterPatient[] = []
type Health = { integrations?: Record<string, string> }
/** Who reads and reasons: Claude when the server runs on Claude, else DeepSeek. */
const AI = () => (health?.integrations?.ai ?? (reports?.insight?.model?.startsWith('claude') ? 'Claude' : 'DeepSeek'))
let health: Health | undefined
let pickerKey = ''
let lastDoctorMs: number | undefined
let doctorAsk = ''

const API = ((import.meta.env.VITE_SERVER_URL as string | undefined) || `http://${location.hostname || 'localhost'}:8787`).replace(/\/+$/, '')
const tokenQ = (sep: '?' | '&') => {
  const token = import.meta.env.VITE_CONSULT_TOKEN as string | undefined
  return token ? `${sep}token=${encodeURIComponent(token)}` : ''
}
/** The scripted visit for each invented patient, so the sample button plays the one on the brief. */
const SAMPLE: Record<string, string> = { menon: 'menon', patel: 'allergy', nasser: 'redflag', chen: 'missing', ali: 'control', okafor: 'okafor' }

function send(m: ClientMsg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
}

// While the doctor's voice plays, the microphone is held back: its own voice is never heard as the patient.
let doctorTalking = false
function playDoctor(b64: string, mime = 'audio/wav') {
  const a = new Audio(`data:${mime};base64,${b64}`)
  doctorTalking = true
  const done = () => setTimeout(() => (doctorTalking = false), 250)
  a.onended = done
  a.onerror = done
  void a.play().catch(done)
}

const mic = new Mic(pcm => {
  if (doctorTalking) return
  if (ws?.readyState === WebSocket.OPEN && (state.screen === 'listen' || state.screen === 'basis' || state.screen === 'close')) ws.send(pcm)
})

async function loadAudit() {
  const now = Date.now()
  if (now - auditRequested < 1500) return
  auditRequested = now
  try {
    const token = import.meta.env.VITE_CONSULT_TOKEN as string | undefined
    const q = token ? `?token=${encodeURIComponent(token)}` : ''
    const r = await fetch(`${API}/audit${q}`)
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
  const base = `${API.replace(/^http/, 'ws')}/ws`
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
          heard = []
          doctorAsk = ''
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
      case 'findings':
        heard = m.items
        renderUnderstood()
        break
      case 'outputs':
        outputs = m.outputs
        break
      case 'deliveries':
        deliveries = m.items
        void loadAudit()
        break
      case 'reports':
        if (m.reports.patient !== reports?.patient) reportPick = undefined
        reports = m.reports
        break
      case 'say':
        lastDoctorMs = m.ms
        doctorAsk = m.text
        if (m.audio) playDoctor(m.audio, m.audioMime)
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
/** The visit's note as a clean PDF, opened in a new tab. */
const pdfNote: Btn = { label: 'PDF note', act: () => void window.open(`${API}/note.pdf${tokenQ('?')}`, '_blank') }

function controls(): Btn[] {
  const g = (x: ClientMsg) => () => send(x)
  switch (state.screen) {
    case 'brief': {
      const visit = SAMPLE[reports?.patient ?? ''] ?? 'menon'
      const sample = { label: 'Play the sample visit', act: () => send({ type: 'replay', visit, speed: 1 }) }
      if (state.consent === 'needed' || state.consent === 'declined') {
        return [
          { label: 'Patient agrees', primary: true, act: g({ type: 'consent', ok: true }) },
          { label: 'Not today', act: g({ type: 'consent', ok: false }) },
          ...(state.consent === 'needed' ? [{ label: 'Patient agreed (verbal)', act: async () => { await ensureMic(); send({ type: 'menu', action: 'verbal-consent' }) } }] : []),
          doctorSwitch(),
          sample,
        ]
      }
      return [
        { label: 'Start visit', primary: true, act: async () => { await ensureMic(); send({ type: 'menu', action: 'start' }) } },
        doctorSwitch(),
        sample,
      ]
    }
    case 'listen':
      return [
        ...(state.suggestion ? [{ label: 'Handled', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Why?', act: g({ type: 'gesture', gesture: 'down' }) }] : []),
        ...(state.bullets.length ? [{ label: 'Strike last line', act: g({ type: 'strike' }) }] : []),
        { label: 'Pause', act: g({ type: 'menu', action: 'pause' }) },
        { label: 'End visit', act: g({ type: 'menu', action: 'end' }) },
        doctorSwitch(),
      ]
    case 'basis':
      return [{ label: 'Handled', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, { label: 'Back', act: g({ type: 'gesture', gesture: 'double' }) }]
    case 'paused':
      return [{ label: 'Resume', primary: true, act: g({ type: 'menu', action: 'pause' }) }, { label: 'End visit', act: g({ type: 'menu', action: 'end' }) }]
    case 'close':
      return [{ label: 'Send all', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, pdfNote, { label: 'Back', act: g({ type: 'gesture', gesture: 'double' }) }]
    case 'sent':
      return [{ label: 'Next patient', primary: true, act: g({ type: 'gesture', gesture: 'tap' }) }, pdfNote]
    default:
      return []
  }
}

/** Test mode: you speak as the patient; a doctor's questions appear as text; Consult listens to both. */
function doctorSwitch(): Btn {
  return {
    label: live.doctorBot ? (live.voice === 'elevenlabs' ? 'Doctor is talking to you' : 'Doctor questions on') : live.voice === 'elevenlabs' ? 'Talk to the doctor' : 'Doctor asks by text',
    primary: false,
    act: () => send({ type: 'doctorbot', on: !live.doctorBot }),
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

async function uploadDocument(f: File) {
  docError = ''
  try {
    const r = await fetch(`${API}/document?name=${encodeURIComponent(f.name)}&kind=${docKind}${tokenQ('&')}`, {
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
    <div class="sec"><h3>Heard · ${AI()}</h3>${
      heard.length
        ? heard.map(h => `<div class="row"><div>${esc(h.text)}</div><span class="code">${mmss(h.at)}</span></div>`).join('')
        : `<div class="empty">Every symptom the patient describes, with its timing and triggers, lands here as it is said.</div>`
    }</div>
    <div class="sec"><h3>Coded · ICD-10-CM</h3>${rows(symptoms)}</div>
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
          : `<div class="u ${u.speaker}" data-i="${i}" data-at="${mmss(u.at)}" tabindex="0" title="Click to fix this line"><span class="who">${u.speaker}<em>${mmss(u.at)}</em></span><p>${marked(u)}${cueTags(u)}</p>${u.took?.length ? `<div class="took">${u.took.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>`,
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
      <p class="codes">${o.note.codes.map(esc).join('<br>')}</p>
      ${o.note.trail?.length ? `<div class="trail"><span class="k">How Consult reached this</span>${o.note.trail.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}`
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
  const lastLink = reports?.case?.live?.at(-1)
  const speed = [lastLink ? `link ${(lastLink.ms / 1000).toFixed(1)} s` : '', live.doctorBot && lastDoctorMs ? `question ${(lastDoctorMs / 1000).toFixed(1)} s` : ''].filter(Boolean).join(' · ')
  $('chipText').textContent = (!mic.on ? 'Microphone off' : !listening ? 'Microphone ready' : speaking ? `Hearing · ${who}` : `Listening · ${who}`) + (speed ? ` · ${speed}` : '')
  const ask = $('ask')
  const showAsk = !!live.doctorBot && listening && !!doctorAsk
  ask.hidden = !showAsk
  if (showAsk && ask.dataset.text !== doctorAsk) {
    ask.dataset.text = doctorAsk
    ask.innerHTML = `<span class="k">Doctor asks</span><p>${esc(doctorAsk)}</p>`
  }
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
  renderPicker()
  renderFlow()
  renderPatient()
  renderReasoning()
  $('hud').innerHTML = hud(state)
  $('engine').textContent =
    live.stt === 'ready' ? `Whisper large-v3-turbo · ${live.device === 'cuda' ? 'GPU' : 'this computer'} · no audio kept` : live.stt === 'loading' ? 'Loading Whisper…' : 'Speech-to-text off'
  $('engine').classList.toggle('ok', live.stt === 'ready')
  renderControls()
  renderUnderstood()
  renderTranscript()
  renderOutputs()
  renderReports()
  renderAudit()
  renderCaption()
  const m = $('mic')
  m.classList.toggle('on', mic.on)
  $('micText').textContent = mic.on ? 'Mic on' : 'Mic off'
  m.setAttribute('aria-pressed', String(mic.on))
}

// ---------- reports: what the patient sent, and DeepSeek's reading of it ----------
const LIKELY: Record<string, string> = { likely: 'Likely', possible: 'Possible', 'rule out': 'Rule out' }
const STATUS: Record<ReportFile['status'], string> = { reading: 'Reading…', read: 'Read', 'scan-only': 'Scan image only', failed: 'Could not read' }
const FROM: Record<ReportFile['from'], string> = { telegram: 'Telegram', studio: 'Uploaded', demo: 'Demo' }
const READER: Record<string, string> = { deepseek: 'read by AI', text: 'read from the text', fixture: 'demo data, not read by AI' }
const unit = (u = '') => u.replace(/x10\^?(\d+)/i, (_, n: string) => `×10${[...n].map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')}`).replace(/umol/, 'µmol').replace(/m2$/, 'm²')
const day = (iso?: string) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')

function fileThumb(f: ReportFile) {
  return f.mime.startsWith('image/')
    ? `<img src="${API}/reports/file?id=${encodeURIComponent(f.id)}${tokenQ('&')}" alt="" loading="lazy" />`
    : `<span class="doc-ic">${f.mime === 'application/pdf' ? 'PDF' : 'TXT'}</span>`
}

function fileDetail(f: ReportFile | undefined) {
  if (!f) return `<div class="empty">Nothing yet. Reports appear here the moment they arrive.</div>`
  const head = `<div class="rv-head"><b>${esc(f.title)}</b><span class="k">${esc([day(f.date), f.readBy ? (f.readBy === 'deepseek' ? `read by ${AI()}` : READER[f.readBy]) : STATUS[f.status]].filter(Boolean).join(' · '))}</span></div>`
  const warn = f.nameMatches === false ? `<p class="rwarn">The name on this report, ${esc(f.nameOnReport ?? '')}, is not the booked patient. It is left out of the reading.</p>` : ''
  if (f.status === 'reading') return `${head}<div class="thinking"><i></i>Reading the page…</div>`
  if (f.status === 'failed') return `${head}<p class="rwarn">${esc(f.error ?? 'Could not read this file.')}</p>`
  if (f.status === 'scan-only') return `${head}<p class="rnote">This is the scan itself, with no written report. Consult does not interpret scan images: send the radiologist's report.</p>`
  const off = f.values.filter(isOff)
  const who = [f.ageOnReport ? `Age ${f.ageOnReport}` : '', f.sexOnReport === 'M' ? 'Male' : f.sexOnReport === 'F' ? 'Female' : ''].filter(Boolean).join(' · ')
  // At a glance: how many values, how many out of range, and those values as one strip.
  const glance = f.values.length
    ? `<div class="glance"><div class="gl-count"><b>${off.length}</b><span>out of range · ${f.values.length} values read</span></div>${
        off.length ? `<div class="gl-off">${off.map(v => `<span class="offc" data-num="${esc(v.value)}">${esc(shortName(v.name))} <b>${esc(v.value)}</b><i>${arrow(v)}</i></span>`).join('')}</div>` : `<div class="gl-off"><span class="allok">Everything printed is within range</span></div>`
      }</div>`
    : ''
  const groups = new Map<string, ReportFile['values']>()
  for (const v of f.values) {
    const g = v.panel || groupOf(v.name)
    groups.set(g, [...(groups.get(g) ?? []), v])
  }
  const panel = ([name, vs]: [string, ReportFile['values']]) => {
    const bad = vs.filter(isOff).length
    // a section with a flag shows the flagged rows; the rest wait one click away
    const fold = bad && vs.length > 4
    const rows = fold
      ? `${vs.filter(isOff).map(valueRow).join('')}<details class="inrange"><summary>${vs.length - bad} more in range</summary>${vs.filter(v => !isOff(v)).map(valueRow).join('')}</details>`
      : vs.map(valueRow).join('')
    return `<details class="sect"${bad || groups.size === 1 ? ' open' : ''}><summary><b>${esc(name)}</b><span>${bad ? `${bad} of ${vs.length} out of range` : `all ${vs.length} in range`}</span></summary>${rows}</details>`
  }
  return `${head}${who ? `<p class="who">${esc(who)} · as printed</p>` : ''}${warn}
    ${f.impression ? `<blockquote data-imaging>${esc(f.impression)}</blockquote>` : ''}
    ${glance}
    ${f.values.length ? `<div class="panels">${[...groups].map(panel).join('')}</div>` : ''}`
}

const isOff = (v: ReportFile['values'][number]) => !!v.flag && v.flag !== 'normal'
const arrow = (v: ReportFile['values'][number]) => (v.flag === 'high' ? '↑' : v.flag === 'low' ? '↓' : v.flag === 'critical' ? '!!' : '')
const shortName = (n: string) => (n.length <= 18 ? n : `${n.slice(0, 17).replace(/\s+\S*$/, '')}…`)

/** Where a report printed no section headings, values still sit with their neighbours. */
const GROUPS: [RegExp, string][] = [
  [/\b(ha?emoglobin|hb|hgb|ha?ematocrit|hct|pcv|rbc|red (blood )?cells?|mcv|mch|mchc|rdw|platelets?|plt|mpv|wbc|wcc|white (blood )?cells?( count)?|neutrophils?|lymphocytes?|monocytes?|eosinophils?|basophils?|reticulocytes?)\b/i, 'Blood count'],
  [/\b(sodium|na|potassium|k|chloride|bicarbonate|urea|bun|creatinine|creat|e?gfr|uric acid|urate)\b/i, 'Kidney and salts'],
  [/\b(alt|ast|alp|alkaline phosphatase|ggt|gamma|bilirubin|albumin|total protein|globulin|sgot|sgpt)\b/i, 'Liver'],
  [/\b(cholesterol|ldl|hdl|vldl|triglycerides?|non-hdl)\b/i, 'Lipids'],
  [/\b(glucose|hba1c|glycated|insulin|sugar)\b/i, 'Sugar'],
  [/\b(tsh|t3|t4|ft3|ft4|thyroxine|thyroid)\b/i, 'Thyroid'],
  [/\b(calcium|ca|phosphate|phosphorus|magnesium|vitamin d|25-?oh|pth|parathyroid)\b/i, 'Bone'],
  [/\b(ferritin|iron|transferrin|tibc|b12|cobalamin|folate|folic acid|vitamin)\b/i, 'Iron and vitamins'],
  [/\b(crp|c-reactive|esr|sedimentation)\b/i, 'Inflammation'],
]
const groupOf = (name: string) => GROUPS.find(([re]) => re.test(name))?.[1] ?? 'Other results'

/** The printed range as numbers: "13.0-17.0", "<5", ">60". */
function rangeOf(r?: string): { lo?: number; hi?: number } | undefined {
  const s = (r ?? '').replace(/,/g, '').replace(/[–—]/g, '-').trim()
  let m = s.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/)
  if (m) return Number(m[2]) > Number(m[1]) ? { lo: Number(m[1]), hi: Number(m[2]) } : undefined
  m = s.match(/^(?:<|≤|<=|up to)\s*(\d+(?:\.\d+)?)/i)
  if (m) return { hi: Number(m[1]) }
  m = s.match(/^(?:>|≥|>=)\s*(\d+(?:\.\d+)?)/)
  if (m) return { lo: Number(m[1]) }
}

/** A small bar: the shaded band is the printed range, the dot is this value. */
function rangeBar(v: ReportFile['values'][number]) {
  const x = Number(v.value.replace(/,/g, ''))
  const r = rangeOf(v.range)
  if (!r || !Number.isFinite(x)) return `<span class="rb none"></span>`
  let min: number, max: number, a: number, b: number
  if (r.lo !== undefined && r.hi !== undefined) {
    const span = r.hi - r.lo
    ;[min, max, a, b] = [r.lo - span * 0.6, r.hi + span * 0.6, r.lo, r.hi]
  } else if (r.hi !== undefined) [min, max, a, b] = [0, r.hi * 1.8, 0, r.hi]
  else [min, max, a, b] = [0, r.lo! * 2.2, r.lo!, r.lo! * 2.2]
  const at = (n: number) => Math.max(0, Math.min(100, ((n - min) / (max - min)) * 100))
  const past = x < min || x > max
  return `<span class="rb"><i class="zone" style="left:${at(a).toFixed(1)}%;width:${(at(b) - at(a)).toFixed(1)}%"></i><i class="dot${past ? ' past' : ''}" style="left:${Math.max(3, Math.min(97, at(x))).toFixed(1)}%"></i></span>`
}

function valueRow(v: ReportFile['values'][number]) {
  const meta = [unit(v.unit), v.range].filter(Boolean).join(' · ')
  return `<div class="vr${isOff(v) ? ' off' : ''}" data-num="${esc(v.value)}"><span class="vn">${esc(v.name)}${meta ? `<small>${esc(meta)}</small>` : ''}</span><span class="vv">${esc(v.value)}${isOff(v) ? `<i>${v.flag === 'high' ? 'H' : v.flag === 'low' ? 'L' : '!!'}</i>` : ''}</span>${rangeBar(v)}</div>`
}

// ---------- the header picker: one patient at a time, switched from the brief ----------
function renderPicker() {
  const box = $('visit')
  const id = reports?.patient
  const locked = state.screen !== 'brief'
  const key = JSON.stringify([roster.map(p => p.id), id, locked, state.screen === 'idle', patient])
  if (key === pickerKey) return
  pickerKey = key
  if (!roster.length || state.screen === 'idle' || !id) {
    box.textContent = state.screen === 'idle' ? '' : patient || 'Visit in progress'
    return
  }
  box.innerHTML = `<label class="picker"><span class="k">Patient</span><select id="rpatient" aria-label="Patient"${locked ? ' disabled title="Switch patients from the brief"' : ''}>${roster
    .map(p => `<option value="${esc(p.id)}"${p.id === id ? ' selected' : ''}>${esc(p.name)}${p.slot && !p.walkIn && p.slot !== p.reason ? ` · ${esc(p.slot)}` : ''} · ${esc(p.reason)}</option>`)
    .join('')}</select></label>`
}

// ---------- the flow: which apps a visit moves through, and which are live ----------
let lastFlow = ''
function renderFlow() {
  const i = health?.integrations ?? {}
  const on = (v?: string) => v === 'connected' || v === 'configured' || v === 'listening'
  const listening = state.screen === 'listen' || state.screen === 'basis' || state.screen === 'paused'
  const closing = state.screen === 'close' || state.screen === 'sent'
  const steps = [
    { app: 'Telegram', what: 'Patient sends reports', live: on(i.telegram), note: on(i.telegram) ? 'Bot listening' : 'Not linked · studio upload', now: state.screen === 'brief' },
    { app: AI() === 'Claude' ? 'Claude · Anthropic' : 'DeepSeek · OpenRouter', what: 'Reads and reasons', live: on(i.deepseek), note: reports?.thinking ? 'Reasoning now…' : on(i.deepseek) ? 'Connected' : 'Rules only', now: state.screen === 'brief' || !!reports?.thinking },
    { app: 'Even G2', what: 'Brief · cues · one tap', live: true, note: SCREENS[state.screen] ?? '', now: listening },
    { app: 'Claude', what: 'Words the note', live: on(i.claude), note: on(i.claude) ? 'Connected' : 'Template wording', now: closing },
    { app: 'Notion', what: 'Case file', live: on(i.notion), note: on(i.notion) ? 'Connected' : 'Preview', now: closing },
    { app: 'Gmail · Calendar', what: 'Letter · follow-up', live: on(i.google), note: on(i.google) ? 'Connected' : 'Preview', now: closing },
  ]
  const html = steps
    .map(st => `<div class="step${st.live ? ' live' : ''}${st.now ? ' now' : ''}"><b><i></i>${esc(st.app)}</b><span>${esc(st.what)}</span><small>${esc(st.note)}</small></div>`)
    .join('<span class="arrow" aria-hidden="true"></span>')
  if (html === lastFlow) return
  lastFlow = html
  $('flow').innerHTML = html
}

async function loadHealth() {
  try {
    const r = await fetch(`${API}/health${tokenQ('?')}`)
    if (r.ok) health = (await r.json()) as Health
    renderFlow()
  } catch {
    // The flow strip shows previews until the server answers.
  }
  setTimeout(() => void loadHealth(), 15000)
}

// ---------- the record: what is known before anyone speaks ----------
let lastPatient = ''
function renderPatient() {
  rosterFollows(reports?.patient)
  const p = roster.find(x => x.id === reports?.patient)
  const last = mem?.visits?.[0]
  const list = (items: string[] | undefined, none: string) => (items?.length ? items.map(m => `<div class="row"><div>${esc(m)}</div></div>`).join('') : `<div class="empty">${none}</div>`)
  // A walk-in has no record: the report they brought says their age and sex.
  const printed = reports?.files.find(f => f.ageOnReport || f.sexOnReport)
  const age = p?.age || printed?.ageOnReport
  const sexOf = (x?: string) => (x === 'M' ? 'Male' : x === 'F' ? 'Female' : '')
  // someone who walked in has no record yet: their report says their age and sex
  const sex = sexOf((p as { sex?: string } | undefined)?.sex) || sexOf(printed?.sexOnReport)
  const html = !p
    ? `<div class="ph"><h2>Patient</h2></div><div class="empty">Loading the day's list…</div>`
    : `<div class="ph"><h2>${esc(p.name)}</h2><span class="k">${esc([age ? `Age ${age}` : '', sex, p.walkIn ? '' : p.slot ?? ''].filter(Boolean).join(' · '))}</span></div>
      <p class="reason">${esc(p.walkIn ? 'No booking. Add their report and Consult reads it for the doctor.' : p.reason)}</p>
      <div class="sec"><h3>Medicines</h3>${list(p.medicines, 'None recorded.')}</div>
      <div class="sec"><h3>Allergies</h3>${list(p.allergies, 'None recorded.')}</div>
      ${last ? `<div class="sec"><h3>Last visit</h3><div class="row"><div>${esc(last.line)}</div><span class="code">${esc(last.date)}</span></div></div>` : ''}`
  if (html === lastPatient) return
  lastPatient = html
  $('patient').innerHTML = html
}

// ---------- the reasoning: every possibility tied to the report values, record and words it rests on ----------
// Report chips carry just the value (the source is on hover); record and spoken chips say where they came from.
const chip = (l: CaseLink) =>
  `<span class="ev ${l.kind}" data-ev="${esc(l.text)}" data-src="${esc(l.source)}" title="${esc(l.source)}" tabindex="0">${l.kind === 'report' ? '' : `<em>${esc(l.kind === 'said' ? l.source.replace('Patient ', 'Said ') : 'Record')}</em>`}${esc(l.kind === 'report' ? l.text.replace(/ high$/, ' ↑').replace(/ low$/, ' ↓') : l.text)}</span>`

function caseLine(l: CaseLine) {
  return `<div class="poss${l.heard ? ' heard' : ''}"><span class="lk ${l.likelihood.replace(' ', '-')}">${LIKELY[l.likelihood]}</span><div>
    <b>${esc(l.condition)}</b>${l.heard ? `<span class="hd">Heard in the visit</span>` : ''}
    <p>${esc(l.why)}</p>
    ${l.links.length ? `<div class="evs">${l.links.map(chip).join('')}</div>` : ''}
    ${l.ask ? `<small>Ask · ${esc(l.ask)}</small>` : ''}${l.check ? `<small>Check · ${esc(l.check)}</small>` : ''}
  </div></div>`
}

const CUE_STATE: Record<CueState['state'], string> = { waiting: 'Listening', heard: 'Heard', asked: 'Asked' }
function cueRow(c: CueState) {
  const said = c.quote ? `“${esc(c.quote.replace(/[.?!]+$/, ''))}” · ${mmss(c.at ?? 0)}` : `If they say ${esc(c.words.slice(0, 2).join(' or '))}`
  return `<div class="cue ${c.state}"><i title="${CUE_STATE[c.state]}"></i><div><b>${esc(c.verb)} · ${esc(c.text)}<span>${CUE_STATE[c.state]}</span></b><small>${said}${c.tests ? ` · bears on ${esc(c.tests)}` : ''}</small></div></div>`
}

let lastReasoning = ''
function renderReasoning() {
  const r = reports
  const i = r?.insight
  const who = !i ? (r?.ai === 'deepseek' ? AI() : 'Rules only') : i.by === 'deepseek' ? `${AI()} · ${(i.model ?? '').replace(/^deepseek\//, '')}` : 'Rules only'
  const thinking = r?.thinking ? `<div class="thinking"><i></i>${AI()} is reasoning over ${r.files.length === 1 ? 'the report' : `${r.files.length} reports`}…</div>` : ''
  const liveLinks = r?.case?.live ?? []
  const liveHtml = liveLinks.length ? `<div class="sec"><h3>Live · tied to what was just said</h3>${[...liveLinks].reverse().map(liveRow).join('')}</div>` : ''
  let body: string
  if (!r) body = `<div class="empty">Waiting for the Consult server.</div>`
  else if (!i) body = liveHtml + (thinking || `<div class="empty">${r.files.length ? 'The reasoning appears once a report is read.' : 'No reports for this patient. The safety rules and DeepSeek still listen; reports give it values to tie what is said to.'}</div>`)
  else {
    const lines = r.case?.lines ?? i.possibilities.map(p => ({ ...p, links: [], heard: 0 }))
    const cues = r.case?.cues ?? i.cues.map(c => ({ id: c.id, verb: c.verb, text: c.text, words: c.words, tests: c.tests, state: 'waiting' as const }))
    const heard = cues.filter(c => c.state !== 'waiting').length
    body = `
      <div class="ri-lens"><span class="k">On the brief</span><b>${esc(i.headline)}</b></div>
      ${liveHtml}
      ${thinking}
      ${r.error ? `<p class="rwarn">${AI()}: ${esc(r.error)}. Showing the plain reading.</p>` : ''}
      ${lines.length ? `<div class="sec"><h3>Possibilities · each tied to its evidence</h3>${lines.map(caseLine).join('')}</div>` : ''}
      ${!lines.length && i.findings.length ? `<div class="sec"><h3>Out of range</h3>${i.findings.map(f => `<div class="row"><div>${esc(f)}</div></div>`).join('')}</div>` : ''}
      ${cues.length ? `<div class="sec"><h3>Listening for · ${heard} of ${cues.length} heard</h3>${cues.map(cueRow).join('')}</div>` : ''}
      ${i.outlook ? `<div class="sec"><h3>In words for the patient</h3><p class="outlook">${esc(i.outlook)}</p></div>` : ''}
      ${i.links.length ? `<details class="more"><summary>Notes on the record</summary>${i.links.map(l => `<p>${esc(l)}</p>`).join('')}</details>` : ''}
      ${i.rejected.length ? `<details class="refused"><summary>${i.rejected.length} model line${i.rejected.length === 1 ? '' : 's'} refused: not in the reports or the record</summary>${i.rejected.map(x => `<p>${esc(x)}</p>`).join('')}</details>` : ''}
      <p class="fine-r">Suggestions for the doctor, never a diagnosis. Every chip points at the value, record line or sentence it came from.</p>`
  }
  const html = `<div class="ph"><h2>Reasoning</h2><span class="k">${esc(who)}</span></div>${body}`
  if (html === lastReasoning) return
  lastReasoning = html
  $('reasoning').innerHTML = html
}

/** A patient sentence that woke a cue or a live link says which one, so the transcript and the reasoning read as one. */
function cueTags(u: Utterance) {
  if (u.speaker !== 'patient') return ''
  const cues = (reports?.case?.cues ?? []).filter(c => c.quote === u.text && c.at === u.at)
  const live = (reports?.case?.live ?? []).filter(l => l.quote === u.text && l.at === u.at)
  return [...cues, ...live].map(c => `<span class="tag ${c.state}">${esc(c.verb)} · ${esc(c.text)}</span>`).join('')
}

function liveRow(l: LiveLink) {
  return `<div class="cue live ${l.state}"><i></i><div><b>${esc(l.verb)} · ${esc(l.text)}<span>${(l.ms / 1000).toFixed(1)} s</span></b><small>“${esc(l.quote.replace(/[.?!]+$/, ''))}” · ${mmss(l.at)}</small><small class="bears">${esc(l.why)}</small><div class="evs">${l.evidence.map(e => `<span class="ev report" data-ev="${esc(e)}" tabindex="0"><em>rests on</em>${esc(e)}</span>`).join('')}</div></div></div>`
}

/** Hovering a chip shows its source: the report row, the imaging line, or the sentence in the transcript. */
function lightEvidence(el: HTMLElement | null) {
  for (const x of document.querySelectorAll('.lit')) x.classList.remove('lit')
  if (!el) return
  el.classList.add('lit')
  const text = el.dataset.ev ?? ''
  if (el.classList.contains('said')) {
    const at = (el.dataset.src ?? '').replace('Patient ', '')
    document.querySelector(`#tlist .u.patient[data-at="${CSS.escape(at)}"]`)?.classList.add('lit')
    return
  }
  if (!el.classList.contains('report')) return
  const num = text.match(/\d+(?:\.\d+)?/)?.[0]
  const files = reports?.files ?? []
  const file = files.find(f => (num && f.values.some(v => v.value === num)) || (f.impression && f.impression.includes(text.replace(/…$/, ''))))
  if (file && file.id !== (reportPick ?? files[0]?.id)) {
    reportPick = file.id
    renderReports()
  }
  const rows = num ? [...document.querySelectorAll<HTMLElement>(`#reports [data-num="${CSS.escape(num)}"]`)] : []
  for (const x of rows) {
    x.classList.add('lit')
    // a value folded away opens up so the doctor sees the row the chip came from
    for (let d = x.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true
  }
  if (!rows.length) document.querySelector('#reports [data-imaging]')?.classList.add('lit')
}

function renderReports() {
  const box = $('reports')
  const r = reports
  const files = r?.files ?? []
  const pick = files.find(f => f.id === reportPick) ?? files[0]
  const html = `
    <div class="ph"><h2>Reports</h2><span class="k">${files.length ? `${files.length} received` : ''}</span></div>
    <div class="rp-files">
      ${files.map(f => `<button type="button" class="rfile${f.id === pick?.id ? ' on' : ''}" data-rid="${esc(f.id)}">${fileThumb(f)}<span><b>${esc(f.title)}</b><small>${esc([day(f.date), FROM[f.from], STATUS[f.status]].filter(Boolean).join(' · '))}</small></span></button>`).join('')}
      <label class="drop" id="drop"><input id="rinput" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain" multiple hidden /><b>Add a report</b><small>Drop a photo, PDF or text here. Patients can also send it to the clinic's Telegram bot.</small></label>
      ${reportNote ? `<p class="rwarn">${esc(reportNote)}</p>` : ''}
    </div>
    <div class="rp-values">${fileDetail(pick)}</div>`
  if (html === lastReports) return
  lastReports = html
  box.innerHTML = html
}
let lastReports = ''

async function upload(list: FileList | File[]) {
  const patientId = reports?.patient
  for (const file of [...list]) {
    reportNote = ''
    try {
      const res = await fetch(`${API}/reports?patient=${encodeURIComponent(patientId ?? '')}${tokenQ('&')}`, {
        method: 'POST',
        headers: { 'content-type': file.type || 'application/octet-stream', 'x-report-title': encodeURIComponent(file.name.replace(/\.[^.]+$/, '')) },
        body: file,
      })
      if (!res.ok) reportNote = await res.text()
      else reportPick = ((await res.json()) as ReportFile).id
    } catch {
      reportNote = 'The Consult server is not reachable.'
    }
    renderReports()
  }
}

$('reports').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rid]')
  if (!b) return
  reportPick = b.dataset.rid
  renderReports()
})
$('reports').addEventListener('change', e => {
  const t = e.target as HTMLInputElement
  if (t.id === 'rinput' && t.files?.length) void upload(t.files)
})
$('visit').addEventListener('change', e => {
  const t = e.target as HTMLSelectElement
  if (t.id === 'rpatient') send({ type: 'reset', patient: t.value })
})
// Hover an evidence chip: the report value or imaging line it came from lights up.
$('reasoning').addEventListener('mouseover', e => lightEvidence((e.target as HTMLElement).closest<HTMLElement>('[data-ev]')))
$('reasoning').addEventListener('mouseout', () => lightEvidence(null))
$('reasoning').addEventListener('focusin', e => lightEvidence((e.target as HTMLElement).closest<HTMLElement>('[data-ev]')))
$('reports').addEventListener('dragover', e => {
  e.preventDefault()
  $('reports').classList.add('dragging')
})
$('reports').addEventListener('dragleave', () => $('reports').classList.remove('dragging'))
$('reports').addEventListener('drop', e => {
  e.preventDefault()
  $('reports').classList.remove('dragging')
  if (e.dataTransfer?.files.length) void upload(e.dataTransfer.files)
})

let rosterAsked = ''
/** Someone new said their name: the visit is now theirs, so today's list is fetched again to show them. */
function rosterFollows(id: string | undefined) {
  if (!id || roster.some(p => p.id === id) || rosterAsked === id) return
  rosterAsked = id
  void loadRoster()
}

async function loadRoster() {
  try {
    const r = await fetch(`${API}/patients${tokenQ('?')}`)
    if (r.ok) roster = (await r.json()) as typeof roster
    render()
  } catch {
    setTimeout(() => void loadRoster(), 3000)
  }
}

// ---------- fixing a line: words or speaker ----------
// the documents controls are redrawn with the panel, so listen once on the panel itself
$('understood').addEventListener('change', e => {
  const t = e.target as HTMLInputElement | HTMLSelectElement
  if (t.id === 'dockind') docKind = t.value as DocKind
  if (t.id === 'docfile') {
    const f = (t as HTMLInputElement).files?.[0]
    if (f) void uploadDocument(f)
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
void loadRoster()
void loadHealth()
void loadAudit()
setInterval(() => void loadAudit(), 5000)
