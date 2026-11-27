import { afterEach, describe, expect, it } from 'vitest'
import { Extractor } from '../src/engine/extract'
import { loadVisit } from '../src/engine/rules'
import { Session } from '../src/session'
import { buildOutputs } from '../src/outputs'

const sessions: Session[] = []
function visit() {
  const s = new Session()
  sessions.push(s)
  s.start()
  return s
}
afterEach(() => {
  for (const s of sessions.splice(0)) s.gesture('tap'), s.reset()
})

describe('extractor', () => {
  it('turns a sentence into a short bullet', () => {
    const x = new Extractor().run("I've had this tightness in my chest for about three days.", 'patient')
    expect(x.tags).toContain('chest_pain')
    expect(x.bullets).toEqual(['Chest tightness · 3 days'])
  })

  it('reads a bare "No" as the answer to the last question', () => {
    const e = new Extractor()
    e.run('Does the pain go into your arm or your jaw?', 'doctor')
    const x = e.run('No, it stays in the middle of my chest.', 'patient')
    expect(x.negated).toContain('radiation_arm_jaw')
    expect(x.tags).not.toContain('chest_pain')
    expect(x.bullets).toContain('No spread to arm or jaw')
  })

  it('pulls plans, orders, blood pressure and follow-up from the doctor', () => {
    const e = new Extractor()
    const a = e.run("Because you're on warfarin, please stop the ibuprofen. Take paracetamol instead if you need something.", 'doctor')
    expect(a.plans).toEqual(['Stop ibuprofen', 'Paracetamol if needed'])
    const b = e.run("Your blood pressure is 138 over 86. I'd like an ECG today.", 'doctor')
    expect(b.obs).toEqual(['BP 138/86'])
    expect(b.orders).toEqual(['ECG'])
    const c = e.run("Come back on Tuesday morning and we'll go through the results.", 'doctor')
    expect(c.followup).toBe('Tuesday morning')
  })
})

describe('the Menon visit', () => {
  const script = loadVisit('menon').utterances
  function playUntil(s: Session, t: number) {
    for (const u of script) if (u.at <= t && !s.utterances.includes(u as never)) s.hear(u.speaker, u.text, u.at)
  }

  it('shows the right suggestion at each moment', () => {
    const s = visit()
    const seen: (string | undefined)[] = []
    for (const u of script) {
      s.hear(u.speaker, u.text, u.at)
      const g = s.state().suggestion
      seen.push(g ? `${g.verb}: ${g.text}` : undefined)
    }
    // after "worse on the stairs"
    expect(seen[3]).toBe('Check: ECG')
    // after "I took ibuprofen"
    expect(seen[8]).toBe('Note: On warfarin · avoid NSAIDs')
    // the doctor stops the ibuprofen, so the note goes and the ECG check comes back
    expect(seen[9]).toBe('Check: ECG')
    // the doctor orders the ECG
    expect(seen[10]).toBeUndefined()
    // never a suggestion the doctor had already covered
    expect(seen.filter(Boolean).every(x => !x!.startsWith('Ask'))).toBe(true)
  })

  it('explains the note with what was heard, the record and the source', () => {
    const s = visit()
    playUntil(s, 40)
    const g = s.state().suggestion!
    expect(g.basis.heard).toContain('ibuprofen')
    expect(g.basis.at).toBe('00:40')
    expect(g.basis.record).toBe('Warfarin 5 mg daily')
    expect(g.basis.source).toBe('Warfarin label, interactions')
  })

  it('builds clean bullets and the one-tap outputs', () => {
    const s = visit()
    playUntil(s, 100)
    expect(s.bullets.map(b => b.text)).toEqual([
      'Chest tightness · 3 days',
      'Worse on stairs',
      'Eases with rest',
      'No spread to arm or jaw',
      'Breathing fine',
      'Took ibuprofen this week',
    ])
    const o = buildOutputs(s)
    expect(o.note.soap.p).toBe('Stop ibuprofen; paracetamol if needed; ECG today; review Tuesday morning.')
    expect(o.note.soap.o).toBe('BP 138/86.')
    expect(o.followup?.when).toBe('Tuesday morning')
    expect(o.orders).toEqual(['ECG for R. Menon'])
  })
})

describe('safety rules', () => {
  it('flags a penicillin when the record says penicillin allergy', () => {
    const s = visit()
    s.hear('patient', 'I have a sore throat and a fever.', 5)
    s.hear('doctor', "I'll prescribe amoxicillin for a week.", 20)
    expect(s.state().suggestion?.text).toBe('Penicillin allergy · amoxicillin is a penicillin')
  })

  it('stays quiet for a safe painkiller on warfarin', () => {
    const s = visit()
    s.hear('patient', 'I took paracetamol for a headache yesterday.', 5)
    expect(s.state().suggestion?.verb).not.toBe('Note')
  })

  it('asks about spread when chest pain is not followed up', () => {
    const s = visit()
    s.hear('patient', 'I get a pain in my chest sometimes.', 4)
    s.hear('doctor', 'Okay, let me have a look.', 20)
    expect(s.state().suggestion).toMatchObject({ verb: 'Ask', text: 'Does it spread to the arm or jaw?' })
  })

  it('never shows a handled suggestion again', () => {
    const s = visit()
    s.hear('patient', 'It gets worse when I climb the stairs, this pain in my chest.', 4)
    expect(s.state().suggestion?.text).toBe('ECG')
    s.gesture('tap')
    s.hear('patient', 'The chest pain is worse walking up stairs.', 30)
    expect(s.state().suggestion?.text).not.toBe('ECG')
  })
})
