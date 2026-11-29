import { afterEach, describe, expect, it } from 'vitest'
import { parseLabEmail } from '../src/engine/labs'
import { inboxMessages, loadVisit } from '../src/engine/rules-data'
import { InMemoryStore } from '../src/memory-core'
import { Session, takesLine } from '../src/session'
import type { LabResult } from '../src/engine/labs'

const INR = (value: number): LabResult => ({ name: 'INR', value, date: '2026-11-26', source: 'Gmail lab email 26 Nov' })

function services(labs: LabResult[] = []) {
  return {
    // The scenario corpus measures the whole rules engine, the consultation checklist included.
    env: { CHECKLIST: 'on' } as Record<string, string | undefined>,
    writeSttPrompt() {},
    memory: new InMemoryStore(),
    readLabs: (patientId: string) => (patientId === 'menon' ? labs : []),
  }
}

const sessions: Session[] = []
function session(labs: LabResult[] = []) {
  const s = new Session({}, services(labs))
  sessions.push(s)
  s.start()
  return s
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.reset()
})

function play(s: Session, name: string) {
  const first = new Map<string, { at: number; verb: string; text: string }>()
  for (const u of loadVisit(name).utterances) {
    s.hear(u.speaker, u.text, u.at)
    const g = s.state().suggestion
    if (g && !first.has(g.text)) first.set(g.text, { at: u.at, verb: g.verb, text: g.text })
  }
  return [...first.values()]
}

describe('brief rows', () => {
  it('keeps the name line and every row inside the lens limits for all five scenarios', () => {
    for (const name of ['menon', 'allergy', 'redflag', 'missing', 'control']) {
      const s = new Session({}, services([INR(3.8)]))
      sessions.push(s)
      s.reset(loadVisit(name).patient)
      const brief = s.state().brief!
      expect(brief.name.length, `${name} name`).toBeLessThanOrEqual(36)
      expect(brief.rows.length, `${name} rows`).toBeLessThanOrEqual(4)
      for (const [, value] of brief.rows) expect(value.length, `${name}: ${value}`).toBeLessThanOrEqual(30)
    }
  })

  it('uses the exact measured rows for the Menon brief', () => {
    const s = new Session({}, services([INR(3.8)]))
    sessions.push(s)
    expect(s.state().brief).toEqual({
      name: 'R. Menon, 61 · allergy: penicillin',
      rows: [
        ['When', '09:30 · Chest tightness', 'Record'],
        ['Takes', 'Warfarin · Amlodipine', 'Record'],
        ['Lab', 'INR 3.8 · 26 Nov', 'Gmail'],
        ['Last', '12 Nov · BP 152/94', 'Memory'],
      ],
    })
  })

  it('never cuts a medicine mid-word when shortening Takes', () => {
    const line = takesLine(['Warfarin', 'Amlodipine', 'Spironolactone', 'Metformin'])
    expect(line.length).toBeLessThanOrEqual(30)
    expect(line).not.toContain('…')
    expect(line).toBe('Warfarin · Amlodipine +2')
  })
})

describe('INR lab rule', () => {
  it('(a) INR known at the brief means only the lab Note shows, not the plain pair', () => {
    const s = session([INR(3.8)])
    s.hear('patient', 'I took ibuprofen this week.', 40)
    expect(s.state().suggestion).toMatchObject({ id: 'lab-inr-nsaid:warfarin:ibuprofen', text: 'INR 3.8 · on warfarin · bleeding risk' })
    s.gesture('tap')
    expect(s.state().suggestion).toBeUndefined()
  })

  it('(b,c) a pair handled before the INR arrives upgrades once and never re-queues', () => {
    const s = session([])
    s.hear('patient', 'I took ibuprofen this week.', 40)
    expect(s.state().suggestion?.text).toBe('On warfarin · avoid NSAIDs')
    s.gesture('tap')
    expect(s.state().suggestion).toBeUndefined()
    s.addLab(INR(3.8), 70)
    expect(s.state().suggestion).toMatchObject({ id: 'lab-inr-nsaid:warfarin:ibuprofen', text: 'INR 3.8 · on warfarin · bleeding risk' })
    s.gesture('tap')
    expect(s.state().suggestion).toBeUndefined()
    s.hear('patient', 'I took ibuprofen again yesterday.', 90)
    expect(s.state().suggestion).toBeUndefined()
  })

  it('(d) INR at the threshold leaves the plain pair unchanged', () => {
    const s = session([INR(3.0)])
    s.hear('patient', 'I took ibuprofen this week.', 40)
    expect(s.state().suggestion?.text).toBe('On warfarin · avoid NSAIDs')
  })

  it('(e) resolution before a late INR cannot suppress the upgrade, but repetition afterwards resolves it', () => {
    const s = session([])
    s.hear('patient', 'I took ibuprofen this week.', 40)
    s.hear('doctor', 'Please stop the ibuprofen.', 50)
    expect(s.state().suggestion).toBeUndefined()
    s.addLab(INR(3.8), 70)
    expect(s.state().suggestion?.id).toBe('lab-inr-nsaid:warfarin:ibuprofen')
    s.hear('doctor', 'Yes, please stop the ibuprofen today.', 80)
    expect(s.state().suggestion).toBeUndefined()
  })
})

describe('lab fixture parsing', () => {
  it('parses only the sender-locked INR fixture', () => {
    const [valid, otherSender] = inboxMessages.menon
    expect(parseLabEmail(valid, 'results@citylab.example')).toEqual([{ name: 'INR', value: 3.8, date: '2026-11-26', source: 'Gmail lab email 26 Nov' }])
    expect(parseLabEmail(valid, 'results@citylab.example', 'R. Menon')).toHaveLength(1)
    expect(parseLabEmail(valid, 'results@citylab.example', 'A. Patel')).toEqual([])
    expect(parseLabEmail(otherSender, 'results@citylab.example')).toEqual([])
  })
})

describe('scenario suite', () => {
  const expected: Record<string, { at: number; verb: string; text: string }> = {
    menon: { at: 40, verb: 'Note', text: 'INR 3.8 · on warfarin · bleeding risk' },
    allergy: { at: 18, verb: 'Note', text: 'Penicillin allergy · amoxicillin is a penicillin' },
    redflag: { at: 14, verb: 'Check', text: 'urgent same-day review' },
    missing: { at: 24, verb: 'Ask', text: 'Any blood or weight loss?' },
  }

  for (const [name, want] of Object.entries(expected)) {
    it(`${name} shows the expected catch in its time window`, () => {
      const visit = loadVisit(name)
      const s = new Session({}, services([INR(3.8)]))
      sessions.push(s)
      s.reset(visit.patient)
      s.start()
      expect(play(s, name)).toContainEqual(want)
    })
  }

  it('control produces zero suggestions', () => {
    const visit = loadVisit('control')
    const s = new Session({}, services())
    sessions.push(s)
    s.reset(visit.patient)
    s.start()
    expect(play(s, 'control')).toEqual([])
  })

  for (const name of ['menon', 'allergy', 'redflag', 'missing', 'control']) {
    it(`${name} misheard copy ends with the same bullets, plans and notes`, () => {
      const run = (visitName: string) => {
        const visit = loadVisit(visitName)
        const s = new Session({}, services([INR(3.8)]))
        sessions.push(s)
        s.reset(visit.patient)
        s.start()
        return { notes: play(s, visitName), bullets: s.bullets.map(b => b.text), plans: s.plans }
      }
      expect(run(`${name}-misheard`)).toEqual(run(name))
    })
  }
})
