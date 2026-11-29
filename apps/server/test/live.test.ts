import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ReportFile, ReportsView, ServerMsg, Utterance } from '../../../packages/protocol/index'
import { doctorInput, doctorLine, groundLiveLink, groundTook, liveInput } from '../src/engine/live'
import { buildOutputs } from '../src/outputs'
import { patients } from '../src/engine/rules-data'
import { repoRoot } from '../src/engine/rules'
import { LivePartner } from '../src/live-partner'
import { Session } from '../src/session'
import { isolatedServices } from './isolated-services'

const okafor = patients.find(p => p.id === 'okafor')!
const fixture = (name: string) => JSON.parse(readFileSync(resolve(repoRoot, 'packages/fixtures/reports', name), 'utf8')) as ReportFile
const bloods: ReportFile = { ...fixture('okafor-bloods.json'), id: 'b', patient: 'okafor', from: 'demo', mime: 'image/png', status: 'read' }
const xray: ReportFile = { ...fixture('okafor-xray.json'), id: 'x', patient: 'okafor', from: 'demo', mime: 'image/png', status: 'read' }
const said: Utterance[] = [
  { speaker: 'doctor', text: 'How have you been?', at: 2 },
  { speaker: 'patient', text: "Honestly I'm thirsty all the time and I keep needing the loo at night.", at: 7 },
]
const link = (l: Record<string, unknown>) => ({ link: { verb: 'Check', text: 'Thirst · Ca 2.71 high', why: 'Adjusted calcium 2.71 is high and can cause thirst and passing urine at night.', quote: "I'm thirsty all the time", evidence: ['Adjusted calcium 2.71 mmol/L (high)'], resolve: ['calcium'], ...l } })

describe('live links: only what is anchored and new reaches the lens', () => {
  it('keeps a connection between the patient\'s words and a printed value', () => {
    const { link: l } = groundLiveLink(link({}), okafor, [bloods, xray], said, [])
    expect(l).toMatchObject({ verb: 'Check', text: 'Thirst · Ca 2.71 high', at: 7, evidence: ['Adjusted calcium 2.71 mmol/L (high)'] })
    expect(l?.quote).toBe(said[1].text)
  })

  it('refuses generic advice that rests on nothing specific', () => {
    expect(groundLiveLink(link({ text: 'Ask about smoking', why: 'Smoking is a risk factor.', evidence: ['general practice'] }), okafor, [bloods, xray], said, []).refused).toBe('nothing specific to tie it to')
    expect(groundLiveLink(link({ text: 'Consider a CT scan', evidence: ['Adjusted calcium 2.71 mmol/L (high)'] }), okafor, [bloods, xray], said, []).refused).toBe('the lens line names no value, medicine or earlier words')
  })

  it('never leads with the reason for the visit: the doctor is already on it', () => {
    const cough: Utterance[] = [...said, { speaker: 'patient', text: "The cough's still there, six weeks now.", at: 12 }]
    expect(groundLiveLink(link({ text: 'Cough · Ca 2.71 high', quote: "The cough's still there" }), okafor, [bloods, xray], cough, []).refused).toBe('the reason for the visit')
  })

  it('refuses words the patient never said, invented numbers, medicines off the record, and repeats', () => {
    expect(groundLiveLink(link({ quote: 'my chest hurts' }), okafor, [bloods, xray], said, []).refused).toBe('the quote is not something the patient said')
    expect(groundLiveLink(link({ text: 'Thirst · Ca 3.1 high' }), okafor, [bloods, xray], said, []).refused).toMatch(/number 3.1/)
    expect(groundLiveLink(link({ why: 'Ibuprofen can raise calcium.' }), okafor, [bloods, xray], said, []).refused).toMatch(/ibuprofen is not on the record/)
    expect(groundLiveLink(link({}), okafor, [bloods, xray], said, ['Check · Thirst · Ca 2.71 high']).refused).toBe('already shown')
    expect(groundLiveLink({ link: null }, okafor, [bloods, xray], said, [])).toEqual({})
  })

  it('ties headaches on warfarin to the INR the lab emailed, which is in no report', () => {
    const menon = patients.find(p => p.id === 'menon')!
    const heard: Utterance[] = [{ speaker: 'patient', text: 'I also do have migraines and headaches that come up very often.', at: 40 }]
    const raw = { link: { verb: 'Ask', text: 'Headaches · INR 3.8 on warfarin', why: 'Frequent headaches on warfarin with an INR of 3.8 need a bleed ruled out.', quote: 'headaches that come up very often', evidence: ['INR 3.8 on 26 Nov (lab result)', 'Warfarin 5 mg daily'], resolve: ['inr', 'bleed'] } }
    // without the lab result the 3.8 is an invented number; with it the link stands
    expect(groundLiveLink(raw, menon, [], heard, []).refused).toMatch(/number 3.8/)
    expect(groundLiveLink(raw, menon, [], heard, [], ['INR 3.8 on 26 Nov (lab result)']).link).toMatchObject({ text: 'Headaches · INR 3.8 on warfarin', at: 40 })
  })

  it('sends no name or email to the model, for the partner or the test doctor', () => {
    const a = JSON.stringify(liveInput(okafor, [bloods, xray], undefined, said, 'Check · Thirst · Ca 2.71 high', []))
    const b = JSON.stringify(doctorInput(okafor, undefined, said, undefined))
    for (const s of [a, b]) {
      expect(s).not.toMatch(/okafor/i)
      expect(s).not.toContain('@')
    }
    expect(doctorLine({ say: '**Right.** Tell me more\nabout the thirst.' })).toBe('Right. Tell me more about the thirst.')
  })
})

