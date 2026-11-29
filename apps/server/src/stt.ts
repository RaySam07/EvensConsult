// Bridge to the local Whisper worker (apps/stt/worker.py). Audio in on stdin, JSON lines out.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { repoRoot } from './engine/rules'
import { STT_PROMPT_FILE } from './node-services'

export interface SttEvents {
  ready(info: { model: string; device: string }): void
  speech(): void
  /** the sound that started `speech` was not speech after all (noise, a click): nothing was heard */
  end(): void
  partial(text: string): void
  /** `span`: where the voice began and stopped, in seconds of the audio stream */
  final(text: string, ms: number, span?: { t0: number; t1: number }): void
}

export class Stt {
  private proc?: ChildProcessWithoutNullStreams
  ready = false
  device = ''

  constructor(private on: Partial<SttEvents>) {
    this.start()
  }

  private start() {
    const python = process.env.STT_PYTHON ?? 'python'
    const proc = spawn(python, ['-u', resolve(repoRoot, 'apps/stt/worker.py')], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', STT_PROMPT_FILE },
    })
    this.proc = proc
    createInterface({ input: proc.stdout }).on('line', line => {
      let m: { type: string; text?: string; ms?: number; t0?: number; t1?: number; model?: string; device?: string; message?: string; final?: boolean; kept?: boolean; why?: string; speech_ms?: number; segs?: { lp: number }[] }
      try {
        m = JSON.parse(line)
      } catch {
        return
      }
      if (m.type === 'ready') {
        this.ready = true
        this.device = m.device ?? ''
        console.log(`speech-to-text ready: ${m.model} on ${m.device}`)
        this.on.ready?.({ model: m.model ?? '', device: m.device ?? '' })
      } else if (m.type === 'speech') this.on.speech?.()
      else if (m.type === 'end') this.on.end?.()
      else if (m.type === 'partial' && m.text) this.on.partial?.(m.text)
      else if (m.type === 'final' && m.text) this.on.final?.(m.text, m.ms ?? 0, m.t0 !== undefined && m.t1 !== undefined ? { t0: m.t0, t1: m.t1 } : undefined)
      else if (m.type === 'log') console.log('[stt]', m.message)
      // STT_DEBUG=1: every candidate sentence, kept or dropped, with why and Whisper's own confidence
      else if (m.type === 'cand' && m.final) console.log(`[stt] ${m.kept ? 'kept' : `DROPPED (${m.why})`} · voice ${m.speech_ms} ms · ${(m.segs ?? []).map(s => `${s.lp}`).join(' ')} · ${m.text}`)
    })
    proc.stderr.on('data', d => {
      const s = String(d)
      if (/error|Traceback/i.test(s)) console.error('[stt]', s.trim().slice(-400))
    })
    proc.on('exit', code => {
      this.ready = false
      console.error(`[stt] worker exited (${code}); restarting in 2s`)
      setTimeout(() => this.start(), 2000)
    })
  }

  write(pcm: Buffer) {
    if (this.ready && this.proc?.stdin.writable) this.proc.stdin.write(pcm)
  }

  stop() {
    this.proc?.removeAllListeners('exit')
    this.proc?.kill()
  }
}
