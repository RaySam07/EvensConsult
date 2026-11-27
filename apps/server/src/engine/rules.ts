// Node-only rule helpers. The data itself is isomorphic and lives in rules-data.ts;
// this file is the only part of the rules module that may touch the filesystem.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
export const repoRoot = resolve(here, '../../../..')

export function loadJson<T>(rel: string): T {
  return JSON.parse(readFileSync(resolve(repoRoot, rel), 'utf8')) as T
}

export * from './rules-data'
