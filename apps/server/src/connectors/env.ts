// Reads apps/server/.env (git-ignored) into process.env once, without overriding real environment variables.
// Keys never reach the glasses or the browser: every call to an outside service goes through this server.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ENV_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../../.env')

export function loadEnv(file = ENV_FILE) {
  if (!existsSync(file)) return
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const i = line.indexOf('=')
    if (i < 1) continue
    const key = line.slice(0, i).trim()
    let value = line.slice(i + 1).trim()
    if (!/^["']/.test(value)) value = value.replace(/\s+#.*$/, '') // trailing comment
    value = value.replace(/^(["'])(.*)\1$/, '$2')
    if (value && process.env[key] === undefined) process.env[key] = value
  }
}

export const env = (k: string) => (process.env[k] ?? '').trim()
