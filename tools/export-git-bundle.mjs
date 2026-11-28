#!/usr/bin/env node
// Export a complete-history recovery bundle when GitHub is unavailable.
// Refuses to export if any reachable revision contains high-confidence secret patterns.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(root, 'dist/EvensConsult-local-main.bundle')
const pattern = 'sk-ant-api03-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|ya29\\.[0-9A-Za-z_-]{20,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|xox[baprs]-[0-9A-Za-z-]{20,}'
const excludes = ['*.png', '*.jpg', '*.jpeg', '*.gif', '*.mp4', '*.woff', '*.woff2', '*.ehpk', '*.zip'].flatMap(x => [':(exclude)' + x])

function git(args, allowFailure = false) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  if (r.status !== 0 && !allowFailure) throw new Error(`git ${args.join(' ')} failed: ${r.stderr || r.stdout}`)
  return r
}

const revs = git(['rev-list', '--all']).stdout.trim().split('\n').filter(Boolean)
const hits = []
for (const rev of revs) {
  const r = git(['grep', '-I', '-E', pattern, rev, '--', '.', ...excludes], true)
  if (r.status === 0) hits.push(...r.stdout.trim().split('\n').filter(Boolean).slice(0, 3))
  else if (r.status !== 1) throw new Error(`secret scan failed at ${rev}: ${r.stderr || r.stdout}`)
}
if (hits.length) throw new Error(`possible secrets in reachable history; bundle export refused:\n${hits.join('\n')}`)

mkdirSync(resolve(root, 'dist'), { recursive: true })
const created = git(['bundle', 'create', out, '--all'], true)
if (created.status !== 0) throw new Error(created.stderr || created.stdout)
const verified = git(['bundle', 'verify', out], true)
if (verified.status !== 0) throw new Error(verified.stderr || verified.stdout)
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
writeFileSync(resolve(root, 'dist/GIT-BUNDLE-README.txt'), `EvensConsult complete-history recovery bundle\n\nCreated from HEAD: ${head}\nRevisions scanned for high-confidence secret patterns: ${revs.length}\nSecret scan result: no matches\n\nRestore example:\n  git clone EvensConsult-local-main.bundle EvensConsult-restored\n\nOr fetch selected refs into an existing repository, then push them to GitHub when access is restored. The bundle contains committed git history only; it does not contain untracked .env or .local state.\n`)
console.log(`${out}\nsecret-scan=clean revisions=${revs.length}\n${verified.stdout.trim().split('\n').at(-1)}`)
