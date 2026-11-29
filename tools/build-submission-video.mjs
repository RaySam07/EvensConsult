#!/usr/bin/env node
// Builds the silent captioned submission cut from proof artifacts and the captioned /try capture.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const tryVideo = join(root, 'docs/media/even-consult-try-demo.mp4')
const simulatorGif = join(root, 'docs/proof/menon.gif')
const output = join(root, 'docs/media/even-consult-submission-cut.mp4')
if (!existsSync(tryVideo)) throw new Error('Missing docs/media/even-consult-try-demo.mp4; run npm run video first')
if (!existsSync(simulatorGif)) throw new Error('Missing docs/proof/menon.gif; run npm run proof first')
mkdirSync(join(root, 'docs/media'), { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'consult-submission-video-'))

function xml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function slideSvg({ kicker, title, lines = [], foot = '' }) {
  const lineEls = lines.map((line, i) => `<text x="96" y="${405 + i * 55}" fill="#cfe9dc" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="${lines.some(line => line.length > 58) ? 30 : 34}" font-weight="400">${xml(line)}</text>`).join('\n  ')
  const titleSize = title.length > 40 ? 46 : title.length > 32 ? 54 : 64
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1364" height="850" viewBox="0 0 1364 850">
  <rect width="1364" height="850" fill="#050807"/>
  <circle cx="1160" cy="80" r="420" fill="#123326" opacity="0.55"/>
  <circle cx="140" cy="760" r="360" fill="#0b1f17" opacity="0.8"/>
  <rect x="64" y="70" width="1236" height="710" rx="34" fill="#0b1210" stroke="#2d6a4d" stroke-opacity="0.45"/>
  <text x="96" y="150" fill="#6cffb7" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="4">${xml(kicker)}</text>
  <text x="96" y="300" fill="#edf8f1" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="${titleSize}" font-weight="700">${xml(title)}</text>
  ${lineEls}
  <text x="96" y="730" fill="#6cffb7" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="24" font-weight="700">${xml(foot)}</text>
</svg>`
}

const slides = [
  ['title.svg', {
    kicker: 'EVEN CONSULT · TRACK 04',
    title: 'Look at the patient.',
    lines: ['Not the screen.', 'A clinical consultation copilot for Even Realities G2.'],
    foot: 'Invented patients · zero-key demo · honest delivery states',
  }],
  ['problem.svg', {
    kicker: 'THE MOMENT',
    title: 'The screen is the third person in the room.',
    lines: ['Consult turns speech into reviewable facts on the lens.', 'One quiet prompt. Exact proof one swipe away.'],
    foot: 'Safety decisions are deterministic rules — never the language model',
  }],
  ['metrics.svg', {
    kicker: 'MEASURED ENGINEERING PROOF',
    title: '4/4 catches. 0 control false alarms.',
    lines: ['280/280 automated tests · 16/16 planted mishearings fixed', '36/36 ordinary sentences untouched · 5/5 browser/server matches', '178/178 adversarial clinical language checks', '25/25 Claude writer guard cases · zero-network proof', '37/37 OAuth sandbox · 12/12 SMTP fallback · fresh-clone smoke'],
    foot: 'Scripted invented validation cases — not clinical validation',
  }],
  ['safety.svg', {
    kicker: 'WHY IT CAN BE TRUSTED',
    title: 'The doctor remains in control.',
    lines: ['Claude drafts only when configured; it never decides safety.', 'Assessment and plan instructions stay doctor-controlled.', '25/25 local guard cases reject unsafe rewrites before preview.', 'No delivery write leaves before final approval.', 'Partial delivery failure stays visible and retryable.'],
    foot: 'Every repository patient, transcript and record is invented',
  }],
  ['honesty.svg', {
    kicker: 'HONEST BY CONSTRUCTION',
    title: 'Demo is labelled demo.',
    lines: ['The zero-key path never claims a real external write.', 'Local sandboxes prove OAuth and SMTP write wiring.', 'Hash-chained audit records consent, approval and retries.', 'Claude rewrites are approved before sending.', 'Live validation still requires clinic-controlled credentials.'],
    foot: 'sent · drafted · demo · failed',
  }],
  ['end.svg', {
    kicker: 'EVEN CONSULT',
    title: 'Close the visit before the patient leaves.',
    lines: ['Try the real engine in the browser.', 'Run the proof. Inspect the evidence.'],
    foot: 'Claude · Gmail · Google Calendar · Notion',
  }],
]

for (const [file, spec] of slides) writeFileSync(join(work, file), slideSvg(spec))

// ffmpeg needs an SVG decoder (librsvg) that many builds — including common
// Windows ones — lack. Rasterize each slide with headless Chrome instead;
// the SVGs are exactly 1364x850 so a matching window gives pixel-exact PNGs.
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
const { pathToFileURL } = await import('node:url')
for (const [file] of slides) {
  const svgPath = join(work, file)
  const pngPath = svgPath.replace(/.svg$/, '.png')
  const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1364,850', '--screenshot=' + pngPath, pathToFileURL(svgPath).href], { encoding: 'utf8', timeout: 30000 })
  if (!existsSync(pngPath)) throw new Error('slide rasterize failed for ' + file + ': ' + (r.stderr || r.stdout || '').slice(0, 300))
}

// ffmpeg drawtext needs the drive colon escaped in filter syntax (C:/...)
const fontCandidates = process.platform === 'win32'
  ? ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arial.ttf']
  : ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
const fontPath = fontCandidates.find(f => existsSync(f))
if (!fontPath) throw new Error('no bold font found for drawtext')
// ffmpeg filter syntax: the path must be single-quoted with the drive colon
// backslash-escaped inside the quotes — fontfile='C\:/Windows/Fonts/x.ttf'
const font = "'" + fontPath.replace(/^([A-Za-z]):/, '$1\\:') + "'"
const args = []
function imageInput(file, seconds) {
  args.push('-loop', '1', '-framerate', '30', '-t', String(seconds), '-i', file)
}
imageInput(join(work, 'title.png'), 4)
imageInput(join(work, 'problem.png'), 5)
args.push('-i', tryVideo)
args.push('-stream_loop', '1', '-i', simulatorGif)
imageInput(join(work, 'metrics.png'), 7)
imageInput(join(work, 'safety.png'), 7)
imageInput(join(work, 'honesty.png'), 6)
imageInput(join(work, 'end.png'), 5)

const normalize = i => `[${i}:v]scale=1364:850,fps=30,format=yuv420p,setsar=1[v${i}]`
const tryNormalize = `[2:v]scale=1364:850,fps=30,tpad=stop_mode=clone:stop=1,trim=duration=45,setpts=PTS-STARTPTS,format=yuv420p,setsar=1[v2]`
// Visual processing first, then fps densifies the sparse gif/loop frames onto a
// 1/30s grid, tpad clone extends the tail, and trim can then cut the segment
// at an exact duration — the concat timeline stays deterministic across runs.
const contactFilter = `[3:v]scale=1050:525:force_original_aspect_ratio=decrease,pad=1364:740:(ow-iw)/2:((oh-ih)/2)-8:color=0x050807,pad=1364:850:0:0:color=0x050807,drawtext=fontfile=${font}:text='REAL EVEN HUB SIMULATOR':fontcolor=0x6cffb7:fontsize=25:x=(w-text_w)/2:y=42,drawtext=fontfile=${font}:text='5/5 scenarios pass · state-driven capture · not a mockup':fontcolor=0x6cffb7:fontsize=30:x=(w-text_w)/2:y=792,fps=30,tpad=stop_mode=clone:stop=1,trim=duration=6,setpts=PTS-STARTPTS,format=yuv420p,setsar=1[v3]`
const filter = [
  normalize(0), normalize(1), tryNormalize, contactFilter, normalize(4), normalize(5), normalize(6), normalize(7),
  '[v0][v1][v2][v3][v4][v5][v6][v7]concat=n=8:v=1:a=0[out]',
].join(';')
args.push('-filter_complex', filter, '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-movflags', '+faststart', '-y', output)
const r = spawnSync('ffmpeg', args, { cwd: root, encoding: 'utf8' })
rmSync(work, { recursive: true, force: true })
if (r.status !== 0) throw new Error(`ffmpeg failed:\n${r.stderr?.slice(-2000)}`)
const poster = join(root, 'docs/media/submission-poster.jpg')
const p = spawnSync('ffmpeg', ['-ss', '1', '-i', output, '-frames:v', '1', '-q:v', '4', '-y', poster], { cwd: root, encoding: 'utf8' })
if (p.status !== 0) throw new Error(`poster ffmpeg failed:\n${p.stderr?.slice(-1000)}`)
const siteMedia = join(root, 'apps/site/public/media')
mkdirSync(siteMedia, { recursive: true })
copyFileSync(output, join(siteMedia, 'even-consult-submission-cut.mp4'))
copyFileSync(poster, join(siteMedia, 'submission-poster.jpg'))
console.log(`${output}\n${poster}`)
