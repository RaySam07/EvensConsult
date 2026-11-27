// Isomorphic delivery types and the zero-key demo fallback. The Node implementation
// that records the exact payload in .local/outbox lives in delivery-node.ts.
import type { Delivery, DeliveryStatus, VisitOutputs } from '../../../packages/protocol/index'
import type { Patient } from './engine/rules-data'

export interface Sink {
  id: Delivery['id']
  deliver(o: VisitOutputs, p: Patient): Promise<{ status: Exclude<DeliveryStatus, 'pending'>; detail?: string; url?: string }>
}

export function payload(o: VisitOutputs, p: Patient, id: Delivery['id']) {
  const item = id === 'note' ? o.note : id === 'followup' ? o.followup : id === 'letter' ? o.letter : o.orders
  return { patient: { id: p.id, name: p.name, email: p.email }, item: id, payload: item }
}

function demoSink(id: Delivery['id']): Sink {
  return {
    id,
    async deliver() {
      return { status: 'demo' }
    },
  }
}

/** Browser-safe demo sinks: honestly report demo without touching the filesystem. */
export function demoSinks(): Sink[] {
  return (['note', 'followup', 'letter', 'orders'] as const).map(demoSink)
}
