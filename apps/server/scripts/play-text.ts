// Plays one scripted visit straight into the engine (no audio). Used by scripts/scenarios.ts and the tests.
// Import after MEMORY=off is set, so test visits never touch the clinic's memory.
import type { ServerMsg } from '../../../packages/protocol/index'
import { Session, guessSpeaker } from '../src/session'
import { patients } from '../src/engine/rules'
import { InMemoryStore } from '../src/memory-core'
import { defaultServices } from '#platform-services'
import { newRun, type Run, type Scenario } from './scenario-lib'

/** Seconds a line takes to say, roughly: the visit clock in the script follows real speech. */
const speakTime = (t: string) => 1.2 + t.split(/\s+/).length / 2.6

/** `guess`: Consult decides who spoke, as it must with one microphone. */
export function playText(sc: Scenario, guess: boolean): Run {
  // each run starts with today's list as it was: a walk-in from an earlier run is not "back"
  const listed = patients.length
  const s = new Session({}, { ...defaultServices(), memory: new InMemoryStore() })
  s.reset(sc.patient)
  const run = newRun(sc.id, sc.patient)
  s.on((m: ServerMsg) => {
    if (m.type === 'insights') for (const i of m.items) run.leads.set(i.id, i)
    if (m.type === 'state' && m.state.suggestion && run.shown.at(-1) !== m.state.suggestion.text) run.shown.push(m.state.suggestion.text)
  })
  s.start()
  let t = 2
  for (const line of sc.lines) {
    if (!Array.isArray(line)) {
      if (s.state().suggestion?.text.includes(line.tap)) s.gesture('tap')
      continue
    }
    const [who, text] = line
    const truth = who === 'D' ? 'doctor' : 'patient'
    // time passes while the line is said: timed questions can come due
    for (let k = 1; k <= 3; k++) s.advanceTo(t + k)
    if (!guess) {
      t += speakTime(text)
      s.hear(truth, text, t)
    } else {
      // as live speech-to-text delivers it: one sentence at a time, short gaps inside a turn, longer between turns
      const parts = text.split(/(?<=[.!?])\s+/).filter(Boolean)
      parts.forEach((part, k) => {
        t += speakTime(part)
        const speaker = guessSpeaker(part, s.lastTurn(), { gap: k === 0 ? 2.1 : 0.8, names: s.patient.full.split(/\s+/) })
        if (speaker !== truth) run.misattributed = (run.misattributed ?? 0) + 1
        run.sentences = (run.sentences ?? 0) + 1
        s.hear(speaker, part, t)
      })
    }
    for (const b of s.bullets) run.bullets.add(b.text)
    t += 1.2
  }
  for (let k = 1; k <= 6; k++) s.advanceTo(t + k)
  run.plans = [...s.plans]
  run.orders = [...s.orders]
  run.obs = [...s.obs]
  run.followup = s.followup
  run.finalPatient = s.patient.id
  run.finalName = s.patient.full
  run.idConfirmed = s.idConfirmed
  s.menu('end')
  s.gesture('tap')
  run.outputs = s.outputs
  run.heard = s.utterances.map(u => ({ at: u.at, speaker: u.speaker, text: u.text }))
  s.reset()
  patients.splice(listed)
  return run
}
