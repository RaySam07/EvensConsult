import './try.css'
import { Session } from '../../server/src/session'
import { defaultServices } from '../../server/src/platform-services.browser'
import { loadVisit } from '../../server/src/engine/rules-data'
import { demoAvailability } from '../../server/src/engine/availability'
import { layout, MENU_IDS, type PageSpec, type TextSpec } from '../../glasses/src/lens/layout'
import type { Delivery, Gesture, LensState, MemoryView, ServerMsg, Utterance, VisitOutputs } from '../../../packages/protocol/index'

const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector(selector) as T

type Scenario = 'menon' | 'allergy' | 'redflag' | 'missing' | 'control'

const scenarios: { id: Scenario; label: string; detail: string }[] = [
  { id: 'menon', label: 'Menon', detail: 'INR + ibuprofen' },
  { id: 'allergy', label: 'Patel', detail: 'penicillin allergy' },
  { id: 'redflag', label: 'Nasser', detail: 'red-flag headache' },
  { id: 'missing', label: 'Chen', detail: 'missing question' },
  { id: 'control', label: 'Ali', detail: 'control · no cue' },
]

const canvas = $<HTMLCanvasElement>('#lens')
const ctx = canvas.getContext('2d')!
const scenarioBox = $('#scenarios')
const menuBox = $('#menu')
const transcriptBox = $('#transcript')
const transcriptCount = $('#transcript-count')
const memoryBox = $('#memory')
const habitsBox = $('#habits')
const outputsBox = $('#outputs')
const editForm = $<HTMLFormElement>('#edit-form')
const editIndex = $<HTMLInputElement>('#edit-index')
const editText = $<HTMLTextAreaElement>('#edit-text')
const editSpeaker = $<HTMLSelectElement>('#edit-speaker')
const closeCommand = $<HTMLFormElement>('#close-command')
const voiceCommand = $<HTMLInputElement>('#voice-command')

// Follow-up availability is opt-in: only /try?availability=demo, always labelled Demo.
const availabilityDemo = new URLSearchParams(location.search).get('availability') === 'demo'
const services = availabilityDemo ? { ...defaultServices(), checkAvailability: demoAvailability() } : defaultServices()
let scenario: Scenario = 'menon'
let speed = 1
let session: Session
let unsubscribe: (() => void) | undefined
let state: LensState | undefined
let memory: MemoryView | undefined
let outputs: VisitOutputs | undefined
let lensScreen = 'brief'
let deliveries: Delivery[] = []
let transcript = new Map<number, Utterance>()

function esc(value: unknown) {
  return String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]!)
}

