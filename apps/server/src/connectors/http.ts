// One small fetch wrapper: JSON in and out, a timeout, and errors that say which service and why.
export class ConnectorError extends Error {}

export async function call<T = unknown>(service: string, url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init
  const headers = new Headers(rest.headers)
  if (json !== undefined) headers.set('content-type', 'application/json')
  let res: Response
  try {
    res = await fetch(url, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body, signal: AbortSignal.timeout(12000) })
  } catch (e) {
    throw new ConnectorError(`${service}: ${(e as Error).name === 'TimeoutError' ? 'timed out' : 'could not connect'}`)
  }
  const text = await res.text()
  let body: unknown = text
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    /* a plain-text reply, like Slack's "ok" */
  }
  if (!res.ok) {
    const b = body as { message?: string; description?: string; error?: { message?: string } | string } | undefined
    const why = typeof b === 'string' ? b : b?.description ?? b?.message ?? (typeof b?.error === 'string' ? b.error : b?.error?.message)
    throw new ConnectorError(`${service}: ${res.status}${why ? ` ${String(why).slice(0, 140)}` : ''}`)
  }
  return body as T
}
