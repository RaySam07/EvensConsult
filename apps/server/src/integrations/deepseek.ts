// DeepSeek over its OpenAI-compatible Chat Completions API.
// Two jobs: deepseek-flash reads a report image (it accepts images), deepseek-v4-pro reasons over what was read.
// Base URL and models are configurable, so the same code can point at a self-hosted DeepSeek for real patient data.
import type { FetchLike } from './http'

type Env = Record<string, string | undefined>

export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }

export interface DeepSeekCall {
  model: string
  system: string
  user: string | ContentPart[]
  thinking: boolean
  effort?: 'low' | 'high' | 'max'
  maxTokens?: number
  timeoutMs?: number
}

export interface DeepSeekReply<T> {
  json: T
  model: string
  reasoning?: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number }
}

export const deepseekReady = (env: Env) => !!env.DEEPSEEK_API_KEY && env.DEEPSEEK !== 'off'
export const deepseekBase = (env: Env) => (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '')
export const readModel = (env: Env) => env.DEEPSEEK_READ_MODEL || 'deepseek-flash'
export const reasonModel = (env: Env) => env.DEEPSEEK_REASON_MODEL || 'deepseek-v4-pro'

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

export async function deepseekJson<T>(env: Env, fetchImpl: FetchLike, call: DeepSeekCall): Promise<DeepSeekReply<T>> {
  const official = /api\.deepseek\.com/.test(deepseekBase(env))
  const body: Record<string, unknown> = {
    model: call.model,
    messages: [
      { role: 'system', content: call.system },
      { role: 'user', content: call.user },
    ],
    max_tokens: call.maxTokens ?? 4000,
    stream: false,
  }
  if (official) {
    body.thinking = { type: call.thinking ? 'enabled' : 'disabled' }
    if (call.thinking && call.effort) body.reasoning_effort = call.effort
  }
  if (!call.thinking) body.response_format = { type: 'json_object' }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), call.timeoutMs ?? 120_000)
  let res: Response
  try {
    res = await fetchImpl(`${deepseekBase(env)}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'content-type': 'application/json' },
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
    const hint = res.status === 401 ? 'check DEEPSEEK_API_KEY' : res.status === 402 ? 'the DeepSeek balance is empty' : text.slice(0, 160)
    throw new Error(`DeepSeek ${res.status}: ${hint}`)
  }
  const data = JSON.parse(text) as {
    model?: string
    usage?: DeepSeekReply<T>['usage']
    choices?: { message?: { content?: string; reasoning_content?: string } }[]
  }
  const message = data.choices?.[0]?.message
  const json = firstJson<T>(message?.content ?? '')
  if (!json) throw new Error('DeepSeek replied without JSON')
  return { json, model: data.model ?? call.model, reasoning: message?.reasoning_content, usage: data.usage }
}
