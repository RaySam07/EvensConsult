// Anyone who says their name is taken in: greeted, remembered, and known next time.
// (Tests run with MEMORY=off: people are kept in memory only, nothing is written to disk.)
import { describe, expect, it } from 'vitest'
import { NEW_ID, Session } from '../src/session'
import { defaultServices } from '#platform-services'
import { buildOutputs } from '../src/outputs'
import { patients } from '../src/engine/rules'

const memory = defaultServices().memory

function visit(patient: string) {
  const s = new Session()
  s.reset(patient)
  s.start()
  return s
}
const closeAndSend = (s: Session) => {
  s.menu('end')
  s.gesture('tap')
}

describe('a new patient says their name', () => {
  it('the visit becomes theirs, the lens greets them, and today\'s list knows them', () => {
    const s = visit(NEW_ID)
    let roster = 0
    s.onRoster = () => roster++
    s.hear('doctor', 'Hello, come in, have a seat.', 1)
    s.hear('patient', "Hi, I'm Rayan.", 3)
    expect(s.patient.full).toBe('Rayan')
    expect(s.patient.id).not.toBe(NEW_ID)
    expect(s.state().status).toBe('● Listening · Rayan')
    expect(s.bullets[0].text).toBe('Welcome, Rayan · first visit')
    expect(patients.some(p => p.id === s.patient.id)).toBe(true)
    expect(roster).toBe(1)
    expect(buildOutputs(s).letter?.body.startsWith('Dear Rayan,')).toBe(true)
  })

  it('a misheard name ("Shivon" for Siobhan) is put right by the doctor\'s fix: record, greeting and list', () => {
    const s = visit(NEW_ID)
    let roster = 0
    s.onRoster = () => roster++
    s.hear('patient', "Hi, I'm Shivon.", 2)
    s.hear('patient', "I'm allergic to penicillin.", 5)
    const id = s.patient.id
    s.correct(0, { text: "Hi, I'm Siobhan." })
    expect(s.patient.id).toBe(id)
    expect(s.patient.full).toBe('Siobhan')
    expect(memory.people().find(p => p.id === id)?.full).toBe('Siobhan')
    expect(patients.find(p => p.id === id)?.full).toBe('Siobhan')
    expect(s.bullets[0].text).toBe('Welcome, Siobhan · first visit')
    expect(s.bullets.some(b => b.text === 'Penicillin allergy')).toBe(true)
    expect(s.state().status).toBe('● Listening · Siobhan')
    expect(roster).toBe(2)

    // fixed after the visit was sent: still their first visit, not "welcome back" about today
    const late = visit(NEW_ID)
    late.hear('patient', "Hi, I'm Brennan.", 2)
    closeAndSend(late)
    late.correct(0, { text: "Hi, I'm Branan." })
    expect(late.patient.full).toBe('Branan')
    expect(late.bullets[0].text).toBe('Welcome, Branan · first visit')
  })

  it('what they tell us is remembered, and next time it is their record: "welcome back", and the allergy still protects them', () => {
    const s = visit(NEW_ID)
    s.hear('patient', 'My name is Layth.', 2)
    s.hear('patient', "I'm 41.", 4)
    s.hear('patient', "I'm allergic to penicillin, and I take ibuprofen for my back.", 8)
    expect(s.state().brief).toBeUndefined()
    closeAndSend(s)
    const person = memory.people().find(p => p.full === 'Layth')!
    expect(person).toMatchObject({ age: 41, allergies: ['penicillin'], medicines: ['ibuprofen'] })

    // a later visit: they walk in again and say their name
    const again = visit(NEW_ID)
    again.hear('patient', 'Hello, I am Layth.', 2)
    expect(again.patient.id).toBe(person.id)
    expect(again.bullets[0].text).toMatch(/^Welcome back, Layth · last \d+ \w{3}$/)
    expect(again.patient.allergies).toEqual(['penicillin'])
    again.hear('doctor', "I'll prescribe amoxicillin for the chest infection.", 20)
    expect(again.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')

    // and the brief, before a word is said
    const brief = new Session()
    brief.reset(person.id)
    const rows = Object.fromEntries(brief.state().brief!.rows)
    expect(brief.state().brief!.name).toBe('Layth, 41 · allergy: penicillin')
    // the allergy is on the name line; what they take and their last visit are rows
    expect(rows.Takes).toBe('Ibuprofen')
    expect(rows.Last).toBeTruthy()
  })

  it('someone on today\'s list who says their name is recognised, not taken in twice', () => {
    const s = visit(NEW_ID)
    s.hear('doctor', 'Can you tell me your name?', 1)
    s.hear('patient', 'Aisha Rahman.', 3)
    expect(s.patient.id).toBe('rahman')
    expect(s.bullets[0].text).toMatch(/^Welcome( back)?, Aisha/)
  })

  it('"I\'m British" or "I\'m tired" is not a name', () => {
    const s = visit(NEW_ID)
    s.hear('patient', "I'm British, I've been here ten years.", 2)
    s.hear('patient', "Hi, I'm tired all the time.", 4)
    expect(s.patient.id).toBe(NEW_ID)
  })

  it('a name that is not on the brief is offered as a new patient, and one tap opens their record', () => {
    const s = visit('menon')
    s.hear('patient', 'My name is Yusuf Karimi.', 2)
    expect(s.state().suggestion).toMatchObject({ verb: 'Check', text: 'New patient: Yusuf Karimi? · tap to open' })
    s.hear('patient', 'I have had a cough for a week.', 6)
    s.gesture('tap')
    expect(s.patient.full).toBe('Yusuf Karimi')
    expect(s.bullets.map(b => b.text)).toEqual(['Welcome, Yusuf · first visit', 'Cough · 1 week'])
    // Menon's warfarin is not his: nothing from that record follows him
    expect(s.patient.medicines).toEqual([])
  })

  it('the doctor greeting someone by name counts on the "New patient" brief', () => {
    const s = visit(NEW_ID)
    s.hear('doctor', 'Hi Noor, come on in.', 1)
    expect(s.patient.full).toBe('Noor')
    expect(s.state().status).toBe('● Listening · Noor')
  })
})
