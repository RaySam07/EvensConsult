import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve(__dirname, '../..')
const browserServices = resolve(root, 'apps/server/src/platform-services.browser.ts')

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
        const bench = resolve(root, 'eval/out/bench.json')
        if (existsSync(proof)) cpSync(proof, resolve(evidence, 'proof'), { recursive: true })
        if (existsSync(bench)) copyFileSync(bench, resolve(evidence, 'bench.json'))
        const liveRunbook = resolve(root, 'docs/LIVE-VALIDATION.md')
        if (existsSync(liveRunbook)) copyFileSync(liveRunbook, resolve(evidence, 'LIVE-VALIDATION.md'))
      },
    },
  ],
})
