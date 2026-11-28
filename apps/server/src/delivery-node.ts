// Node demo delivery: record exactly what would have been sent, without claiming a send.
import { mkdirSync, writeFileSync } from 'node:fs'
import { hardenDir, hardenFile } from './secure-file'
import { resolve } from 'node:path'
import type { Delivery, VisitOutputs } from '../../../packages/protocol/index'
import { payload, type Sink } from './delivery'
import { repoRoot, type Patient } from './engine/rules'

function writeOutbox(o: VisitOutputs, p: Patient, id: Delivery['id']) {
  if (process.env.MEMORY === 'off') return
  try {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const dir = resolve(repoRoot, '.local/outbox', `${stamp}-${p.id}`)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    hardenDir(dir)
    writeFileSync(resolve(dir, `${id}.json`), JSON.stringify(payload(o, p, id), null, 2), { mode: 0o600 })
    hardenFile(resolve(dir, `${id}.json`))
  } catch {
    // A failed local note of the payload is not a failed delivery.
  }
}

function nodeDemoSink(id: Delivery['id']): Sink {
  return {
    id,
    async deliver(o, p) {
      writeOutbox(o, p, id)
      return { status: 'demo' }
    },
  }
}

export function nodeDemoSinks(): Sink[] {
  return (['note', 'followup', 'letter', 'orders'] as const).map(nodeDemoSink)
}