/** A stand-in for DeepSeek that answers the partner and the test doctor. */
function fakeModel(answer: (job: 'live' | 'doctor', body: { messages: { content: string }[] }) => unknown) {
  const calls: string[] = []
  const fetchImpl = async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    const job = String(body.messages[0].content).startsWith('You sit beside a doctor') ? 'live' : 'doctor'
    calls.push(job)
    return new Response(JSON.stringify({ model: body.model, choices: [{ message: { content: JSON.stringify(answer(job, body)) } }], usage: {} }), { status: 200 })
  }
  return { calls, fetchImpl }
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('the live partner in a session', () => {
  function visit() {
    const view: ReportsView = { patient: 'okafor', files: [bloods, xray], ai: 'deepseek' }
    const s = new Session({}, isolatedServices({ readReports: id => (id === 'okafor' ? view : undefined) }))
    s.reset('okafor')
    s.start()
    return s
  }

  it('shows a live link on the lens after the patient speaks, and clears it when the doctor acts on it', async () => {
    const s = visit()
    const { fetchImpl } = fakeModel(job => (job === 'live' ? link({}) : { say: '' }))
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, () => {}, () => {}, { reasonAfterMs: 5, doctorAfterMs: 5 })
    const off = s.on(m => m.type === 'utterance' && p.utterance(m.utterance))
    s.hear('patient', said[1].text, 7)
    await wait(60)
    expect(s.state().suggestion).toMatchObject({ verb: 'Check', text: 'Thirst · Ca 2.71 high' })
    expect(s.state().suggestion?.basis.source).toMatch(/^DeepSeek live · \d+\.\d s$/)
    expect(s.reports?.case?.live?.[0]).toMatchObject({ state: 'heard', quote: said[1].text })
    s.hear('doctor', "I'll recheck the calcium today.", 12)
    expect(s.state().suggestion?.text).not.toBe('Thirst · Ca 2.71 high')
    expect(s.reports?.case?.live?.[0].state).toBe('asked')
    off()
    s.reset()
  })

  it('follows the conversation: a newer connection replaces an older one the doctor has not acted on', async () => {
    const s = visit()
    let n = 0
    const answers = [link({}), link({ verb: 'Ask', text: 'Muddled · Na 129 low', why: 'Sodium 129 is low and can cause confusion.', quote: 'I feel muddled', evidence: ['Sodium 129 mmol/L (low)'], resolve: ['sodium'] })]
    const { fetchImpl } = fakeModel(job => (job === 'live' ? answers[n++] ?? { link: null } : { say: '' }))
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, () => {}, () => {}, { reasonAfterMs: 5, doctorAfterMs: 5 })
    const off = s.on(m => m.type === 'utterance' && p.utterance(m.utterance))
    s.hear('patient', said[1].text, 7)
    await wait(60)
    expect(s.state().suggestion?.text).toBe('Thirst · Ca 2.71 high')
    s.hear('patient', 'I feel muddled, to be honest.', 15)
    await wait(60)
    expect(s.state().suggestion?.text).toBe('Muddled · Na 129 low')
    expect(s.lensLines().shown).toEqual(['Check · Thirst · Ca 2.71 high', 'Ask · Muddled · Na 129 low'])
    off()
    s.reset()
  })

  it('writes DeepSeek\'s breakdown under the sentence and into the note, dropping numbers the patient never said', async () => {
    expect(groundTook({ took: [{ finding: 'Thirst', detail: 'constant' }, { finding: 'Nocturia', detail: null }, { finding: 'Weight loss', detail: '7 kg' }] }, "I'm thirsty all the time and up at night to pee.")).toEqual([{ finding: 'Thirst', detail: 'constant' }, { finding: 'Nocturia' }])
    // numbers said as words count as said: "four or five cans" is 4-5 cans
    expect(groundTook({ took: [{ finding: 'Fizzy drinks', detail: '4-5 cans a day', words: 'four or five cans a day' }] }, 'At work I drink a lot of fizzy drinks, probably four or five cans a day.')).toEqual([{ finding: 'Fizzy drinks', detail: '4-5 cans a day' }])
    // a finding quoting an earlier sentence is a repeat: "What can this be?" holds no finding
    const asked = 'What can this be potentially? I need some consultation here.'
    expect(groundTook({ took: [{ finding: 'Stomach pain', detail: 'started last week', words: 'my stomach pain started last week' }, { finding: 'Chest pain', words: "I've got some chest pain" }] }, asked)).toEqual([])
    expect(groundTook({ took: [{ finding: 'Pain after dairy', words: 'whenever I have food that contains dairy' }] }, 'My stomach pain started last week and whenever I have, you know, food that contains dairy.')).toEqual([{ finding: 'Pain after dairy' }])
    const s = visit()
    const { fetchImpl } = fakeModel(job => (job === 'live' ? { took: [{ finding: 'Thirst', detail: 'constant' }, { finding: 'Nocturia', detail: null }], link: null } : { say: '' }))
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, () => {}, () => {}, { reasonAfterMs: 5, doctorAfterMs: 5 })
    const off = s.on(m => m.type === 'utterance' && p.utterance(m.utterance))
    s.hear('patient', "I'm thirsty all the time and up at night to pee.", 6)
    await wait(60)
    expect(s.utterances.at(-1)?.took).toEqual(expect.arrayContaining(['Thirst · constant', 'Nocturia']))
    // the rules already wrote "Very thirsty": DeepSeek's "Thirst" adds nocturia, not a second thirst
    expect(buildOutputs(s).note.soap.s).toContain('Very thirsty; nocturia')
    // and the lens shows what was heard, like the rules' own lines
    expect(s.state().bullets.map(b => b.text)).toEqual(['Very thirsty', 'Nocturia'])
    off()
    s.reset()
  })

  it('breaks each sentence down once: its own update is not a new sentence, and a known finding is not repeated', async () => {
    const s = visit()
    const { calls, fetchImpl } = fakeModel(job => (job === 'live' ? { took: [{ finding: 'Thirst', detail: 'constant' }], link: null } : { say: '' }))
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, () => {}, () => {}, { reasonAfterMs: 5, doctorAfterMs: 5 })
    const off = s.on(m => m.type === 'utterance' && p.utterance(m.utterance))
    s.hear('patient', "I'm thirsty all the time.", 6)
    await wait(80)
    s.hear('patient', 'Really thirsty, honestly.', 12)
    await wait(80)
    expect(calls.filter(c => c === 'live').length).toBe(2)
    expect(s.utterances[0].took?.filter(t => t === 'Thirst · constant')).toEqual(['Thirst · constant'])
    expect(s.utterances[1].took).toBeUndefined()
    off()
    s.reset()
  })

  it('says what it took from each patient sentence: lens lines and coded findings', () => {
    const s = visit()
    s.hear('patient', "I've had a dry cough for six weeks.", 4)
    const took = s.utterances.at(-1)?.took ?? []
    expect(took.length).toBeGreaterThan(0)
    expect(took.join(' | ')).toMatch(/cough/i)
    s.hear('patient', 'Okay.', 9)
    expect(s.utterances.at(-1)?.took).toBeUndefined()
    s.reset()
  })

  it('the test doctor never talks over the patient: a reply asked for before they carried on is dropped', async () => {
    const s = visit()
    const spoken: string[] = []
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const doctor = !String(body.messages[0].content).startsWith('You sit beside a doctor')
      await wait(doctor ? 40 : 0)
      const content = JSON.stringify(doctor ? { say: `Reply ${spoken.length + 1}.` } : { link: null })
      return new Response(JSON.stringify({ model: body.model, choices: [{ message: { content } }], usage: {} }), { status: 200 })
    }
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, t => spoken.push(t), () => {}, { reasonAfterMs: 5, doctorAfterMs: 5 })
    const off = s.on(m => m.type === 'utterance' && p.utterance(m.utterance))
    p.doctorOn = true
    s.hear('patient', 'I have been thirsty.', 5)
    await wait(20) // the doctor is thinking
    p.activity() // the patient carries on
    await wait(40)
    expect(spoken).toEqual([]) // the first reply was dropped
    await wait(80)
    expect(spoken).toEqual(['Reply 1.']) // answered once they paused
    p.setDoctor(false)
    off()
    s.reset()
  })

  it('the test doctor answers after the patient pauses, and Consult hears it as the doctor', async () => {
    const s = visit()
    const spoken: string[] = []
    const { calls, fetchImpl } = fakeModel(job => (job === 'doctor' ? { say: 'That sounds tiring. How long has the thirst been going on?' } : { link: null }))
    const p = new LivePartner({ OPENROUTER_API_KEY: 'k' }, fetchImpl, s, t => spoken.push(t), () => {}, { reasonAfterMs: 5, doctorAfterMs: 20 })
    const seen: ServerMsg[] = []
    const off = s.on(m => {
      seen.push(m)
      if (m.type === 'utterance') p.utterance(m.utterance)
    })
    p.setDoctor(true)
    await wait(40) // the doctor opens the visit
    s.hear('patient', said[1].text, 7)
    p.activity() // still talking: the doctor waits
    await wait(60)
    expect(spoken.length).toBe(2)
    expect(spoken[1]).toBe('That sounds tiring. How long has the thirst been going on?')
    expect(s.utterances.at(-1)).toMatchObject({ speaker: 'doctor', text: spoken[1] })
    expect(calls.filter(c => c === 'doctor').length).toBe(2)
    p.setDoctor(false)
    off()
    s.reset()
  })
})
