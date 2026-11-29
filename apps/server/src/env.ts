// Minimal dotenv loader: one less runtime dependency, and never overrides a real environment variable.
// Reads .env and apps/server/.env, then .local/.env (git-ignored private keys, e.g. OPENROUTER_API_KEY).
// Values are never logged.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')

function load(file: string) {
  if (!existsSync(file)) return
  for (const raw of readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/)
    if (!match) continue
    const [, key, rest] = match
    if (process.env[key] !== undefined) continue
    let value = rest.trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
    process.env[key] = value
  }
}

// Hermetic runs (sandboxes, proofs, smoke) set CONSULT_DOTENV=off so a developer's live keys never leak in.
if (process.env.CONSULT_DOTENV !== 'off') {
  load(resolve(root, '.env'))
  load(resolve(root, 'apps/server/.env'))
  load(resolve(root, '.local/.env'))
}
