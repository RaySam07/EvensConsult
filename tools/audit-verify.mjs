#!/usr/bin/env node
// Verify the local privacy-conscious audit chain. Prints metadata counts only, never transcript content.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const file = process.env.CONSULT_AUDIT_FILE ?? resolve(root, '.local/audit.jsonl')
if (!existsSync(file)) {
  console.log(`No audit log at ${file}. Zero-key replay with MEMORY=off intentionally does not write one.`)
  process.exit(0)
}

const forbidden = ['transcript', 'soap', 'letterBody', 'body', 'text']
let previous = 'genesis'
const entries = []
let lineNumber = 0
try {
  for (const line of readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)) {
    lineNumber++
    const parsed = JSON.parse(line)
    const { previous: seen, hash, ...entry } = parsed
    const expected = createHash('sha256').update(`${previous}:${JSON.stringify(entry)}`).digest('hex')
    if (seen !== previous || hash !== expected) throw new Error(`line ${lineNumber}: hash chain mismatch`)
    for (const key of forbidden) if (key in entry) throw new Error(`line ${lineNumber}: forbidden content field ${key}`)
    entries.push(entry)
    previous = hash
  }
} catch (error) {
  console.error(`audit invalid: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}

const counts = {}
const writers = {}
for (const entry of entries) {
  counts[entry.type] = (counts[entry.type] ?? 0) + 1
  if (entry.writer) writers[entry.writer] = (writers[entry.writer] ?? 0) + 1
}
console.log(`audit valid: ${entries.length} events`)
console.log(`events: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' · ') || 'none'}`)
console.log(`writers: ${Object.entries(writers).map(([k, v]) => `${k}=${v}`).join(' · ') || 'none recorded'}`)
console.log(`tail: ${previous.slice(0, 16)}`)
