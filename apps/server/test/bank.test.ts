// The whole scenario bank (eval/scenarios/bank.json) as tests: every visit, true speakers and speaker guessed.
import { describe, expect, it } from 'vitest'
import { repoRoot } from '../src/engine/rules'
import { hearIdentity, matchPatient } from '../src/engine/identity'
import { patients } from '../src/engine/rules'
import { check, loadBank } from '../scripts/scenario-lib'
import { playText } from '../scripts/play-text'

const bank = loadBank(repoRoot)

describe('scenario bank · true speakers', () => {
  for (const sc of bank) it(sc.id, () => expect(check(sc, playText(sc, false))).toEqual([]))
})

describe('scenario bank · speaker guessed from one microphone', () => {
  for (const sc of bank) it(sc.id, () => expect(check(sc, playText(sc, true))).toEqual([]))
})

describe('one microphone, sentence by sentence', () => {
  it('reads a number said just after the reading was named', async () => {
    const { Extractor } = await import('../src/engine/extract')
    const e = new Extractor()
    e.run('Let me check your temperature.', 'doctor')
    expect(e.run("It's 38.4", 'patient').obs).toEqual(['Temp 38.4'])
  })
  it('gives a sentence that follows straight on to the same speaker', async () => {
    const { guessSpeaker } = await import('../src/engine/speaker')
    expect(guessSpeaker("It's 38.4", { speaker: 'doctor', question: false }, { gap: 0.8 })).toBe('doctor')
    expect(guessSpeaker('Paracetamol is fine.', { speaker: 'doctor', question: false }, { gap: 0.8 })).toBe('doctor')
  })
  it('knows the doctor is the one saying the patient’s first name', async () => {
    const { guessSpeaker } = await import('../src/engine/speaker')
    expect(guessSpeaker('Thanks Layla.', { speaker: 'patient', question: false }, { gap: 0.8, names: ['Layla', 'Haddad'] })).toBe('doctor')
    expect(guessSpeaker('Layla Haddad.', { speaker: 'doctor', question: true }, { gap: 1.5, names: ['Layla', 'Haddad'] })).toBe('patient')
  })
})

describe('identity', () => {
  it('matches a name spelled the way speech-to-text hears it', () => {
    const h = hearIdentity('My name is Joseph Okafo.', 'patient', false)!
    expect(matchPatient(h, patients)?.patient.id).toBe('okafor')
  })
  it('matches a date of birth alone', () => {
    const h = hearIdentity('I was born on the 9th of January 1954.', 'patient', false)!
    expect(h.dob).toBe('1954-01-09')
    expect(matchPatient(h, patients)?.patient.id).toBe('lindqvist')
  })
  it('does not take "I am fine thanks" for a name', () => {
    expect(hearIdentity("I'm Fine Thanks.", 'patient', false)).toBeUndefined()
  })
})
