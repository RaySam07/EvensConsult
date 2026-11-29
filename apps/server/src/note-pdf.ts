// The visit as a one-page PDF: the doctor's note, condensed into the points a clinician reads, in the
// Even Realities × Consult style. Printed by the Chromium browser already on the machine (Edge on Windows,
// Chrome elsewhere), so complex scripts such as Hindi shape correctly and nothing new is installed.
// Copies stay in .local/notes (git-ignored), never in the repo.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { NotePoints, VisitOutputs } from '../../../packages/protocol/index'
import { repoRoot } from './engine/rules'

type Env = Record<string, string | undefined>

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const paras = (s: string) => s.split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')

/** What the note is made of: short points, never sentences quoted from the transcript. */
export type NoteData = NotePoints & { when: Date }

const EVEN = `<svg viewBox="0 0 149 15" width="104" height="10.5" aria-label="Even Realities"><path d="M6.1 0H17.3V2.8H6.1V0Z"/><path fill-rule="evenodd" d="M3.3 0H.5V14h2.8v-2.8h2.8V14h11.2v-2.8H6.1V8.4h11.2V5.6H6.1V2.8H3.3V0Zm0 8.4h2.8V5.6H3.3v2.8Z"/><text x="24" y="13.2" font-size="15" font-family="Segoe UI, Arial" font-weight="500" letter-spacing="0.4">Even Realities</text></svg>`
const CONSULT = `<svg viewBox="0 0 30 15" width="22" height="11" aria-hidden="true"><rect x="0.75" y="0.75" width="28.5" height="13.5" rx="3.5" fill="none" stroke="#1c1d1f" stroke-width="1.5"/><rect x="6" y="6.5" width="12" height="2" fill="#3dbb2f"/></svg>`

/** The note as HTML for print: A4, a quiet header, condensed points, the patient letter last. */
export function noteHtml(o: VisitOutputs, d: NoteData) {
  const date = d.when.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
  const time = d.when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const list = (items: string[]) => `<ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
  const block = (label: string, body: string) => `<section><h3>${label}</h3><div>${body}</div></section>`
  const flag = (f: string) => (f === 'high' ? '↑' : f === 'low' ? '↓' : f === 'critical' ? '!!' : '')
  const tag = (l?: string) => (l ? `<span class="lk ${l.replace(' ', '-')}">${esc(l)}</span>` : '')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(o.note.title)}</title><style>
  @page { size: A4; margin: 18mm 18mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', 'Helvetica Neue', Arial, 'Nirmala UI', sans-serif; color: #1c1d1f; font-size: 10pt; line-height: 1.45; }
  header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 12px; border-bottom: 1.5px solid #1c1d1f; }
  .lockup { display: flex; align-items: center; gap: 9px; color: #1c1d1f; fill: #1c1d1f; }
  .lockup .x { color: #9a9da2; font-size: 10pt; }
  .lockup b { font-size: 10.5pt; font-weight: 600; letter-spacing: 0.02em; display: flex; align-items: center; gap: 6px; }
  h1 { margin: 12px 0 0; font-size: 20pt; font-weight: 300; letter-spacing: -0.02em; }
  .meta { text-align: right; font-size: 8.5pt; color: #6b6e73; line-height: 1.6; }
  .meta b { color: #1c1d1f; font-weight: 600; font-size: 11pt; }
  section { display: grid; grid-template-columns: 30mm 1fr; gap: 6mm; padding: 8px 0; border-bottom: 1px solid #ececea; break-inside: avoid; }
  h3 { margin: 3px 0 0; font-size: 7pt; font-weight: 600; letter-spacing: 0.15em; text-transform: uppercase; color: #8a8d92; }
  ul { margin: 0; padding-left: 13px; }
  li { margin: 1px 0; }
  li::marker { color: #3dbb2f; }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; }
  td { padding: 2px 0; }
  td.v { text-align: right; font-weight: 600; white-space: nowrap; padding-right: 10px; width: 1%; }
  td.r { color: #8a8d92; white-space: nowrap; text-align: right; width: 1%; }
  .ax { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; }
  .ax b { font-weight: 600; }
  .ax small { grid-column: 1 / -1; color: #6b6e73; font-size: 8.5pt; margin: -2px 0 3px; }
  .lk { font-size: 7pt; letter-spacing: 0.08em; text-transform: uppercase; padding: 1px 6px; border: 1px solid #1c1d1f; border-radius: 3px; white-space: nowrap; align-self: start; }
  .lk.likely { background: #1c1d1f; color: #fff; }
  .lk.rule-out { border-style: dashed; }
  .open { color: #6b6e73; font-size: 8.5pt; margin-top: 4px; }
  .cal { font-size: 8.5pt; color: #1c1d1f; text-decoration: none; border-bottom: 1px solid #3dbb2f; margin-left: 8px; }
  .letter { margin-top: 12px; padding: 10px 13px; background: #f5f5f3; border-radius: 6px; break-inside: avoid; font-size: 9.5pt; }
  .letter h3 { margin: 0 0 5px; }
  .letter p { margin: 0 0 5px; }
  footer { margin-top: 14px; padding-top: 7px; border-top: 1px solid #ececea; font-size: 7pt; color: #8a8d92; display: flex; justify-content: space-between; }
</style></head><body>
<header>
  <div>
    <div class="lockup">${EVEN}<span class="x">×</span><b>${CONSULT}Consult</b></div>
    <h1>Doctor's note</h1>
  </div>
  <div class="meta"><b>${esc(d.patient)}</b>${d.detail ? `<br>${esc(d.detail)}` : ''}<br>${esc(date)} · ${esc(time)}</div>
</header>
${d.heard.length ? block('Reported', list(d.heard)) : ''}
${d.results.length ? block('Results', `<table>${d.results.map(r => `<tr><td>${esc(r.name)}</td><td class="v">${esc(r.value)} ${flag(r.flag)}</td><td class="r">${esc(r.range ?? '')}</td></tr>`).join('')}</table>${d.reports.length ? `<div class="open">${esc(d.reports.join(' · '))}</div>` : ''}`) : ''}
${d.assessment.length ? block('Assessment', `<div class="ax">${d.assessment.map(a => `<b>${esc(a.condition)}</b>${tag(a.likelihood)}${a.rests ? `<small>${esc(a.rests)}</small>` : ''}`).join('')}</div>`) : ''}
${block('Plan', `${d.plan.length ? list(d.plan) : '<ul><li>For the doctor to decide</li></ul>'}${d.open.length ? `<div class="open">Still to cover: ${esc(d.open.join(' · '))}</div>` : ''}`)}
${o.followup ? block('Follow-up', `<span>${esc(o.followup.label ?? o.followup.when)}</span>${o.followup.calendarUrl ? `<a class="cal" href="${esc(o.followup.calendarUrl)}">Add to Google Calendar</a>` : ''}`) : ''}
${o.note.codes.length ? block('Codes', `<span class="open">${o.note.codes.map(esc).join(' · ')}</span>`) : ''}
${o.letter ? `<div class="letter"><h3>Letter to the patient · ${esc(o.letter.language)}</h3>${paras(o.letter.body)}</div>` : ''}
<footer><span>Written from the consultation as spoken, on Even G2 · reviewed and approved by the doctor · suggestions, never a diagnosis</span><span>A concept for Even G2</span></footer>
</body></html>`
}

