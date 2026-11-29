// DeepSeek over an OpenAI-compatible Chat Completions API: DeepSeek's own, or OpenRouter.
// Two jobs, both on the fast flash model: read a report image (thinking off), then reason over what was read (thinking on).
// Measured on the Okafor reports: about 13 s and $0.002 to reason, against 60-90 s and a cent for v4-pro, with the same findings.
// Base URL and models are configurable, so the same code can point at a self-hosted DeepSeek for real patient data.
import Anthropic from '@anthropic-ai/sdk'
import type { FetchLike } from './http'

type Env = Record<string, string | undefined>

export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }

export interface DeepSeekCall {
  model: string
  system: string
  user: string | ContentPart[]
  thinking: boolean
  effort?: 'low' | 'high' | 'max'
  /** OpenRouter only: a hard cap on thinking tokens, so the answer always has room after it. */
  reasoningTokens?: number
  maxTokens?: number
  /** A name for the spend log line. */
  job?: string
  timeoutMs?: number
}

export interface DeepSeekReply<T> {
  json: T
  model: string
  reasoning?: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; cost?: number }
}

/** OpenRouter when only its key is set (or the base URL says so); DeepSeek's own API otherwise. */
export const viaOpenRouter = (env: Env) => /openrouter\.ai/.test(env.DEEPSEEK_BASE_URL ?? '') || (!env.DEEPSEEK_API_KEY && !!env.OPENROUTER_API_KEY)
const key = (env: Env) => env.DEEPSEEK_API_KEY || env.OPENROUTER_API_KEY
/** AI_PROVIDER=claude: the same jobs (read, reason, live partner, test doctor) run on Claude through the Anthropic API. */
export const onClaude = (env: Env) => env.AI_PROVIDER === 'claude' && !!env.ANTHROPIC_API_KEY
/** The name shown wherever the studio or the lens says who read or reasoned. */
export const aiName = (env: Env) => (onClaude(env) ? 'Claude' : 'DeepSeek')
export const aiLabel = (model?: string) => (model?.startsWith('claude') ? 'Claude' : 'DeepSeek')
export const deepseekReady = (env: Env) => (onClaude(env) || !!key(env)) && env.DEEPSEEK !== 'off'
export const deepseekBase = (env: Env) => (env.DEEPSEEK_BASE_URL || (viaOpenRouter(env) ? 'https://openrouter.ai/api/v1' : 'https://api.deepseek.com')).replace(/\/+$/, '')
export const readModel = (env: Env) => (onClaude(env) ? env.CLAUDE_MODEL || 'claude-opus-5-5' : env.DEEPSEEK_READ_MODEL || (viaOpenRouter(env) ? 'deepseek/deepseek-v4.1-flash' : 'deepseek-flash'))
export const reasonModel = (env: Env) => (onClaude(env) ? env.CLAUDE_MODEL || 'claude-opus-5-5' : env.DEEPSEEK_REASON_MODEL || readModel(env))

/** One line per paid call: model, provider, tokens and (on OpenRouter) the dollar cost. Never the content. */
function logSpend(job: string, model: string, provider: string | undefined, u: DeepSeekReply<unknown>['usage'], finish?: string) {
  if (!u || process.env.VITEST) return
  const cost = u.cost !== undefined ? ` · $${u.cost.toFixed(4)}` : ''
  console.log(`[reports] ${job} · ${model}${provider ? ` via ${provider}` : ''} · ${u.prompt_tokens ?? '?'} in / ${u.completion_tokens ?? '?'} out${cost}${finish && finish !== 'stop' && finish !== 'end_turn' ? ` · ${finish}` : ''}`)
}

/** The first JSON object in a reply, tolerant of code fences or a sentence before it. */
export function firstJson<T>(text: string): T | undefined {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return
  try {
    return JSON.parse(body.slice(start, end + 1)) as T
  } catch {
    return
  }
}

let claude: Anthropic | undefined
const CLAUDE_PRICE = { in: 4 / 1e6, out: 20 / 1e6 } // Claude Opus 5.5, $ per token

/**
 * The same call on Claude. Thinking is always on for Claude Opus 5.5, so effort sets its depth: low for the live
 * partner and the reader (fast), the call's own effort for the reasoning. JSON comes back as text, as with DeepSeek.
 * A request Claude declines is re-run on a fallback model by the API itself (server-side fallbacks).
 */
