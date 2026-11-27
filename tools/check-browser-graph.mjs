#!/usr/bin/env node
// Fail the build if the zero-install /try bundle contains the Node server graph.
// Sourcemaps are enabled for the site build, so the Rollup inputs are inspectable here.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'apps/site/dist')

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

const forbidden = [
  /apps\/server\/src\/platform-services\.ts$/,
  /apps\/server\/src\/node-services\.ts$/,
  /apps\/server\/src\/memory\.ts$/,
  /apps\/server\/src\/delivery-node\.ts$/,
  /apps\/server\/src\/stt\.ts$/,
  /apps\/server\/src\/index\.ts$/,
  /apps\/server\/src\/engine\/rules\.ts$/,
  /apps\/server\/src\/integrations\/runtime\.ts$/,
  /apps\/server\/src\/integrations\/google\.ts$/,
  /apps\/server\/src\/integrations\/notion\.ts$/,
]

const problems = []
let inputs = 0
for (const file of files(dist)) {
  const rel = relative(dist, file).replaceAll('\\', '/')
  if (file.endsWith('.js')) {
    const text = readFileSync(file, 'utf8')
    if (/node:(fs|path|os|crypto|http|https|net|tls|worker_threads|child_process)/.test(text)) problems.push(`${rel}: node builtin specifier in emitted JavaScript`)
  }
  if (!file.endsWith('.js.map')) continue
  const map = JSON.parse(readFileSync(file, 'utf8'))
  for (const source of map.sources ?? []) {
    const normalized = source.replaceAll('\\', '/')
    if (!normalized.includes('apps/server/src/') && !normalized.includes('../server/src/')) continue
    inputs++
    const hit = forbidden.find(pattern => pattern.test(normalized))
    if (hit) problems.push(`${rel}: forbidden browser input ${normalized}`)
  }
}

if (!inputs) problems.push('no server engine inputs found in the /try sourcemaps; the check is not proving the browser graph')
if (problems.length) {
  console.error('Browser graph leak check failed:')
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}
console.log(`browser graph clean (${inputs} server-engine source inputs, no Node-only files)`)