function green(color: number) {
  return [
    'rgba(108,255,183,0.06)',
    'rgba(108,255,183,0.30)',
    'rgba(108,255,183,0.48)',
    'rgba(108,255,183,0.72)',
    'rgba(108,255,183,1)',
  ][Math.max(0, Math.min(4, color))]
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapLine(line: string, width: number, fontSize: number) {
  const maxChars = Math.max(8, Math.floor(width / (fontSize * 0.58)))
  if (!line) return ['']
  const words = line.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= maxChars) current = next
    else {
      if (current) lines.push(current)
      if (word.length <= maxChars) current = word
      else {
        for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars))
        current = ''
      }
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawText(t: TextSpec) {
  if (!t.content.trim()) return
  const isHeader = t.h <= 34
  const isLarge = t.h >= 40 && t.h < 60
  const fontSize = isHeader ? 13 : isLarge ? 17 : 14
  const lineHeight = t.h >= 100 ? 28 : fontSize + 5
  const lines = t.content.split('\n').flatMap(line => wrapLine(line, t.w, fontSize))
  ctx.font = `${isLarge ? 700 : 500} ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
  ctx.textBaseline = 'top'
  ctx.fillStyle = green(t.color)
  const pad = t.border ? 7 : 0
  lines.slice(0, Math.max(1, Math.floor((t.h - pad * 2) / lineHeight))).forEach((line, i) => {
    ctx.fillText(line, t.x + pad, t.y + pad + i * lineHeight, t.w - pad * 2)
  })
}

function drawSpec(spec: PageSpec) {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, '#020806')
  gradient.addColorStop(0.55, '#010302')
  gradient.addColorStop(1, '#03100a')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.globalAlpha = 0.13
  ctx.strokeStyle = '#6cffb7'
  ctx.lineWidth = 1
  for (let y = 12; y < canvas.height; y += 18) {
    ctx.beginPath()
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(canvas.width, y + 0.5)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  for (const t of spec.texts) {
    if (t.border) {
      ctx.strokeStyle = green(Math.min(4, t.color + 2))
      ctx.lineWidth = t.border.width
      roundRect(t.x, t.y, t.w, t.h, t.border.radius)
      ctx.stroke()
    }
    if (t.capture) {
      ctx.save()
      ctx.setLineDash([3, 7])
      ctx.strokeStyle = 'rgba(108,255,183,0.08)'
      ctx.strokeRect(t.x - 2, t.y - 2, t.w + 4, t.h + 4)
      ctx.restore()
    }
    drawText(t)
  }

  ctx.fillStyle = 'rgba(108,255,183,0.08)'
  ctx.fillRect(0, canvas.height - 5, canvas.width, 5)
}

function drawLens(next: LensState) {
  state = next
  const spec = layout(next)
  drawSpec(spec)
  menuBox.innerHTML = (spec.menu ?? [])
    .map(item => `<button type="button" data-menu="${item.id}">${esc(item.name)}</button>`)
    .join('')
  // Opt-in availability is never presented as the doctor's real calendar.
  if (next.availability) {
    const source = document.createElement('span')
    source.style.cssText = 'align-self:center;opacity:.75;font-size:12px'
    source.textContent = next.availability.source === 'Demo' ? 'Slot check · Demo, invented busy times' : 'Slot check · Calendar'
    menuBox.append(source)
  }
}

function renderScenarioButtons() {
  scenarioBox.innerHTML = scenarios
    .map(s => `<button type="button" class="${s.id === scenario ? 'on' : ''}" data-scenario="${s.id}" title="${esc(s.detail)}">${s.label}<span class="scenario-detail"> ${esc(s.detail)}</span></button>`)
    .join('')
}

function renderTranscript() {
  const rows = [...transcript.values()].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
  transcriptCount.textContent = `${rows.length} line${rows.length === 1 ? '' : 's'}`
  if (!rows.length) {
    transcriptBox.className = 'transcript empty'
    transcriptBox.innerHTML = '<p>Start the visit on the lens. Nothing from the script appears before you tap.</p>'
    return
  }
  transcriptBox.className = 'transcript'
  transcriptBox.innerHTML = rows
    .map(u => {
      const id = u.id ?? 0
      const fixes = (u.fixes ?? []).map(f => `${f.from} → ${f.to} · ${f.why}`).join(' · ')
      return `<button type="button" class="utterance" data-edit="${id}">
        <span class="time">${Math.floor(u.at / 60)}:${String(Math.floor(u.at % 60)).padStart(2, '0')}</span>
        <span class="speaker ${u.speaker}">${u.speaker}</span>
        <span><p>${esc(u.text)}</p>${fixes ? `<span class="fixes">${esc(fixes)}</span>` : ''}${u.heard ? `<span class="fixes">heard: ${esc(u.heard)}</span>` : ''}</span>
      </button>`
    })
    .join('')
}

function renderMemory() {
  if (!memory) return
  const visits = memory.visits.length
    ? memory.visits
        .map(v => `<div class="memory-card"><b>${esc(v.date)}</b><p>${esc(v.line)}</p></div>`)
        .join('')
    : '<div class="memory-card"><b>No previous visits</b><p>This invented patient has no memory yet.</p></div>'
  const learned = memory.learned.length
    ? memory.learned
        .map(l => `<div class="memory-card"><b>${esc(l.heard)} → ${esc(l.correct)}</b><p>learned ${l.count} time${l.count === 1 ? '' : 's'}</p></div>`)
        .join('')
    : ''
  memoryBox.innerHTML = `<div class="memory-card"><b>${esc(memory.patient)}</b><p>Recent visits and doctor-taught corrections stay in browser memory only.</p></div>${visits}${learned}`

  const terms = memory.terms?.length ? `<div class="habit-card"><b>Terms</b><p>${memory.terms.map(esc).join(' · ')}</p></div>` : ''
  const habits = Object.entries(memory.habits ?? {})
    .map(([id, h]) => `<div class="habit-card"><b>${esc(id)}</b><p>shown ${h.shown} · acted ${h.acted} · dismissed ${h.dismissed}</p></div>`)
    .join('')
  habitsBox.innerHTML = terms + habits || '<div class="habit-card"><b>No habits yet</b><p>Correct a transcript line or close a visit and this page remembers how you work.</p></div>'
}

function renderOutputs() {
  const hidden = outputs && lensScreen !== 'close' && lensScreen !== 'sent'
  if (!outputs || hidden) {
    outputsBox.className = 'outputs empty'
    outputsBox.textContent = 'Close a visit to preview the note, follow-up, letter and orders.'
    return
  }
  outputsBox.className = 'outputs'
  const soap = outputs.note.soap
  const deliveryRows = deliveries
    .map(d => `<div class="delivery-line"><span>${esc(d.label)} · ${esc(d.apps)}</span><b>${esc(d.status)}</b></div>`)
    .join('')
  const previewBadge = outputs.preview ? '<span class="preview-badge">Preview · nothing sent</span>' : ''
  const writerBadge = `<span class="preview-badge">${outputs.writer === 'claude' ? 'Claude rewrite' : 'Deterministic wording'}</span>`
  outputsBox.innerHTML = `<div class="output-card"><div class="output-head"><b>${esc(outputs.note.title)}</b>${previewBadge}${writerBadge}</div><dl class="soap-grid"><dt>S</dt><dd>${esc(soap.s)}</dd><dt>O</dt><dd>${esc(soap.o)}</dd><dt>A</dt><dd>${esc(soap.a)}</dd><dt>P</dt><dd>${esc(soap.p)}</dd></dl></div>
    ${outputs.followup ? `<div class="output-card"><b>Follow-up</b><p>${esc(outputs.followup.when)}</p></div>` : ''}
    ${outputs.letter ? `<div class="output-card"><b>Letter in ${esc(outputs.letter.language)}</b><p class="letter-meta">To ${esc(outputs.letter.to)} · ${esc(outputs.letter.subject)}</p><pre>${esc(outputs.letter.body)}</pre></div>` : ''}
    ${outputs.orders.length ? `<div class="output-card"><b>Orders</b><ul>${outputs.orders.map(order => `<li>${esc(order)}</li>`).join('')}</ul></div>` : ''}
    <div class="output-card"><b>Delivery state</b>${deliveryRows || '<p>No delivery rows yet.</p>'}</div>`
}

function lensStatusText(state: Parameters<typeof drawLens>[0]) {
  const parts = [`Lens screen ${state.screen}`, state.status]
  if (state.availability) parts.push(`Follow-up availability from ${state.availability.source}: ${state.availability.text}`)
  if (state.brief) parts.push(`${state.brief.name}. ${state.brief.rows.map(([label, value]) => `${label}: ${value}`).join('. ')}`)
  if (state.bullets.length) parts.push(`Bullets: ${state.bullets.slice(-3).map(b => b.text).join('. ')}`)
  if (state.suggestion) {
    const b = state.suggestion.basis
    parts.push(`${state.suggestion.verb}: ${state.suggestion.text}`)
    if (state.screen === 'basis') parts.push([b.heard && `Heard ${b.heard}`, b.record && `Record ${b.record}`, b.risk && `Why ${b.risk}`, b.source && `Source ${b.source}`].filter(Boolean).join('. '))
  }
  if (state.close?.length) parts.push(`Close list: ${state.close.map(i => `${i.label} to ${i.app}`).join('. ')}`)
  if (state.sent?.length) parts.push(`${state.sentTitle ?? 'Visit closed'}: ${state.sent.join('. ')}`)
  return parts.filter(Boolean).join('. ')
}

let lensA11yKey = ''

function receive(msg: ServerMsg) {
  if (msg.type === 'state') {
    lensScreen = msg.state.screen
    ;(window as unknown as { __consultState?: typeof msg.state }).__consultState = msg.state
    const a11yKey = JSON.stringify({ ...msg.state, clock: undefined })
    if (a11yKey !== lensA11yKey) {
      lensA11yKey = a11yKey
      $('#lens-status').textContent = lensStatusText(msg.state)
    }
    drawLens(msg.state)
    closeCommand.hidden = msg.state.screen !== 'close'
    if (msg.state.screen === 'brief') {
      transcript.clear()
      outputs = undefined
      deliveries = []
      renderTranscript()
    }
    renderOutputs()
  }
  else if (msg.type === 'utterance') {
    transcript.set(msg.utterance.id ?? transcript.size, msg.utterance)
    renderTranscript()
  } else if (msg.type === 'transcript') {
    transcript = new Map(msg.utterances.map((u, i) => [u.id ?? i, u]))
    renderTranscript()
  } else if (msg.type === 'memory') {
    memory = msg.memory
    renderMemory()
  } else if (msg.type === 'outputs') {
    outputs = msg.outputs
    renderOutputs()
  } else if (msg.type === 'deliveries') {
    deliveries = msg.items
    renderOutputs()
  }
}

function boot() {
  unsubscribe?.()
  transcript.clear()
  outputs = undefined
  deliveries = []
  memory = undefined
  const visit = loadVisit(scenario)
  session = new Session({ replay: scenario, speed }, services)
  session.reset(visit.patient)
  unsubscribe = session.on(receive)
  renderScenarioButtons()
  renderTranscript()
  renderOutputs()
}


function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

let guidedRun = 0
let guidedActive = false
const guidedStatus = $('#guided-status')

function setGuidedStatus(text: string) {
  guidedStatus.textContent = text
}

function assertGuided(token: number) {
  if (token !== guidedRun) throw new Error('guided loop stopped')
}

function waitForTranscript(predicate: (u: Utterance) => boolean, token: number, timeoutMs = 18000) {
  return new Promise<void>((resolveWait, rejectWait) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (token !== guidedRun) {
        clearInterval(timer)
        rejectWait(new Error('guided loop stopped'))
      } else if ([...transcript.values()].some(predicate)) {
        clearInterval(timer)
        resolveWait()
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer)
        rejectWait(new Error('guided loop timed out'))
      }
    }, 100)
  })
}

function waitForState(predicate: (s: LensState | undefined) => boolean, token: number, timeoutMs = 18000) {
  return new Promise<void>((resolveWait, rejectWait) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (token !== guidedRun) {
        clearInterval(timer)
        rejectWait(new Error('guided loop stopped'))
      } else if (predicate(state)) {
        clearInterval(timer)
        resolveWait()
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer)
        rejectWait(new Error('guided loop timed out'))
      }
    }, 100)
  })
}

async function playGuidedLoop() {
  const button = $('#guided')
  if (guidedActive) {
    guidedRun++
    button.textContent = 'Stopping…'
    setGuidedStatus('Stopping the guided loop. Manual controls stay available.')
    return
  }
  const token = ++guidedRun
  guidedActive = true
  try {
    scenario = 'menon'
    speed = 3
    document.querySelectorAll<HTMLInputElement>('input[name="speed"]').forEach(input => (input.checked = input.value === '3'))
    boot()
    button.textContent = 'Stop guided loop'
    setGuidedStatus('Guided loop: starting the Menon visit at 3× speed.')
    await sleep(250)
    assertGuided(token)
    gesture('tap')
    setGuidedStatus('Guided loop: waiting for the warfarin safety note.')
    await waitForState(s => s?.screen === 'listen' && !!s.suggestion?.text.toLowerCase().includes('warfarin'), token)
    await sleep(700)
    assertGuided(token)
    gesture('down')
    setGuidedStatus('Guided loop: showing the exact heard/record/why/source proof.')
    await waitForState(s => s?.screen === 'basis', token)
    await sleep(1900)
    assertGuided(token)
    gesture('double')
    await waitForState(s => s?.screen === 'listen', token)
    await waitForTranscript(u => u.speaker === 'doctor' && u.text.toLowerCase().includes('come back on tuesday morning'), token, 24000)
    await sleep(300)
    assertGuided(token)
    session.menu('end')
    setGuidedStatus('Guided loop: closing the visit into the exact preview.')
    await waitForState(s => s?.screen === 'close', token)
    await sleep(1200)
    assertGuided(token)
    session.hear('doctor', 'move follow-up to Wednesday at 10:30 am')
    setGuidedStatus('Guided loop: applying the gated voice edit.')
    await sleep(1100)
    assertGuided(token)
    gesture('tap')
    setGuidedStatus('Guided loop: approving the preview. Delivery must stay honestly labelled demo.')
    await waitForState(s => s?.screen === 'sent', token)
    setGuidedStatus('Guided loop finished: follow-up edited to Wednesday 10:30 am; close-out stayed demo · nothing sent.')
  } catch (error) {
    const stopped = token !== guidedRun
    setGuidedStatus(stopped
      ? 'Guided loop stopped. Manual controls are active.'
      : `Guided loop did not finish: ${error instanceof Error ? error.message : String(error)}. Manual controls are active.`)
  } finally {
    guidedActive = false
    button.textContent = 'Play guided loop'
  }
}

function gesture(g: Gesture) {
  session.gesture(g)
}

scenarioBox.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-scenario]')
  if (!button) return
  scenario = button.dataset.scenario as Scenario
  boot()
})

menuBox.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-menu]')
  if (!button) return
  const id = Number(button.dataset.menu)
  if (id === MENU_IDS.start) session.menu('start')
  else if (id === MENU_IDS.why) session.menu('why')
  else if (id === MENU_IDS.pause) session.menu('pause')
  else if (id === MENU_IDS.end) session.menu('end')
  else if (id === MENU_IDS.strike) session.menu('strike')
  else if (id === MENU_IDS.verbalConsent) session.menu('verbal-consent')
})

document.querySelectorAll<HTMLButtonElement>('[data-gesture]').forEach(button => {
  button.addEventListener('click', () => gesture(button.dataset.gesture as Gesture))
})

document.querySelectorAll<HTMLInputElement>('input[name="speed"]').forEach(input => {
  input.addEventListener('change', () => {
    speed = Number(input.value)
    boot()
  })
})

$('#restart').addEventListener('click', () => {
  if (guidedActive) {
    guidedRun++
    setGuidedStatus('Guided loop interrupted. Restarting manual control.')
  }
  boot()
})
$('#guided').addEventListener('click', playGuidedLoop)

transcriptBox.addEventListener('click', event => {
  const row = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-edit]')
  if (!row) return
  const id = Number(row.dataset.edit)
  const u = transcript.get(id)
  if (!u) return
  editIndex.value = String(id)
  editText.value = u.text
  editSpeaker.value = u.speaker
  editForm.hidden = false
  editText.focus()
})

closeCommand.addEventListener('submit', event => {
  event.preventDefault()
  const text = voiceCommand.value.trim()
  if (!text) return
  session.hear('doctor', text)
  voiceCommand.value = ''
})

editForm.addEventListener('submit', event => {
  event.preventDefault()
  session.correct(Number(editIndex.value), { text: editText.value, speaker: editSpeaker.value as 'doctor' | 'patient' })
  editForm.hidden = true
})

$('#edit-cancel').addEventListener('click', () => (editForm.hidden = true))

window.addEventListener('keydown', event => {
  if ((event.target as HTMLElement).matches('input, textarea, select')) return
  if (event.key === ' ') {
    event.preventDefault()
    gesture('tap')
  } else if (event.key === 'ArrowDown') gesture('down')
  else if (event.key === 'ArrowUp') gesture('up')
})

boot()
if (new URLSearchParams(location.search).has('guided')) setTimeout(playGuidedLoop, 500)
