// Where the one-tap outputs would go. Real track-app integrations plug in here;
// the demo sink records the exact payload on the clinic machine instead of claiming a send.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Delivery, DeliveryStatus, VisitOutputs } from '../../../packages/protocol/index'
import { repoRoot, type Patient } from './engine/rules'

export interface Sink {
  id: Delivery['id']
  deliver(o: VisitOutputs, p: Patient): Promise<{ status: Exclude<DeliveryStatus, 'pending'>; detail?: string; url?: string }>
}

function payload(o: VisitOutputs, p: Patient, id: Delivery['id']) {
  const item = id === 'note' ? o.note : id === 'followup' ? o.followup : id === 'letter' ? o.letter : o.orders
  return { patient: { id: p.id, name: p.name, email: p.email }, item: id, payload: item }
}

function writeOutbox(o: VisitOutputs, p: Patient, id: Delivery['id']) {
  if (process.env.MEMORY === 'off') return
  try {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const dir = resolve(repoRoot, '.local/outbox', `${stamp}-${p.id}`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(resolve(dir, `${id}.json`), JSON.stringify(payload(o, p, id), null, 2))
  } catch {
    // A failed local note of the payload is not a failed delivery.
  }
}

function demoSink(id: Delivery['id']): Sink {
  return {
    id,
    async deliver(o, p) {
      writeOutbox(o, p, id)
      return { status: 'demo' }
    },
  }
}

export function demoSinks(): Sink[] {
  return (['note', 'followup', 'letter', 'orders'] as const).map(demoSink)
}
