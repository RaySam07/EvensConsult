// OpenRouter (OpenAI-compatible chat completions) for the reader and the letter writer, used with DeepSeek.
// Only schema-checked JSON comes back. Providers that keep or train on prompts are excluded
// (data_collection: "deny"), and only providers that honour the JSON schema are used.
import { z } from 'zod'

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
/** DeepSeek V4.1 Flash: reads images, honours JSON schemas; $0.05 / $0.57 per million tokens (OpenRouter list, 28 Nov 2026) */
export const DEEPSEEK_MODEL = 'deepseek/deepseek-v4.1-flash'
export const DEEPSEEK_PRICE = { input: 0.05 / 1e6, output: 0.57 / 1e6 }

export type Part =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'file'; file: { filename: string; file_data: string } }

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>

export interface JsonCall<T extends z.ZodType> {
  model?: string
  system: string
  content: Part[]
  schemaName: string
  schema: T
  /** PDFs: OpenRouter's file parser; "mistral-ocr" also reads scanned pages ($2 per 1,000 pages) */
  pdfEngine?: 'mistral-ocr' | 'cloudflare-ai' | 'native'
  maxTokens?: number
}

export type JsonResult<T> =
  | { ok: true; data: T; usd: number; model: string; tokens: { input: number; output: number } }
  | { ok: false; error: string; usd?: number }

/** A JSON schema the strict mode accepts: every property required, no extras, at every level. */
export function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'any' }) as Record<string, unknown>
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (!node || typeof node !== 'object') return node
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node)) if (k !== '$schema') o[k] = walk(v)
    if (o.type === 'object' && o.properties && typeof o.properties === 'object') {
      o.required = Object.keys(o.properties as object)
      o.additionalProperties = false
    }
    return o
  }
  return walk(js) as Record<string, unknown>
}

export function hasOpenRouterKey(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.OPENROUTER_API_KEY?.trim()
}

/** One chat completion that must come back as JSON matching `schema`. */
export async function callJson<T extends z.ZodType>(call: JsonCall<T>, opts: { fetch?: FetchLike; key?: string } = {}): Promise<JsonResult<z.infer<T>>> {
  const key = opts.key ?? process.env.OPENROUTER_API_KEY?.trim()
  if (!key) return { ok: false, error: 'No OpenRouter key: put OPENROUTER_API_KEY in .local/.env.' }
  const model = call.model ?? process.env.LLM_MODEL ?? DEEPSEEK_MODEL
  const body = {
    model,
    max_tokens: call.maxTokens ?? 4000,
    messages: [
      { role: 'system', content: call.system },
      { role: 'user', content: call.content },
    ],
    response_format: { type: 'json_schema', json_schema: { name: call.schemaName, strict: true, schema: strictSchema(call.schema) } },
    provider: { require_parameters: true, data_collection: 'deny' },
    ...(call.content.some(p => p.type === 'file') ? { plugins: [{ id: 'file-parser', pdf: { engine: call.pdfEngine ?? 'mistral-ocr' } }] } : {}),
  }
  const doFetch = opts.fetch ?? (fetch as unknown as FetchLike)
  let res: Awaited<ReturnType<FetchLike>>
  try {
    res = await doFetch(OPENROUTER_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'x-openrouter-title': 'Consult (Even G2 concept)' },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, error: 'Could not reach OpenRouter.' }
  }
  if (!res.ok) {
    const why = res.status === 401 ? 'The OpenRouter key was rejected' : res.status === 402 ? 'The OpenRouter account is out of credit' : res.status === 429 ? 'Rate limited, try again shortly' : res.status === 404 ? 'No provider for this model honours the JSON schema without keeping data' : `OpenRouter error ${res.status}`
    // OpenRouter's own reason ("User not found.", "Insufficient credits") says what to fix
    const said = await res.text().then(t => (JSON.parse(t) as { error?: { message?: string } }).error?.message).catch(() => undefined)
    return { ok: false, error: `${why}.${said ? ` OpenRouter says: ${said.slice(0, 120)}` : ''}` }
  }
  const out = (await res.json()) as { model?: string; choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number } }
  const usage = out.usage ?? {}
  const tokens = { input: usage.prompt_tokens ?? 0, output: usage.completion_tokens ?? 0 }
  // OpenRouter reports cost in credits (1 credit = $1); fall back to the list price
  const usd = typeof usage.cost === 'number' ? usage.cost : tokens.input * DEEPSEEK_PRICE.input + tokens.output * DEEPSEEK_PRICE.output
  const choice = out.choices?.[0]
  if (choice?.message?.refusal) return { ok: false, error: 'The model declined.', usd }
  if (choice?.finish_reason === 'length') return { ok: false, error: 'The answer was cut off.', usd }
  let parsed: unknown
  try {
    parsed = JSON.parse((choice?.message?.content ?? '').replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    return { ok: false, error: 'The model did not return JSON.', usd }
  }
  const valid = call.schema.safeParse(parsed)
  if (!valid.success) return { ok: false, error: 'The model returned JSON in the wrong shape.', usd }
  return { ok: true, data: valid.data, usd, model: out.model ?? model, tokens }
}
