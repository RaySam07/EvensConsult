// The reports desk: files arrive (Telegram, the studio, demo fixtures), get read, then reasoned over per patient.
// With DEEPSEEK_API_KEY (or OPENROUTER_API_KEY): deepseek-flash reads photos and PDFs, then reasons over them with thinking on.
// Without it: typed and PDF text is still read by plain rules and abnormal values are flagged; photos wait for a key.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import type { ReportFile, ReportsView } from '../../../packages/protocol/index'
import { coerceRead, groundInsight, nameMatches, parseReportText, READ_SYSTEM, REASON_SYSTEM, reasoningInput, rulesInsight, usable } from './engine/reports'
import { patients, type Patient } from './engine/rules-data'
import { repoRoot } from './engine/rules'
import { deepseekJson, deepseekReady, readModel, reasonModel } from './integrations/deepseek'
import type { FetchLike } from './integrations/http'
import { hardenFile } from './secure-file'

type Env = Record<string, string | undefined>


export const MAX_REPORT_BYTES = 15 * 1024 * 1024
export const REPORT_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
}
const FIXTURES = resolve(repoRoot, 'packages/fixtures/reports')

interface Stored {
  file: ReportFile
  bytes: Buffer
}

export class ReportDesk {
  private files = new Map<string, Stored>()
  private insights = new Map<string, ReportsView['insight']>()
  private errors = new Map<string, string>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private thinking = new Set<string>()
  private runs = new Map<string, number>()

  constructor(
    private env: Env,
    private fetchImpl: FetchLike,
    private onChange: (view: ReportsView) => void = () => {},
    /** Where uploads and the DeepSeek cache are kept; null keeps everything in memory. */
    private dir: string | null = env.MEMORY === 'off' ? null : resolve(repoRoot, '.local/reports'),
    private settleMs = 1200,
  ) {}

  get ai(): ReportsView['ai'] {
    return deepseekReady(this.env) ? 'deepseek' : 'off'
  }

  /**
   * A walk-in brought reports before saying who they are; now they have a record of their own. The files and the
   * reading move with them. The name printed on a report confirms them when it matches; a near miss ("Ryan" heard
   * for Rayan) does not drop a report they handed over themselves.
   */
  move(from: string, to: string): ReportsView {
    const target = patients.find(p => p.id === to)
    let moved = false
    for (const { file } of this.files.values()) {
      if (file.patient !== from) continue
      file.patient = to
      file.nameMatches = target && nameMatches(file.nameOnReport, target) ? true : undefined
      moved = true
    }
    if (moved) {
      const insight = this.insights.get(from)
      if (insight) this.insights.set(to, insight)
      this.insights.delete(from)
      this.changed(to)
      this.changed(from)
    }
    return this.view(to)
  }

  view(patient: string): ReportsView {
    return {
      patient,
      files: [...this.files.values()].map(s => s.file).filter(f => f.patient === patient),
      insight: this.insights.get(patient),
      ai: this.ai,
      thinking: this.thinking.has(patient) || undefined,
      error: this.errors.get(patient),
    }
  }

  bytes(id: string) {
    const s = this.files.get(id)
    return s && { bytes: s.bytes, mime: s.file.mime }
  }

  /** A new report for a patient. Returns at once; reading and reasoning continue in the background. */
  add(patientId: string, bytes: Buffer, mime: string, from: ReportFile['from'], title?: string, id: string = randomUUID()): ReportFile {
    if (!patients.some(p => p.id === patientId)) throw new Error(`unknown patient: ${patientId}`)
    if (!REPORT_TYPES[mime]) throw new Error('send a photo (JPEG, PNG, WebP), a PDF or text')
    if (bytes.length > MAX_REPORT_BYTES) throw new Error('report is larger than 15 MB')
    const file: ReportFile = { id, patient: patientId, title: title?.trim().slice(0, 60) || 'Report', kind: 'other', from, mime, status: 'reading', values: [] }
    this.files.set(id, { file, bytes })
    this.persist(id)
    this.changed(patientId)
    this.schedule(patientId) // held until every report is read; the read below schedules again
    void this.read(id).then(() => this.schedule(patientId)).catch(error => console.error('[reports] read failed:', error instanceof Error ? error.message : error))
    return file
  }

