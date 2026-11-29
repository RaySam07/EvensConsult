// The visit as a one-page PDF: the doctor's note in the Even Consult style, clean and plain.
// Printed by the Chromium browser already on the machine (Edge on Windows, Chrome elsewhere), so complex scripts such
// as Hindi shape correctly and nothing new is installed. Kept in .local/notes (git-ignored), never in the repo.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { VisitOutputs } from '../../../packages/protocol/index'
import { repoRoot } from './engine/rules'

type Env = Record<string, string | undefined>

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const paras = (s: string) => s.split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')

export interface NoteMeta {
  patient: string
  when: Date
  reports?: string[]
}

/** The note as HTML for print: A4, one column of sections, a quiet header and footer. */
export function noteHtml(o: VisitOutputs, meta: NoteMeta) {
  const date = meta.when.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
  const time = meta.when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const row = (label: string, body: string) => `<section><h3>${label}</h3><div>${body}</div></section>`
  const soap = o.note.soap
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(o.note.title)}</title><style>
  @page { size: A4; margin: 20mm 18mm 18mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', 'Helvetica Neue', Arial, 'Nirmala UI', sans-serif; color: #1c1d1f; font-size: 10.5pt; line-height: 1.5; }
  header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 14px; border-bottom: 1px solid #1c1d1f; }
  .brand { display: flex; align-items: center; gap: 8px; font-size: 9pt; letter-spacing: 0.16em; text-transform: uppercase; color: #6b6e73; }
  .brand i { width: 18px; height: 8px; border: 1.5px solid #1c1d1f; border-radius: 6px; display: inline-block; position: relative; }
  .brand i::after { content: ''; position: absolute; left: 4px; right: 4px; top: 2px; height: 1.5px; background: #3dbb2f; }
  h1 { margin: 10px 0 0; font-size: 22pt; font-weight: 300; letter-spacing: -0.02em; }
  .meta { text-align: right; font-size: 9pt; color: #6b6e73; line-height: 1.6; }
  .meta b { color: #1c1d1f; font-weight: 600; font-size: 10.5pt; }
  section { display: grid; grid-template-columns: 34mm 1fr; gap: 6mm; padding: 9px 0; border-bottom: 1px solid #ececea; break-inside: avoid; }
  h3 { margin: 2px 0 0; font-size: 7.5pt; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: #8a8d92; }
  section p { margin: 0 0 6px; }
  section p:last-child { margin: 0; }
  ul { margin: 0; padding-left: 14px; }
  .cal { display: inline-block; margin-top: 4px; font-size: 9pt; color: #1c1d1f; text-decoration: none; border-bottom: 1px solid #3dbb2f; }
  .letter { margin-top: 14px; padding: 12px 14px; background: #f5f5f3; border-radius: 6px; break-inside: avoid; }
  .letter h3 { margin-bottom: 6px; }
  .letter p { margin: 0 0 6px; }
  footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #ececea; font-size: 7.5pt; color: #8a8d92; display: flex; justify-content: space-between; }
</style></head><body>
<header>
  <div><div class="brand"><i></i>Even Consult</div><h1>Doctor's note</h1></div>
  <div class="meta"><b>${esc(meta.patient)}</b><br>${esc(date)} · ${esc(time)}</div>
</header>
${row('Subjective', paras(soap.s))}
${row('Objective', paras(soap.o))}
${row('Assessment', paras(soap.a))}
${row('Plan', paras(soap.p))}
${o.followup ? row('Follow-up', `<p>${esc(o.followup.label ?? o.followup.when)}</p>${o.followup.calendarUrl ? `<a class="cal" href="${esc(o.followup.calendarUrl)}">Add to Google Calendar</a>` : ''}`) : ''}
${o.orders.length ? row('Orders', `<ul>${o.orders.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`) : ''}
${meta.reports?.length ? row('Reports', `<ul>${meta.reports.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`) : ''}
${o.note.codes.length ? row('Codes', `<p>${o.note.codes.map(esc).join(' · ')}</p>`) : ''}
${o.letter ? `<div class="letter"><h3>Letter to the patient · ${esc(o.letter.language)}</h3>${paras(o.letter.body)}</div>` : ''}
<footer><span>Written from the consultation as it was spoken, on Even G2. Reviewed and approved by the doctor.</span><span>Even Consult</span></footer>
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
    rmSync(dir, { recursive: true, force: true })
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
