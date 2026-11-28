// Bridge to the local voice worker (apps/tts/worker.py): text in, a WAV of the test doctor's voice out.
// Kokoro on the GPU in its own Python environment; when it is missing or slow, the studio falls back to the
// browser's own voice, so a visit never waits on it.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { repoRoot } from './engine/rules'

type Env = Record<string, string | undefined>

export interface Spoken {
  wav: string // base64 16-bit WAV
  ms: number
  seconds: number
}

/** The voice environment's Python, when it is installed. */
export function ttsPython(env: Env) {
  if (env.TTS === 'off') return undefined
  if (env.TTS_PYTHON) return env.TTS_PYTHON
  const venv = join(homedir(), '.venvs', 'consult-tts', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  return existsSync(venv) ? venv : undefined
}

export class Tts {
  ready = false
  device = ''
  private proc?: ChildProcessWithoutNullStreams
  private seq = 0
  private waiting = new Map<number, (s: Spoken | undefined) => void>()

  constructor(private python: string, private log: (line: string) => void = line => console.log(line)) {
    this.start()
  }

  private start() {
    const proc = spawn(this.python, ['-u', resolve(repoRoot, 'apps/tts/worker.py')], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
    this.proc = proc
    createInterface({ input: proc.stdout }).on('line', line => {
      let m: { type: string; id?: number; wav?: string; ms?: number; seconds?: number; device?: string; model?: string; voice?: string; message?: string }
      try {
        m = JSON.parse(line)
      } catch {
        return
      }
      if (m.type === 'ready') {
        this.ready = true
        this.device = m.device ?? ''
        this.log(`doctor voice ready: Kokoro ${m.voice} (${m.model}) on ${m.device} · ${m.ms} ms to load`)
      } else if (m.type === 'audio' && m.id !== undefined && m.wav) {
        this.waiting.get(m.id)?.({ wav: m.wav, ms: m.ms ?? 0, seconds: m.seconds ?? 0 })
        this.waiting.delete(m.id)
      } else if (m.type === 'error' && m.id !== undefined) {
        this.log(`[voice] ${m.message}`)
        this.waiting.get(m.id)?.(undefined)
        this.waiting.delete(m.id)
      }
    })
    proc.stderr.on('data', d => {
      const s = String(d)
      if (/error|Traceback/i.test(s)) this.log(`[voice] ${s.trim().slice(-300)}`)
    })
    proc.on('exit', code => {
      this.ready = false
      for (const done of this.waiting.values()) done(undefined)
      this.waiting.clear()
      this.log(`[voice] worker exited (${code}); restarting in 3s`)
      setTimeout(() => this.start(), 3000)
    })
  }

  /** The line as speech, or undefined when the voice is not ready or takes longer than the timeout. */
  say(text: string, timeoutMs = 4000): Promise<Spoken | undefined> {
    if (!this.ready || !this.proc?.stdin.writable) return Promise.resolve(undefined)
    const id = ++this.seq
    return new Promise(done => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        done(undefined)
      }, timeoutMs)
      this.waiting.set(id, s => {
        clearTimeout(timer)
        done(s)
      })
      this.proc!.stdin.write(JSON.stringify({ id, text }) + '\n')
    })
  }

  stop() {
    this.proc?.removeAllListeners('exit')
    this.proc?.kill()
  }
}
