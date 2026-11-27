// Small fetch wrapper for the integration clients: 8s timeout, one retry on 429/5xx, injectable in tests.
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface JsonResult<T = unknown> {
  status: number
  data: T
  headers: Headers
}

async function once(fetchImpl: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJson<T = unknown>(fetchImpl: FetchLike, url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<JsonResult<T>> {
  let res = await once(fetchImpl, url, init, timeoutMs)
  if (res.status === 429 || res.status >= 500) res = await once(fetchImpl, url, init, timeoutMs)
  const text = await res.text()
  let data: unknown = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { raw: text }
  }
  if (!res.ok) {
    const message = typeof data === 'object' && data && 'error' in data ? JSON.stringify((data as { error: unknown }).error) : text.slice(0, 160)
    throw new Error(`${init.method ?? 'GET'} ${url} failed ${res.status}: ${message}`)
  }
  return { status: res.status, data: data as T, headers: res.headers }
}

export function form(data: Record<string, string>) {
  return new URLSearchParams(data).toString()
}

export function bearer(token: string) {
  return { authorization: `Bearer ${token}` }
}