  /** The invented demo reports in packages/fixtures/reports, filed once at start-up. */
  loadDemo() {
    if (!existsSync(FIXTURES)) return
    for (const name of readdirSync(FIXTURES).filter(n => /\.(png|jpe?g|webp|pdf|txt)$/i.test(n))) {
      const id = `demo-${name.replace(/\.[^.]+$/, '')}`
      if (this.files.has(id)) continue
      const patientId = name.split('-')[0]
      const sidecar = resolve(FIXTURES, name.replace(/\.[^.]+$/, '.json'))
      const truth = existsSync(sidecar) ? (JSON.parse(readFileSync(sidecar, 'utf8')) as Partial<ReportFile>) : undefined
      const mime = Object.entries(REPORT_TYPES).find(([, ext]) => ext === extname(name).toLowerCase().replace('.jpeg', '.jpg'))?.[0] ?? 'image/png'
      const bytes = readFileSync(resolve(FIXTURES, name))
      if (!deepseekReady(this.env) && truth) {
        // No key: file the fixture's known contents, labelled as fixture data rather than a model read.
        const patient = patients.find(p => p.id === patientId)
        const file: ReportFile = { id, patient: patientId, title: truth.title ?? 'Report', kind: truth.kind ?? 'other', date: truth.date, from: 'demo', mime, status: 'read', readBy: 'fixture', values: truth.values ?? [], impression: truth.impression, nameOnReport: truth.nameOnReport }
        file.nameMatches = patient ? nameMatches(file.nameOnReport, patient) : undefined
        this.files.set(id, { file, bytes })
        this.schedule(patientId, 0)
      } else if (patients.some(p => p.id === patientId)) {
        this.add(patientId, bytes, mime, 'demo', truth?.title, id)
      }
    }
  }

  /** Waits until every report and the reasoning for a patient have settled (tests and scripts). */
  async settled(patientId: string, timeoutMs = 240_000) {
    const until = Date.now() + timeoutMs
    while (Date.now() < until) {
      const busy = this.view(patientId).files.some(f => f.status === 'reading') || this.thinking.has(patientId) || this.timers.has(patientId)
      if (!busy) return this.view(patientId)
      await new Promise(r => setTimeout(r, 25))
    }
    throw new Error('reports did not settle')
  }

  private patient(id: string): Patient {
    return patients.find(p => p.id === id)!
  }

  private changed(patientId: string) {
    this.onChange(this.view(patientId))
  }

  private async read(id: string) {
    const stored = this.files.get(id)
    if (!stored) return
    const { file, bytes } = stored
    try {
      let text: string | undefined
      if (file.mime === 'application/pdf') text = await pdfText(bytes)
      if (file.mime === 'text/plain') text = bytes.toString('utf8')
      if (file.mime === 'application/pdf' && text !== undefined && text.trim().length < 30) throw new Error('this PDF is a scan with no text: send a photo of the page instead')
      if (text !== undefined && !text.trim()) throw new Error('the file is empty')
      let read: ReturnType<typeof coerceRead>
      // the prompt is part of the key: a better reader reads again
      const readKey = Buffer.concat([bytes, Buffer.from(READ_SYSTEM)])
      const cached = this.cache<ReturnType<typeof coerceRead>>('read', readKey)
      if (cached && deepseekReady(this.env)) {
        read = cached
        file.readBy = 'deepseek'
      } else if (deepseekReady(this.env)) {
        const user =
          text !== undefined
            ? `The report text:\n\n${text.slice(0, 20_000)}`
            : [
                { type: 'image_url' as const, image_url: { url: `data:${file.mime};base64,${bytes.toString('base64')}`, detail: 'high' as const } },
                { type: 'text' as const, text: 'Read this report.' },
              ]
        // A full check-up runs to 80 or more rows: room for all of them.
        const reply = await deepseekJson<Record<string, unknown>>(this.env, this.fetchImpl, { job: 'read', model: readModel(this.env), system: READ_SYSTEM, user, thinking: false, maxTokens: 9000, timeoutMs: 120_000 })
        read = coerceRead(reply.json)
        file.readBy = 'deepseek'
        this.cache('read', readKey, read)
      } else if (text !== undefined) {
        read = { ...parseReportText(text), nameOnReport: undefined }
        file.readBy = 'text'
      } else {
        throw new Error('reading photos needs DeepSeek: add DEEPSEEK_API_KEY or OPENROUTER_API_KEY')
      }
      // The report's own title beats a file name like IMG_2034; a generic one keeps the name it was sent with.
      const generic = ['Blood test', 'Imaging report', 'Scan image', 'Report'].includes(read.title)
      Object.assign(file, read, { title: !generic || file.title === 'Report' || file.from === 'demo' ? read.title : file.title })
      file.nameMatches = nameMatches(file.nameOnReport, this.patient(file.patient))
      file.status = read.kind === 'scan' ? 'scan-only' : 'read'
    } catch (e) {
      file.status = 'failed'
      file.error = (e as Error).message
    }
    this.persist(id)
    this.changed(file.patient)
  }

  private schedule(patientId: string, ms = this.settleMs) {
    clearTimeout(this.timers.get(patientId))
    this.timers.set(patientId, setTimeout(() => {
      this.timers.delete(patientId)
      void this.reason(patientId)
    }, ms))
  }

