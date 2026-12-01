// Render review stills at given seconds, bundling once: node scripts/stills.mjs 1.6 4.5 8 ...
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { bundle } from '@remotion/bundler'
import { renderStill, selectComposition } from '@remotion/renderer'

const root = resolve(import.meta.dirname, '..')
const chrome = process.env.REMOTION_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browserExecutable = existsSync(chrome) ? chrome : null
const serveUrl = await bundle({ entryPoint: resolve(root, 'src/index.ts') })
const composition = await selectComposition({ serveUrl, id: process.env.COMP ?? 'Launch', browserExecutable })
mkdirSync(resolve(root, 'out/stills'), { recursive: true })
for (const s of process.argv.slice(2)) {
  const frame = Math.round(Number(s) * composition.fps)
  const output = resolve(root, `out/stills/t${String(s).replace('.', '_')}.jpg`)
  await renderStill({ serveUrl, composition, frame, output, imageFormat: 'jpeg', jpegQuality: 80, scale: 0.5, browserExecutable })
  console.log(output)
}
