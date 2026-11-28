#!/usr/bin/env node
// Builds a clean uploadable source archive from committed files only, then adds the generated .ehpk.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = join(root, 'dist')
const zipPath = join(outDir, 'EvenConsult-hackathon-submission.zip')
const ehpk = join(root, 'apps/glasses/out.ehpk')
if (!existsSync(ehpk)) throw new Error('apps/glasses/out.ehpk is missing; run npm run pack first')
mkdirSync(outDir, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'consult-submission-'))
const archive = join(work, 'source.tar')
const tree = join(work, 'tree')
mkdirSync(tree)

function run(cmd, args, cwd = root) {
  const r = execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  return String(r)
}

try {
  const commit = run('git', ['rev-parse', 'HEAD']).trim()
  const branch = run('git', ['branch', '--show-current']).trim()
  run('git', ['archive', '-o', archive, 'HEAD'])
  const posix = p => (process.platform === 'win32' ? p.replaceAll('\\', '/') : p)
  run('tar', [...(process.platform === 'win32' ? ['--force-local'] : []), '-xf', posix(archive), '-C', posix(tree)])
  mkdirSync(join(tree, 'apps/glasses'), { recursive: true })
  copyFileSync(ehpk, join(tree, 'apps/glasses/out.ehpk'))
  const manifest = [
    'Even Consult hackathon submission archive',
    `commit: ${commit}`,
    `branch: ${branch}`,
    `generated: ${new Date().toISOString()}`,
    '',
    'Built from git archive HEAD; node_modules, .git, .env files, .local state and generated web dist output are excluded.',
    'apps/glasses/out.ehpk is the generated Even Hub package and is intentionally included.',
    '',
    'Reproduce checks:',
    '  npm run setup',
    '  npm run verify',
    '  npm run verify:all',
    '',
    'Live Google/Notion/Anthropic validation requires credentials and is not implied by the zero-key demo artifacts.',
  ].join('\n')
  writeFileSync(join(tree, 'SUBMISSION_MANIFEST.txt'), manifest)
  rmSync(zipPath, { force: true })
  if (process.platform === 'win32') {
    // No zip/unzip on default Windows; system bsdtar writes zip from the .zip extension.
    const bsd = 'C:\\Windows\\System32\\tar.exe'
    run(bsd, ['-acf', zipPath, '.'], tree)
    const listing = run(bsd, ['-tf', zipPath])
    var listingText = listing
  } else {
    run('zip', ['-qr', zipPath, '.'], tree)
    var listingText = run('unzip', ['-Z1', zipPath])
  }
  const listing = listingText
  const forbidden = listing.split('\n').filter(line => /^(?:\.git|node_modules|\.env(?!\.example)|\.local)(?:\/|$)/.test(line))
  if (forbidden.length) throw new Error(`Forbidden archive entries:\n${forbidden.join('\n')}`)
  const bytes = readFileSync(zipPath)
  const sha = createHash('sha256').update(bytes).digest('hex')
  console.log(zipPath)
  console.log(`size: ${statSync(zipPath).size} bytes`)
  console.log(`sha256: ${sha}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