  /** Reasons over every usable report of a patient. A newer run replaces an older one that is still thinking. */
  private async reason(patientId: string) {
    const files = this.view(patientId).files
    if (files.some(f => f.status === 'reading')) return
    const run = (this.runs.get(patientId) ?? 0) + 1
    this.runs.set(patientId, run)
    this.errors.delete(patientId)
    if (!usable(files).length) {
      this.insights.delete(patientId)
      this.changed(patientId)
      return
    }
    if (!deepseekReady(this.env)) {
      this.insights.set(patientId, rulesInsight(files))
      this.changed(patientId)
      return
    }
    const patient = this.patient(patientId)
    const input = reasoningInput(patient, files, new Date().toISOString().slice(0, 10))
    const key = JSON.stringify({ ...input, today: undefined, model: reasonModel(this.env), prompt: REASON_SYSTEM })
    const known = this.cache<ReportsView['insight']>('insight', key)
    if (known) {
      this.insights.set(patientId, known)
      this.changed(patientId)
      return
    }
    this.insights.set(patientId, this.insights.get(patientId) ?? rulesInsight(files))
    this.thinking.add(patientId)
    this.changed(patientId)
    try {
      const reply = await deepseekJson<Record<string, unknown>>(this.env, this.fetchImpl, {
        job: 'reason',
        model: reasonModel(this.env),
        system: REASON_SYSTEM,
        user: JSON.stringify(input),
        thinking: true,
        // Low effort on the flash model: about 13 s and $0.002 per patient, the same findings as v4-pro at high effort.
        effort: (this.env.DEEPSEEK_EFFORT as 'low' | 'high' | 'max') || 'low',
        reasoningTokens: Number(this.env.DEEPSEEK_REASONING_TOKENS) || undefined,
        maxTokens: 10_000,
        timeoutMs: 90_000,
      })
      if (this.runs.get(patientId) !== run) return
      const insight = groundInsight(reply.json, patient, files, reply.model)
      this.insights.set(patientId, insight)
      this.cache('insight', key, insight)
    } catch (e) {
      if (this.runs.get(patientId) !== run) return
      this.errors.set(patientId, (e as Error).message)
      this.insights.set(patientId, rulesInsight(files))
    } finally {
      if (this.runs.get(patientId) === run) this.thinking.delete(patientId)
    }
    this.changed(patientId)
  }

  /** Content-keyed cache, so a restart never pays DeepSeek twice for the same report or the same reasoning input. */
  private cache<T>(kind: 'read' | 'insight', input: Buffer | string, value?: T): T | undefined {
    if (!this.dir) return
    const path = resolve(this.dir, 'cache', `${createHash('sha256').update(input).digest('hex').slice(0, 32)}.${kind}.json`)
    try {
      if (value === undefined) return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined
      mkdirSync(resolve(this.dir, 'cache'), { recursive: true })
      writeFileSync(path, JSON.stringify(value), { mode: 0o600 })
      hardenFile(path)
    } catch {
      // No cache: the next run asks again.
    }
  }

  private persist(id: string) {
    if (!this.dir) return
    const s = this.files.get(id)
    if (!s || s.file.from === 'demo') return
    try {
      mkdirSync(this.dir, { recursive: true })
      const base = resolve(this.dir, s.file.id)
      if (!existsSync(base + REPORT_TYPES[s.file.mime])) {
        writeFileSync(base + REPORT_TYPES[s.file.mime], s.bytes, { mode: 0o600 })
        hardenFile(base + REPORT_TYPES[s.file.mime])
      }
      writeFileSync(base + '.json', JSON.stringify(s.file, null, 2), { mode: 0o600 })
      hardenFile(base + '.json')
    } catch {
      // Keeping a copy on disk is a convenience; the visit carries on from memory.
    }
  }

  /** Reports saved by earlier runs on this machine. */
  restore() {
    if (!this.dir || !existsSync(this.dir)) return
    for (const name of readdirSync(this.dir).filter(n => n.endsWith('.json'))) {
      try {
        const file = JSON.parse(readFileSync(resolve(this.dir, name), 'utf8')) as ReportFile
        const path = resolve(this.dir, file.id + REPORT_TYPES[file.mime])
        if (!existsSync(path) || !patients.some(p => p.id === file.patient)) continue
        this.files.set(file.id, { file, bytes: readFileSync(path) })
      } catch {
        // A damaged entry is skipped, not fatal.
      }
    }
    for (const p of new Set([...this.files.values()].map(s => s.file.patient))) this.schedule(p, 0)
  }
}

async function pdfText(bytes: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  const { text } = await extractText(pdf, { mergePages: true })
  return Array.isArray(text) ? text.join('\n') : text
}
