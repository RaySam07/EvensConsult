// The document reader: a lab report, a letter, a medicine box or list, read into structured facts.
// The model only READS here. It returns what is printed, in a fixed schema, and Consult's own rules
// decide what matters (the same rules that read speech). Clinical photos are never sent.
//
// READER=off (default)  nothing is sent; the studio says reading is off
// READER=mock           a recorded reading from eval/documents/<file>.read.json, for the demo and tests
// READER=on             read live; costs money per document. With OPENROUTER_API_KEY (in .local/.env) it reads
//                       with DeepSeek V4.1 Flash through OpenRouter; otherwise with Claude (ANTHROPIC_API_KEY or
//                       an `ant auth login` profile). READER_PROVIDER=anthropic|openrouter picks one explicitly.
import { existsSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { DocKind } from '../../../../packages/protocol/index'
import { repoRoot } from '../engine/rules'
import { DEEPSEEK_MODEL, DEEPSEEK_PRICE, callJson, hasOpenRouterKey, type FetchLike, type Part } from '../llm/openrouter'

export const READER_MODEL = 'claude-opus-5-5'
/** Claude Opus 5.5, US dollars per token */
const PRICE = { input: 4 / 1e6, output: 20 / 1e6 }

export type ReaderProvider = 'anthropic' | 'openrouter'
export function readerProvider(env: NodeJS.ProcessEnv = process.env): ReaderProvider {
  if (env.READER_PROVIDER === 'anthropic' || env.READER_PROVIDER === 'openrouter') return env.READER_PROVIDER
  return hasOpenRouterKey(env) ? 'openrouter' : 'anthropic'
}

export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'] as const
export type MediaType = (typeof MEDIA_TYPES)[number]
/** the API's limits: 5 MB per image, 32 MB per request */
export const MAX_BYTES = { image: 5 * 1024 * 1024, pdf: 30 * 1024 * 1024 }

const item = { quote: z.string().describe('the exact printed words for this item, under 60 characters') }
export const ReadSchema = z.object({
  kind: z.enum(['lab_report', 'letter', 'medicine_box', 'medicine_list', 'clinical_photo', 'other']),
  patient_name: z.string().nullable().describe('the patient name printed on the document, or null'),
  patient_dob: z.string().nullable().describe('date of birth as YYYY-MM-DD, or null'),
  date: z.string().nullable().describe('the date of the document or sample as YYYY-MM-DD, or null'),
  results: z.array(
    z.object({
      name: z.string(),
      value: z.number(),
      value2: z.number().nullable().describe('the second number of a blood pressure (diastolic), else null'),
      unit: z.string().nullable(),
      date: z.string().nullable().describe('YYYY-MM-DD if this result has its own date'),
      ...item,
    }),
  ),
  medicines: z.array(
    z.object({
      name: z.string(),
      dose: z.string().nullable(),
      frequency: z.string().nullable(),
      status: z.enum(['current', 'new', 'stopped']).nullable().describe("'stopped' or 'new' only when the document says so"),
      ...item,
    }),
  ),
  allergies: z.array(z.object({ term: z.string(), reaction: z.string().nullable(), ...item })),
  conditions: z.array(z.object({ name: z.string(), ...item })),
  unreadable: z.boolean().describe('true when most of the document cannot be read'),
})
export type ReadResult = z.infer<typeof ReadSchema>

export const SYSTEM = `You read one medical document for a GP's consultation assistant and return only what is printed on it, in the given schema.
Copy names, numbers, units and dates exactly as printed; write dates as YYYY-MM-DD.
Do not interpret, diagnose, advise or guess. Leave out anything you cannot read clearly, and set unreadable to true if most of the document cannot be read.
results: laboratory or observation values with their units and the date they were taken.
medicines: each medicine named, with dose and frequency; status "stopped" only when the document says it was stopped, "new" when it says it was started.
allergies: only those stated as allergies or adverse reactions.
conditions: diagnoses or problems listed as the patient's own.
If the image shows a person, skin, a wound or any part of the body rather than a document or medicine packaging, set kind to "clinical_photo" and leave every list empty.`

export interface Upload {
  name: string
  mime: string
  bytes: Buffer
  /** what the doctor said it is; "clinical_photo" is never sent */
  kind?: DocKind
}

export type ReaderMode = 'off' | 'mock' | 'on'
export function readerMode(env: NodeJS.ProcessEnv = process.env): ReaderMode {
  return env.READER === 'on' ? 'on' : env.READER === 'mock' ? 'mock' : 'off'
}

export type ReadOutcome =
  | { status: 'read'; read: ReadResult; by: 'live' | 'mock'; usd: number; estimate: boolean; model?: string }
  | { status: 'photo' }
  | { status: 'off' | 'failed'; error: string; usd?: number }

/** Is this a file we can send, and is it small enough? */
export function checkUpload(u: Upload): string | undefined {
  if (!(MEDIA_TYPES as readonly string[]).includes(u.mime)) return 'Only JPEG, PNG, GIF, WebP images and PDF documents can be read.'
  if (u.mime === 'application/pdf' ? u.bytes.length > MAX_BYTES.pdf : u.bytes.length > MAX_BYTES.image) return 'File too large to read (images up to 5 MB, PDFs up to 30 MB).'
}

/** Image size from the file header (PNG, JPEG), to estimate tokens. */
function imageSize(b: Buffer): { w: number; h: number } | undefined {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length - 9; ) {
      if (b[i] !== 0xff) return
      const marker = b[i + 1]
      const len = b.readUInt16BE(i + 2)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }
      i += 2 + len
    }
  }
}

