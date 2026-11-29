import type { Sink } from './delivery'
import type { ReportsView } from '../../../packages/protocol/index'
import type { LabResult } from './engine/labs'
import type { Patient } from './engine/rules-data'
import type { MemoryStore, VisitRecord } from './memory-core'


/** A privacy-conscious audit event: metadata about decisions and deliveries, never transcript content. */
export interface AuditEvent {
  type: 'consent' | 'close-preview' | 'voice-edit' | 'approve' | 'delivery' | 'retry' | 'correct'
  patient: string
  writer?: string
  delivery?: string
  status?: string
  detail?: string
  ok?: boolean
  ids?: string[]
}

/**
 * Whether a spoken follow-up slot is free. `requested` is the lens form of the slot ("Tue 09:00"),
 * `suggestion` the first later free start that day ("09:30"). `source` keeps demo data from ever
 * passing as the doctor's real calendar.
 */
export interface AvailabilityResult {
  requested: string
  free: boolean
  suggestion?: string
  source: 'Calendar' | 'Demo'
}

/** Platform services the session needs. Node and the browser provide different implementations. */
export interface SessionServices {
  env: Record<string, string | undefined>
  writeSttPrompt(text: string): void
  memory: MemoryStore
  /** Patient labs known before the visit. Demo services read fixtures; real services read Gmail. */
  readLabs?(patientId: string): LabResult[]
  /** Reports the patient sent (Telegram, the studio), with DeepSeek's reading when configured. */
  readReports?(patientId: string): ReportsView | undefined
  /** A walk-in said who they are: the reports they brought move to their own record (with the reading). */
  moveReports?(from: string, to: string): ReportsView | undefined
  /** Next appointment facts. Real services use the cached Calendar read; demo falls back to the record. */
  readSchedule?(patient: Patient): { slot: string; reason: string; source: 'Calendar' | 'Record' }
  /** Last-visit facts when Notion is active. Return active=true with no visit when Notion has no page. */
  readLastVisit?(patient: Patient): { visit?: VisitRecord; source: 'Notion' | 'Memory'; active: boolean }
  /** Platform-specific demo sinks. When absent, the browser-safe no-op demo sinks are used. */
  demoSinks?(): Sink[]
  /** Real integration sinks, layered over demo fallback in Node. */
  sinks?(): Sink[]
  /** Append a local audit event when the platform supports it. */
  audit?(event: AuditEvent): void
  /**
   * Off unless configured (CONSULT_AVAILABILITY or /try?availability=demo). Resolves undefined on any
   * error or timeout: the lens then shows nothing and never claims a slot is free.
   */
  checkAvailability?(when: string): Promise<AvailabilityResult | undefined>
}
