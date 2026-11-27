// Browser microphone → 16 kHz mono signed 16-bit PCM, 100 ms per packet:
// the same format G2 streams, so the server can't tell the two apart.

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('consult-tap', Tap)
`

export class Mic {
  private ctx?: AudioContext
  private stream?: MediaStream
  private node?: AudioWorkletNode
  private buf = new Int16Array(1600)
  private n = 0
  level = 0

  constructor(private onPacket: (pcm: ArrayBuffer) => void) {}

  get on() {
    return !!this.ctx
  }

  async start() {
    if (this.ctx) return
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    const ctx = new AudioContext({ sampleRate: 16000 })
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const src = ctx.createMediaStreamSource(this.stream)
    const node = new AudioWorkletNode(ctx, 'consult-tap')
    node.port.onmessage = e => this.push(e.data as Float32Array)
    src.connect(node)
    this.ctx = ctx
    this.node = node
  }

  stop() {
    this.node?.disconnect()
    this.stream?.getTracks().forEach(t => t.stop())
    void this.ctx?.close()
    this.ctx = undefined
    this.level = 0
  }

  private push(f: Float32Array) {
    let sum = 0
    for (let i = 0; i < f.length; i++) {
      const v = Math.max(-1, Math.min(1, f[i]))
      sum += v * v
      this.buf[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff
      if (this.n === this.buf.length) {
        this.onPacket(this.buf.slice().buffer)
        this.n = 0
      }
    }
    this.level = 0.8 * this.level + 0.2 * Math.sqrt(sum / f.length)
  }
}
