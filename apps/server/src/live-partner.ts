// The live partner: after each patient sentence, DeepSeek (flash, thinking off) looks for the one connection the
// doctor cannot hold in their head, and the session shows it. For testing, a voiced doctor answers the person
// speaking as the patient, seeing the same lens a G2 doctor would.
import type { Utterance } from '../../../packages/protocol/index'
import { DOCTOR_SYSTEM, LIVE_SYSTEM, doctorInput, doctorLine, groundLiveLink, groundTook, liveInput } from './engine/live'
import { deepseekJson, deepseekReady, readModel } from './integrations/deepseek'
import type { FetchLike } from './integrations/http'
import type { Session } from './session'

type Env = Record<string, string | undefined>

export class LivePartner {
  doctorOn = false
  private reasonTimer?: ReturnType<typeof setTimeout>
  private reasoning = false
  private again = false
  private doctorTimer?: ReturnType<typeof setTimeout>
  private doctorBusy = false
  private heardAt = 0
  /** The newest sentence already seen: updates to a sentence (its breakdown, its chips) are not new sentences. */
  private seenId = -1
  /** When the patient last started or continued speaking: a reply asked for before this is thrown away. */
  private patientAt = 0
  private lastScreen = ''

  constructor(
    private env: Env,
    private fetchImpl: FetchLike,
    private session: Session,
    private say: (text: string, ms: number) => unknown,
    private log: (line: string) => void = line => console.log(line),
    // The doctor starts thinking 350 ms after a sentence ends; if the patient goes on talking meanwhile, the
    // reply is dropped and the doctor waits again, so it never talks over them.
    private timing = { reasonAfterMs: 250, doctorAfterMs: Number(env.DOCTOR_PAUSE_MS) || 350 },
  ) {}

  get reasoningOn() {
    return deepseekReady(this.env) && this.env.LIVE_REASONING !== 'off'
  }

  /** Every new sentence. Only the patient's start live reasoning and the test doctor's turn. */
  utterance(u: Utterance) {
    // Replays of scripted visits get live reasoning too, but never the test doctor.
    if (u.id !== undefined) {
      if (u.id <= this.seenId) return
      this.seenId = u.id
    }
    if (u.speaker !== 'patient') return
    this.heardAt = Date.now()
    this.patientAt = this.heardAt
    if (this.reasoningOn) {
      clearTimeout(this.reasonTimer)
      this.reasonTimer = setTimeout(() => void this.reason(), this.timing.reasonAfterMs)
    }
    if (this.doctorOn && !this.session.replaying) this.doctorSoon()
  }

  /** Speech started or a partial arrived: the patient is still talking, so the doctor waits. */
  activity() {
    this.patientAt = Date.now()
    if (this.doctorTimer) this.doctorSoon()
  }

  screen(screen: string) {
    const was = this.lastScreen
    this.lastScreen = screen
    if (screen === 'brief') this.seenId = -1
    if (this.doctorOn && screen === 'listen' && was === 'brief' && !this.session.utterances.length) void this.doctorTurn()
  }

  setDoctor(on: boolean) {
    this.doctorOn = on && deepseekReady(this.env)
    clearTimeout(this.doctorTimer)
    this.doctorTimer = undefined
    if (this.doctorOn && this.session.screen === 'listen' && !this.session.utterances.length) void this.doctorTurn()
  }

  private doctorSoon() {
    clearTimeout(this.doctorTimer)
    this.doctorTimer = setTimeout(() => {
      this.doctorTimer = undefined
      void this.doctorTurn()
    }, this.timing.doctorAfterMs)
  }

  /** One live reasoning pass over the latest patient words. Never two at once; a pass missed is run after. */
  private async reason() {
    if (this.reasoning) {
      this.again = true
      return
    }
    if (!this.session.listening) return
    this.reasoning = true
    const t0 = Date.now()
    const heard = this.heardAt
    try {
      const s = this.session
      const { now, shown } = s.lensLines()
      const files = s.reports?.files ?? []
      const latest = [...s.utterances].reverse().find(u => u.speaker === 'patient')
      const reply = await deepseekJson<Record<string, unknown>>(this.env, this.fetchImpl, {
        job: 'live',
        model: readModel(this.env),
        system: LIVE_SYSTEM,
        user: JSON.stringify(liveInput(s.patient, files, s.reports?.insight, s.utterances, now, shown, s.knownFacts())),
        thinking: false,
        maxTokens: 600,
        timeoutMs: 10_000,
      })
      const took = latest ? groundTook(reply.json, latest.text) : []
      if (latest && took.length) s.addFindings(latest, took)
      const { link, refused } = groundLiveLink(reply.json, s.patient, files, s.utterances, [...shown, ...(now ? [now] : [])], s.knownFacts())
      const ms = Date.now() - heard
      if (took.length) this.log(`[live] took ${took.map(f => (f.detail ? `${f.finding} · ${f.detail}` : f.finding)).join(' | ')} · ${Date.now() - t0} ms`)
      if (link) {
        s.addLiveLink(link, ms)
        this.log(`[live] ${link.verb} · ${link.text} · ${ms} ms from the sentence (${Date.now() - t0} ms model)`)
      } else this.log(`[live] nothing to add${refused ? ` (refused: ${refused})` : ''} · ${Date.now() - t0} ms`)
    } catch (e) {
      this.log(`[live] ${(e as Error).message}`)
    } finally {
      this.reasoning = false
      if (this.again) {
        this.again = false
        void this.reason()
      }
    }
  }

  /** The test doctor's next line: spoken by the studio, and heard by Consult like any doctor's words. */
  private async doctorTurn() {
    if (this.doctorBusy || !this.doctorOn || !this.session.listening) return
    this.doctorBusy = true
    const t0 = Date.now()
    try {
      const s = this.session
      const reply = await deepseekJson<Record<string, unknown>>(this.env, this.fetchImpl, {
        job: 'doctor',
        model: readModel(this.env),
        system: DOCTOR_SYSTEM,
        user: JSON.stringify(doctorInput(s.patient, s.reports?.insight, s.utterances, s.lensLines().now, s.knownFacts())),
        thinking: false,
        maxTokens: 160,
        timeoutMs: 10_000,
      })
      const line = doctorLine(reply.json)
      if (!line || !this.doctorOn || !s.listening) return
      if (this.patientAt > t0) {
        // The patient carried on while the doctor was thinking: listen first, answer after.
        this.log(`[doctor] dropped a reply: the patient was still talking`)
        this.doctorSoon()
        return
      }
      const ms = Date.now() - t0
      s.hear('doctor', line)
      void Promise.resolve(this.say(line, ms)).catch(e => this.log(`[doctor] voice failed: ${(e as Error).message}`))
      this.log(`[doctor] ${ms} ms · ${line}`)
    } catch (e) {
      this.log(`[doctor] ${(e as Error).message}`)
    } finally {
      this.doctorBusy = false
    }
  }
}