/**
 * What one read would cost before it is sent: images are resized by the API to about 1.15 megapixels
 * (≈ w×h/750 tokens, at most ~1,600); a PDF page is about 2,000 tokens (text plus the page image).
 * Output is the JSON plus adaptive thinking at medium effort, about 1,500 tokens.
 */
export function estimate(u: Upload, provider: ReaderProvider = readerProvider()): { inputTokens: number; outputTokens: number; usd: number } {
  const pages = u.mime === 'application/pdf' ? Math.max(1, (u.bytes.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length) : 0
  let doc = 1600
  if (pages) doc = pages * 2000
  else {
    const s = imageSize(u.bytes)
    if (s) doc = Math.min(1600, Math.ceil((s.w * s.h) / 750))
  }
  const inputTokens = doc + 700
  const outputTokens = 1500
  const price = provider === 'openrouter' ? DEEPSEEK_PRICE : PRICE
  // OpenRouter's OCR for PDF pages: $2 per 1,000 pages
  const ocr = provider === 'openrouter' ? pages * 0.002 : 0
  return { inputTokens, outputTokens, usd: inputTokens * price.input + outputTokens * price.output + ocr }
}

/** The same reading through OpenRouter (DeepSeek): the image as a data URL, a PDF through OpenRouter's OCR. */
export function openRouterParts(u: Upload, today: string): Part[] {
  const data = `data:${u.mime};base64,${u.bytes.toString('base64')}`
  const doc: Part = u.mime === 'application/pdf' ? { type: 'file', file: { filename: basename(u.name), file_data: data } } : { type: 'image_url', image_url: { url: data } }
  const hint = u.kind && u.kind !== 'other' ? ` The doctor says it is a ${u.kind.replace(/_/g, ' ')}.` : ''
  return [doc, { type: 'text', text: `Read this document. Today is ${today}.${hint} Answer only with the JSON.` }]
}

/** The request, exactly as it goes to the API (tests check its shape). */
export function buildRequest(u: Upload, today: string) {
  const source = { type: 'base64' as const, data: u.bytes.toString('base64') }
  const block =
    u.mime === 'application/pdf'
      ? { type: 'document' as const, source: { ...source, media_type: 'application/pdf' as const } }
      : { type: 'image' as const, source: { ...source, media_type: u.mime as Exclude<MediaType, 'application/pdf'> } }
  const hint = u.kind && u.kind !== 'other' ? ` The doctor says it is a ${u.kind.replace(/_/g, ' ')}.` : ''
  return {
    model: READER_MODEL,
    max_tokens: 16000,
    // a declined request is re-run on a fallback model inside the same call
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default' as const,
    output_config: { effort: 'medium' as const, format: betaZodOutputFormat(ReadSchema) },
    system: SYSTEM,
    messages: [{ role: 'user' as const, content: [block, { type: 'text' as const, text: `Read this document. Today is ${today}.${hint}` }] }],
  }
}

/** The recorded reading for a demo file: eval/documents/<file name>.read.json (hand-written, not from Claude). */
export function mockReading(name: string): ReadResult | undefined {
  const file = resolve(repoRoot, 'eval/documents', `${basename(name)}.read.json`)
  if (!existsSync(file)) return
  const parsed = ReadSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')))
  return parsed.success ? parsed.data : undefined
}

let shared: Anthropic | undefined

/** Read one document. A clinical photo is attached without being sent anywhere. */
export async function readDocument(u: Upload, opts: { mode?: ReaderMode; today?: string; client?: Anthropic; provider?: ReaderProvider; fetch?: FetchLike } = {}): Promise<ReadOutcome> {
  if (u.kind === 'clinical_photo') return { status: 'photo' }
  const bad = checkUpload(u)
  if (bad) return { status: 'failed', error: bad }
  const mode = opts.mode ?? readerMode()
  const provider = opts.provider ?? (opts.client ? 'anthropic' : readerProvider())
  const cost = estimate(u, provider)
  const today = opts.today ?? new Date().toISOString().slice(0, 10)
  if (mode === 'off') return { status: 'off', error: `Document reading is off. Set READER=on to read it (about $${cost.usd.toFixed(3)} for this file).`, usd: cost.usd }
  if (mode === 'mock') {
    const read = mockReading(u.name)
    return read ? { status: 'read', read, by: 'mock', usd: cost.usd, estimate: true } : { status: 'failed', error: 'No recorded reading for this file (READER=mock).' }
  }
  if (provider === 'openrouter') {
    const r = await callJson({ system: SYSTEM, content: openRouterParts(u, today), schemaName: 'document_reading', schema: ReadSchema, model: process.env.READER_MODEL ?? DEEPSEEK_MODEL, maxTokens: 4000 }, { fetch: opts.fetch })
    if (!r.ok) return { status: 'failed', error: r.error, usd: r.usd }
    if (r.data.kind === 'clinical_photo') return { status: 'photo' }
    return { status: 'read', read: r.data, by: 'live', usd: r.usd, estimate: false, model: r.model }
  }
  let client: Anthropic
  try {
    // credentials as the SDK finds them: ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile
    client = opts.client ?? (shared ??= new Anthropic())
  } catch {
    return { status: 'off', error: 'READER=on needs Claude credentials: ANTHROPIC_API_KEY, or `ant auth login`.', usd: cost.usd }
  }
  try {
    const msg = await client.beta.messages.parse(buildRequest(u, today))
    const usd = msg.usage.input_tokens * PRICE.input + msg.usage.output_tokens * PRICE.output
    if (msg.stop_reason === 'refusal') return { status: 'failed', error: 'Claude declined to read this document.', usd }
    if (msg.stop_reason === 'max_tokens') return { status: 'failed', error: 'The reading was cut off; try a clearer or shorter document.', usd }
    const parsed = ReadSchema.safeParse(msg.parsed_output)
    if (!parsed.success) return { status: 'failed', error: 'Claude did not return a readable answer.', usd }
    if (parsed.data.kind === 'clinical_photo') return { status: 'photo' }
    return { status: 'read', read: parsed.data, by: 'live', usd, estimate: false, model: READER_MODEL }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { status: 'failed', error: 'The API key was rejected.' }
    if (e instanceof Anthropic.RateLimitError) return { status: 'failed', error: 'Rate limited by the API; try again shortly.' }
    if (e instanceof Anthropic.BadRequestError) return { status: 'failed', error: `The API could not take this file: ${e.message}` }
    if (e instanceof Anthropic.APIError) return { status: 'failed', error: `API error ${e.status ?? ''}`.trim() }
    // the SDK found no key, token or profile: nothing was sent
    if (e instanceof Error && /authentication method/i.test(e.message)) return { status: 'off', error: 'READER=on needs Claude credentials: ANTHROPIC_API_KEY, or `ant auth login`.', usd: cost.usd }
    return { status: 'failed', error: 'Could not reach the API.' }
  }
}