/** A Chromium browser to print with: PDF_BROWSER, else Edge or Chrome where they usually live. */
function browserPath(env: Env) {
  const candidates = [
    env.PDF_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]
  return candidates.find(p => p && existsSync(p))
}

/** Prints the HTML to a PDF and returns its bytes. */
export async function renderPdf(html: string, env: Env): Promise<Buffer> {
  const browser = browserPath(env)
  if (!browser) throw new Error('no Chromium browser to print the PDF with: set PDF_BROWSER')
  const dir = join(tmpdir(), `consult-note-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  const src = join(dir, 'note.html')
  const out = join(dir, 'note.pdf')
  writeFileSync(src, html, 'utf8')
  try {
    await new Promise<void>((done, fail) => {
      const p = spawn(browser, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${join(dir, 'profile')}`, `--print-to-pdf=${out}`, `file:///${src.replace(/\\/g, '/')}`], { stdio: 'ignore' })
      const timer = setTimeout(() => {
        p.kill()
        fail(new Error('printing the PDF took too long'))
      }, 20_000)
      p.on('exit', () => {
        clearTimeout(timer)
        existsSync(out) ? done() : fail(new Error('the browser did not write the PDF'))
      })
      p.on('error', e => {
        clearTimeout(timer)
        fail(e)
      })
    })
    return readFileSync(out)
  } finally {
    // Windows can hold the headless profile a moment after exit: a cleanup that fails never loses the PDF
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }) } catch { /* the OS temp cleaner takes it */ } }, 5000).unref()
    }
  }
}

/** Keeps a copy of each visit's PDF on this machine (git-ignored), named by date and patient. */
export function keepPdf(bytes: Buffer, patient: string, when: Date) {
  const dir = resolve(repoRoot, '.local/notes')
  mkdirSync(dir, { recursive: true })
  const name = `${when.toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${patient.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`
  const path = join(dir, name)
  writeFileSync(path, bytes)
  return path
}