async function claudeJson<T>(env: Env, call: DeepSeekCall): Promise<DeepSeekReply<T>> {
  claude ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 })
  const content: Anthropic.Beta.BetaContentBlockParam[] =
    typeof call.user === 'string'
      ? [{ type: 'text', text: call.user }]
      : call.user.map((p): Anthropic.Beta.BetaContentBlockParam => {
          if (p.type === 'text') return { type: 'text', text: p.text }
          const m = p.image_url.url.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/)
          if (!m) throw new Error('Claude reads images as data URLs only')
          return { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/png', data: m[2] } }
        })
  const effort = call.thinking ? (call.effort === 'max' ? 'high' : call.effort ?? 'medium') : 'low'
  let res: Anthropic.Beta.BetaMessage
  try {
    res = await claude.beta.messages.create(
      {
        model: call.model,
        // thinking counts toward max_tokens: room for it and the answer
        max_tokens: Math.max(call.maxTokens ?? 4000, call.thinking ? 16000 : 4000),
        system: call.system,
        messages: [{ role: 'user', content }],
        output_config: { effort },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      } as Anthropic.Beta.MessageCreateParamsNonStreaming,
      { timeout: call.timeoutMs ?? 120_000 },
    )
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude 401: check ANTHROPIC_API_KEY')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude is rate limited right now')
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new Error('Claude took too long')
    if (e instanceof Anthropic.APIError) throw new Error(`Claude ${e.status}: ${e.message.slice(0, 160)}`)
    throw e
  }
  const cost = res.usage.input_tokens * CLAUDE_PRICE.in + res.usage.output_tokens * CLAUDE_PRICE.out
  const usage = { prompt_tokens: res.usage.input_tokens, completion_tokens: res.usage.output_tokens, cost }
  logSpend(call.job ?? 'call', res.model, 'Anthropic', usage, res.stop_reason ?? undefined)
  if (res.stop_reason === 'refusal') throw new Error('Claude declined this request')
  const text = res.content.map(b => (b.type === 'text' ? b.text : '')).join('')
  const json = firstJson<T>(text)
  if (!json) throw new Error(res.stop_reason === 'max_tokens' ? 'Claude ran out of room before answering' : 'Claude replied without JSON')
  return { json, model: res.model, usage }
}

export async function deepseekJson<T>(env: Env, fetchImpl: FetchLike, call: DeepSeekCall): Promise<DeepSeekReply<T>> {
  if (onClaude(env)) return claudeJson<T>(env, call)
  const base = deepseekBase(env)
  const router = /openrouter\.ai/.test(base)
  const body: Record<string, unknown> = {
    model: call.model,
    messages: [
      { role: 'system', content: call.system },
      { role: 'user', content: call.user },
    ],
    max_tokens: call.maxTokens ?? 4000,
    stream: false,
  }
  if (/api\.deepseek\.com/.test(base)) {
    body.thinking = { type: call.thinking ? 'enabled' : 'disabled' }
    if (call.thinking && call.effort) body.reasoning_effort = call.effort
  }
  if (router) {
    body.reasoning = !call.thinking ? { enabled: false } : call.reasoningTokens ? { max_tokens: call.reasoningTokens } : { effort: call.effort === 'max' ? 'high' : call.effort ?? 'high' }
    // Only providers that neither store nor train on what they are sent.
    body.provider = { data_collection: env.OPENROUTER_DATA_COLLECTION === 'allow' ? 'allow' : 'deny' }
    body.usage = { include: true }
  }
  if (!call.thinking) body.response_format = { type: 'json_object' }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), call.timeoutMs ?? 120_000)
  let res: Response
  try {
    res = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key(env)}`, 'content-type': 'application/json', ...(router ? { 'x-title': 'Even Consult' } : {}) },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
  } catch (e) {
    throw new Error(ctrl.signal.aborted ? 'DeepSeek took too long' : `DeepSeek unreachable: ${(e as Error).message}`)
  } finally {
    clearTimeout(timer)
  }
  const text = await res.text()
  if (!res.ok) {
    const hint =
      res.status === 401 ? `check ${router ? 'OPENROUTER_API_KEY' : 'DEEPSEEK_API_KEY'}`
      : res.status === 402 ? `the ${router ? 'OpenRouter credit' : 'DeepSeek balance'} is empty`
      : router && res.status === 404 ? 'no provider that keeps no data serves this model right now'
      : text.slice(0, 160)
    throw new Error(`DeepSeek ${res.status}: ${hint}`)
  }
  const data = JSON.parse(text) as {
    model?: string
    provider?: string
    usage?: DeepSeekReply<T>['usage']
    choices?: { finish_reason?: string; message?: { content?: string; reasoning_content?: string; reasoning?: string } }[]
  }
  const choice = data.choices?.[0]
  const message = choice?.message
  logSpend(call.job ?? 'call', data.model ?? call.model, data.provider, data.usage, choice?.finish_reason)
  const json = firstJson<T>(message?.content ?? '')
  if (!json) throw new Error(choice?.finish_reason === 'length' ? 'DeepSeek ran out of room before answering' : 'DeepSeek replied without JSON')
  return { json, model: data.model ?? call.model, reasoning: message?.reasoning_content ?? message?.reasoning, usage: data.usage }
}
