import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve(__dirname, '../..')
const browserServices = resolve(root, 'apps/server/src/platform-services.browser.ts')

function esc(text: string) {
  return text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}

function inline(text: string) {
  return esc(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
}

function markdownHtml(markdown: string, title: string) {
  const lines = markdown.split(/\r?\n/)
  const out: string[] = []
  let para: string[] = []
  let list: string[] = []
  let code: string[] | undefined
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join(' ')}</p>`)
    if (list.length) out.push(`<ul>${list.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`)
    para = []
    list = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('```')) {
      if (code) {
        out.push(`<pre>${esc(code.join('\n'))}</pre>`)
        code = undefined
      } else {
        flush()
        code = []
      }
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    if (line.startsWith('|') && lines[i + 1]?.match(/^\|\s*:?-{3,}/)) {
      flush()
      const rows: string[][] = []
      rows.push(line.split('|').slice(1, -1).map(x => x.trim()))
      i += 2
      while (i < lines.length && lines[i].startsWith('|')) {
        rows.push(lines[i].split('|').slice(1, -1).map(x => x.trim()))
        i++
      }
      i--
      out.push(`<table><thead><tr>${rows[0].map(x => `<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(x => `<td>${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
      continue
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (h) {
      flush()
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`)
      continue
    }
    const bullet = line.match(/^-\s+(.*)$/)
    if (bullet) {
      para = []
      list.push(bullet[1])
      continue
    }
    para.push(line)
  }
  flush()
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;background:#050807;color:#eef8f2;font:15px/1.55 Inter,ui-sans-serif,system-ui,sans-serif}main{width:min(1080px,calc(100% - 32px));margin:32px auto 56px}h1,h2{letter-spacing:-.03em}h1{font-size:34px}h2{margin-top:32px}p,li,td{color:#b8cbc1}code{color:#6cffb7;background:rgba(108,255,183,.08);border-radius:4px;padding:1px 4px}pre{white-space:pre-wrap;background:#0c1210;border:1px solid #294738;border-radius:12px;padding:14px;overflow:auto}table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13px}th,td{border-bottom:1px solid #294738;text-align:left;padding:8px;vertical-align:top}th{color:#6cffb7}a{color:#6cffb7}ul{padding-left:22px}</style></head><body><main>${out.join('\n')}</main></body></html>`
}

function writeMarkdownHtml(file: string, title: string) {
  writeFileSync(file.replace(/\.md$/i, '.html'), markdownHtml(readFileSync(file, 'utf8'), title))
}


export default defineConfig({
  resolve: {
    alias: [{ find: '#platform-services', replacement: browserServices }],
  },
  server: {
    fs: { allow: [root] },
  },
  build: {
    manifest: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        try: resolve(__dirname, 'try.html'),
      },
    },
  },
  plugins: [
    {
      name: 'static-try-route',
      closeBundle() {
        // Vite emits try.html; static hosts need try/index.html for the clean /try URL used by the site.
        const dist = resolve(__dirname, 'dist')
        mkdirSync(resolve(dist, 'try'), { recursive: true })
        copyFileSync(resolve(dist, 'try.html'), resolve(dist, 'try/index.html'))
        // Publish the same inspectable artifacts that the submission archive carries.
        const evidence = resolve(dist, 'evidence')
        const proof = resolve(root, 'docs/proof')
        const freshBench = resolve(root, 'eval/out/bench.json')
        const bench = existsSync(freshBench) ? freshBench : resolve(root, 'docs/proof/bench.json')
        if (existsSync(proof)) {
          cpSync(proof, resolve(evidence, 'proof'), { recursive: true })
          for (const entry of readdirSync(resolve(evidence, 'proof'), { recursive: true })) {
            if (String(entry).endsWith('.md')) writeMarkdownHtml(resolve(evidence, 'proof', String(entry)), `Even Consult evidence · ${String(entry).replace(/\.md$/, '')}`)
          }
        }
        if (existsSync(bench)) copyFileSync(bench, resolve(evidence, 'bench.json'))
        const liveRunbook = resolve(root, 'docs/LIVE-VALIDATION.md')
        if (existsSync(liveRunbook)) {
          copyFileSync(liveRunbook, resolve(evidence, 'LIVE-VALIDATION.md'))
          writeMarkdownHtml(resolve(evidence, 'LIVE-VALIDATION.md'), 'Even Consult live-validation runbook')
        }
      },
    },
  ],
})
