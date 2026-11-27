// WebSocket link to the Consult server. Reconnects on its own: Android may suspend
// the WebView, so the socket is expected to drop and come back.
import type { ClientMsg, ServerMsg } from '../../../packages/protocol/index'

export function serverUrl() {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined
  const base = fromEnv ?? `ws://${location.hostname || 'localhost'}:8787/ws`
  const token = import.meta.env.VITE_CONSULT_TOKEN as string | undefined
  if (!token) return base
  return `${base}${base.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
}

export class Link {
  private ws?: WebSocket
  private retry = 500
  private closed = false
  connected = false

  constructor(
    private url: string,
    private onMessage: (msg: ServerMsg) => void,
    private onStatus: (connected: boolean) => void,
  ) {
    this.open()
  }

  private open() {
    const ws = new WebSocket(this.url)
    ws.binaryType = 'arraybuffer'
    this.ws = ws
    ws.onopen = () => {
      this.retry = 500
      this.connected = true
      this.onStatus(true)
      this.send({ type: 'hello', role: 'glasses' })
    }
    ws.onmessage = e => {
      try {
        this.onMessage(JSON.parse(String(e.data)) as ServerMsg)
      } catch {
        /* ignore malformed frames */
      }
    }
    ws.onclose = () => {
      this.connected = false
      this.onStatus(false)
      if (this.closed) return
      setTimeout(() => this.open(), this.retry)
      this.retry = Math.min(this.retry * 2, 5000)
    }
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  sendAudio(pcm: Uint8Array) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(pcm)
  }

  close() {
    this.closed = true
    this.ws?.close()
  }
}
