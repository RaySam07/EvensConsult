import { afterEach, describe, expect, it } from 'vitest'
import { Extractor, parseFollowup } from '../src/engine/extract'
import { candidates, isResolved, type VisitFacts } from '../src/engine/safety'
import { emptyInvestigation } from '../src/engine/investigate'
import { drugById } from '../src/engine/rules-data'
import { loadVisit } from '../src/engine/rules'
import { Session } from '../src/session'
import { buildOutputs } from '../src/outputs'
import { isolatedServices } from './isolated-services'

/** Hand-built facts in the shape the rules read: what the patient said they take is in the investigation too. */
function factsOf(f: Omit<VisitFacts, 'inv' | 'durations' | 'docAlerts' | 'record'> & { record: Omit<VisitFacts['record'], 'conditions' | 'age'>; spokenAllergies?: unknown; negatedTags?: unknown }): VisitFacts {
  const inv = emptyInvestigation()
  for (const [id, m] of f.spokenDrugs) inv.taking.set(id, m)
  const { spokenAllergies: _a, negatedTags: _n, ...rest } = f
  return { ...rest, record: { conditions: [], age: NaN, ...f.record }, durations: new Map(), docAlerts: [], inv }
}

const sessions: Session[] = []
function visit(env: Record<string, string | undefined> = {}) {
  const s = new Session({}, isolatedServices({ env }))
  sessions.push(s)
  s.start()
  return s
}
afterEach(async () => {
  for (const s of sessions.splice(0)) {
    await s.delivering
    s.gesture('tap')
    s.reset()
  }
})

describe('extractor', () => {
  it('turns a sentence into a short bullet', () => {
    const x = new Extractor().run("I've had this tightness in my chest for about three days.", 'patient')
    expect(x.tags).toContain('chest_pain')
    expect(x.bullets).toEqual(['Chest tightness · 3 days'])
    const q = new Extractor()
    q.run('Does the pain spread to your arm?', 'doctor')
    const yes = q.run('Yes.', 'patient')
    expect(yes.tags).toContain('radiation_arm_jaw')
    expect(yes.bullets).toContain('Spreads to arm or jaw')
    const family = new Extractor().run('My son has a fever and my mother had a headache.', 'patient')
    expect(family.tags).not.toContain('fever')
    expect(family.tags).not.toContain('headache')
    expect(family.bullets).toEqual([])
    const own = new Extractor().run('My wife has been worried about my chest pain.', 'patient')
    expect(own.tags).toContain('chest_pain')
    const possessive = new Extractor().run("My son's fever is better today.", 'patient')
    expect(possessive.tags).not.toContain('fever')
    const copula = new Extractor().run('She is short of breath.', 'patient')
    expect(copula.tags).not.toContain('breathless')
    const ownDespiteConcern = new Extractor().run('My wife has been worried that I have chest pain.', 'patient')
    expect(ownDespiteConcern.tags).toContain('chest_pain')
    const question = new Extractor().run('Do I have a fever?', 'patient')
    expect(question.tags).not.toContain('fever')
    expect(question.negated).not.toContain('fever')
    const hypothetical = new Extractor().run('If I had chest pain, would that be serious?', 'patient')
    expect(hypothetical.tags).not.toContain('chest_pain')
    const uncertain = new Extractor().run('I am not sure if this is chest pain.', 'patient')
    expect(uncertain.tags).not.toContain('chest_pain')
    expect(uncertain.negated).not.toContain('chest_pain')
    for (const text of ['I might have chest pain.', 'Maybe I have chest pain.', "I don't think I have chest pain."]) {
      const modal = new Extractor().run(text, 'patient')
      expect(modal.tags, text).not.toContain('chest_pain')
      expect(modal.negated, text).not.toContain('chest_pain')
    }
  })

  it('reads a bare "No" as the answer to the last question', () => {
    const e = new Extractor()
    e.run('Does the pain go into your arm or your jaw?', 'doctor')
    const x = e.run('No, it stays in the middle of my chest.', 'patient')
    expect(x.negated).toContain('radiation_arm_jaw')
    expect(x.tags).not.toContain('chest_pain')
    expect(x.bullets).toContain('No spread to arm or jaw')
    for (const text of ['The chest pain is gone now.', 'My chest pain went away.', 'The chest pain is not there anymore.', 'I used to get chest pain.']) {
      const gone = new Extractor().run(text, 'patient')
      expect(gone.tags, text).not.toContain('chest_pain')
      expect(gone.negated, text).toContain('chest_pain')
    }
    expect(new Extractor().run("My chest pain hasn't gone.", 'patient').tags).toContain('chest_pain')
    expect(new Extractor().run('I had a reaction to penicillin.', 'patient').allergies.map(a => a.allergen)).toEqual(['penicillin'])
    expect(new Extractor().run('Penicillin gives me a rash.', 'patient').allergies.map(a => a.allergen)).toEqual(['penicillin'])
    expect(new Extractor().run('I get a rash with penicillin.', 'patient').allergies.map(a => a.allergen)).toEqual(['penicillin'])
    expect(new Extractor().run('I have a penicillin allergy.', 'patient').drugs).toEqual([])
    expect(new Extractor().run('Penicillin gives me a rash.', 'patient').drugs).toEqual([])
    expect(new Extractor().run('Penicillin did not give me a rash.', 'patient').negatedAllergies.map(a => a.allergen)).toEqual(['penicillin'])
    expect(new Extractor().run('I am allergic to penicillin and I take ibuprofen.', 'patient').drugs.map(d => d.id)).toEqual(['ibuprofen'])
    expect(new Extractor().run('I had no reaction to penicillin.', 'patient').bullets).toEqual([])
    expect(new Extractor().run('My chest hurts.', 'patient').tags).toContain('chest_pain')
    expect(new Extractor().run('I cannot breathe.', 'patient').tags).toContain('breathless')
    expect(new Extractor().run('My head is killing me.', 'patient').tags).toContain('headache')
    expect(new Extractor().run('I have a high temp.', 'patient').tags).toContain('fever')
    expect(new Extractor().run('I nearly passed out.', 'patient').bullets).toEqual(['Nearly fainted'])
    expect(new Extractor().run('My throat hurts.', 'patient').tags).toContain('sore_throat')
    expect(new Extractor().run('I am vomiting.', 'patient').tags).toContain('vomiting')
    expect(new Extractor().run('I have diarrhoea.', 'patient').tags).toContain('diarrhoea')
    expect(new Extractor().run('I have lost weight.', 'patient').tags).toContain('weight_loss')
    expect(new Extractor().run('I am coughing up blood.', 'patient').bullets).toEqual(['Coughed blood'])
    expect(new Extractor().run('I had chest pain yesterday.', 'patient').bullets).toEqual(['Chest pain · yesterday'])
    expect(new Extractor().run('I had a headache two days ago.', 'patient').bullets).toEqual(['Headache · 2 days ago'])
    for (const text of ['I deny chest pain.', 'Denies chest pain.', 'I am free of chest pain.']) {
      const denial = new Extractor().run(text, 'patient')
      expect(denial.tags, text).not.toContain('chest_pain')
      expect(denial.negated, text).toContain('chest_pain')
    }
  })

  it('pulls plans, orders, blood pressure and follow-up from the doctor', () => {
    const e = new Extractor()
    const a = e.run("Because you're on warfarin, please stop the ibuprofen. Take paracetamol instead if you need something.", 'doctor')
    expect(a.plans).toEqual(['Stop ibuprofen', 'Paracetamol if needed'])
    const negated = e.run("Don't take ibuprofen; use paracetamol instead.", 'doctor')
    expect(negated.plans).toEqual(['Stop ibuprofen', 'Start paracetamol'])
    const noLeak = e.run("Don't take ibuprofen; paracetamol is safer.", 'doctor')
    expect(noLeak.plans).toEqual(['Stop ibuprofen'])
    const keep = e.run("Don't stop your warfarin; keep taking it.", 'doctor')
    expect(keep.plans).toEqual(['Continue warfarin'])
    const emDash = e.run('Stop the ibuprofen — use paracetamol if you need it.', 'doctor')
    expect(emDash.plans).toEqual(['Stop ibuprofen', 'Paracetamol if needed'])
    const singleClause = e.run('stop the ibuprofen and use paracetamol if you need it', 'doctor')
    expect(singleClause.plans).toEqual(['Stop ibuprofen', 'Paracetamol if needed'])
    const doNotStart = e.run('Do not start aspirin while this settles.', 'doctor')
    expect(doNotStart.plans).toEqual(['Avoid aspirin'])
    const prescribed = e.run("I'll prescribe amoxicillin.", 'doctor')
    expect(prescribed.plans).toEqual(['Start amoxicillin'])
    const rejectedComma = e.run('Start paracetamol, not ibuprofen.', 'doctor')
    expect(rejectedComma.plans).toEqual(['Start paracetamol'])
    const rejectedAlternative = e.run('Take paracetamol instead of ibuprofen.', 'doctor')
    expect(rejectedAlternative.plans).toEqual(['Start paracetamol'])
    const declinedPrescription = e.run("I won't prescribe amoxicillin.", 'doctor')
    expect(declinedPrescription.plans).toEqual([])
    const priorPrescription = e.run('I prescribed it yesterday. Amoxicillin is irrelevant today.', 'doctor')
    expect(priorPrescription.plans).toEqual([])
    expect(priorPrescription.prescribedDrugs).toEqual([])
    expect(e.run('Start amlodipine 5 mg once daily.', 'doctor').plans).toEqual(['Start amlodipine 5 mg once daily'])
    expect(e.run("I'll prescribe amoxicillin 500mg three times daily.", 'doctor').plans).toEqual(['Start amoxicillin 500 mg three times daily'])
    expect(e.run('Take ibuprofen 400 mg if needed.', 'doctor').plans).toEqual(['Ibuprofen 400 mg if needed'])
    expect(e.run('Increase amlodipine to 10 mg once daily.', 'doctor').plans).toEqual(['Increase amlodipine to 10 mg once daily'])
    expect(e.run('Reduce warfarin to 4 mg.', 'doctor').plans).toEqual(['Reduce warfarin to 4 mg'])
    expect(e.run('Take amoxicillin 500 mg three times daily for seven days.', 'doctor').plans).toEqual(['Start amoxicillin 500 mg three times daily for seven days'])
    expect(e.run('Start amlodipine once daily.', 'doctor').plans).toEqual(['Start amlodipine once daily'])
    const b = e.run("Your blood pressure is 138 over 86. I'd like an ECG today.", 'doctor')
    expect(b.obs).toEqual(['BP 138/86'])
    expect(e.run('Your blood pressure was 152 over 94 last week. Today it is 138 over 86.', 'doctor').obs).toEqual(['BP 138/86'])
    expect(e.run('Today your blood pressure is 138 over 86. Last week it was 152 over 94.', 'doctor').obs).toEqual(['BP 138/86'])
    expect(e.run('Your blood pressure was 152 over 94 last week.', 'doctor').obs).toEqual([])
    expect(e.run('Your pulse is 92.', 'doctor').obs).toEqual(['Pulse 92'])
    expect(e.run('Your pulse was 110 last week.', 'doctor').obs).toEqual([])
    expect(e.run('Your temperature is 38.5 degrees celsius.', 'doctor').obs).toEqual(['Temp 38.5°C'])
    expect(e.run('Oxygen saturation is 94 percent.', 'doctor').obs).toEqual(['SpO2 94%'])
    expect(e.run('Respiratory rate is 22 breaths per minute.', 'doctor').obs).toEqual(['RR 22/min'])
    expect(b.orders).toEqual(['ECG'])
    expect(e.run('I do not think we need an ECG.', 'doctor').orders).toEqual([])
    expect(e.run('Should we order an ECG?', 'doctor').orders).toEqual([])
    expect(e.run('Have you had an ECG?', 'doctor').orders).toEqual([])
    expect(e.run('Do an ECG today.', 'doctor').orders).toEqual(['ECG'])
    expect(e.run("We don't need an ECG.", 'doctor').cancelledOrders).toEqual(['ECG'])
    expect(e.run('Cancel the chest X-ray.', 'doctor').cancelledOrders).toEqual(['X-ray'])
    expect(e.run('I would like a complete blood count.', 'doctor').orders).toEqual(['CBC'])
    expect(e.run('Cancel the complete blood count.', 'doctor').cancelledOrders).toEqual(['CBC'])
    const c = e.run("Come back on Tuesday morning and we'll go through the results.", 'doctor')
    expect(c.followup).toBe('Tuesday morning')
    expect(e.run('No need for a follow-up.', 'doctor').cancelledFollowup).toBe(true)
    expect(e.run('Come back Tuesday. Actually, no follow-up.', 'doctor').cancelledFollowup).toBe(true)
    expect(e.run('No follow-up. Actually, come back Tuesday morning.', 'doctor').followup).toBe('Tuesday morning')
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
    expect(seen[8]).toBe('Note: INR 3.8 · on warfarin · bleeding risk')
    // the doctor stops the ibuprofen, so the note goes and the ECG check comes back
    expect(seen[9]).toBe('Check: ECG')
    // the doctor orders the ECG: the investigator offers what to rule out next
    expect(seen[10]).toBe('Consider: Angina? · ECG, chest pain clinic')
    // never a suggestion the doctor had already covered
    expect(seen.filter(Boolean).every(x => !x!.startsWith('Ask'))).toBe(true)
  })

  it('explains the note with what was heard, the record and the source', () => {
    const s = visit()
    playUntil(s, 40)
    const g = s.state().suggestion!
    expect(g.basis.heard).toContain('ibuprofen')
    expect(g.basis.at).toBe('00:40')
    expect(g.basis.record).toBe('Warfarin · INR 3.8 · 26 Nov')
    expect(g.basis.source).toBe('Warfarin label · Gmail INR')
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
      'BP 138/86 · was 152/94', // today's reading next to the last one in memory
    ])
    const o = buildOutputs(s)
    // the plan of action: what the doctor agreed, the next steps for what was raised, and the safety-net words
    expect(o.note.soap.p.startsWith('Agreed: stop ibuprofen; paracetamol if needed; ECG today; review Tuesday morning. ')).toBe(true)
    expect(o.note.soap.p).toContain('Angina: resting 12-lead ECG; refer to the rapid-access chest pain clinic')
    expect(o.note.soap.p).toContain('Safety-net to give: call 999 if chest pain comes on at rest')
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
    expect(s.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')
    const spoken = visit()
    spoken.reset('nasser')
    spoken.start()
    spoken.hear('patient', 'I am allergic to penicillin.', 5)
    spoken.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(spoken.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')
    expect(spoken.state().suggestion?.basis.risk).toBe('Allergy said this visit')
    const bareAnswer = visit()
    bareAnswer.reset('nasser')
    bareAnswer.start()
    bareAnswer.hear('doctor', 'Any allergies?', 4)
    bareAnswer.hear('patient', 'Penicillin.', 5)
    bareAnswer.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(bareAnswer.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')
    expect(bareAnswer.bullets.map(b => b.text)).toContain('Penicillin allergy')
    const directQuestion = visit()
    directQuestion.reset('nasser')
    directQuestion.start()
    directQuestion.hear('doctor', 'Are you allergic to penicillin?', 4)
    directQuestion.hear('doctor', "I'll prescribe amoxicillin.", 6)
    expect(directQuestion.state().suggestion).toBeUndefined()
    directQuestion.reset('nasser')
    directQuestion.start()
    directQuestion.hear('doctor', 'Are you allergic to penicillin?', 4)
    directQuestion.hear('patient', 'Yes.', 5)
    directQuestion.hear('doctor', "I'll prescribe amoxicillin.", 6)
    expect(directQuestion.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')
    expect(directQuestion.coded.some(c => c.text === 'Penicillin (said)')).toBe(false)
    const directDenial = visit()
    directDenial.reset('nasser')
    directDenial.start()
    directDenial.hear('doctor', 'Are you allergic to penicillin?', 4)
    directDenial.hear('patient', 'No.', 5)
    directDenial.hear('doctor', "I'll prescribe amoxicillin.", 6)
    expect(directDenial.state().suggestion).toBeUndefined()
    expect(directDenial.bullets.map(b => b.text)).not.toContain('Not taking penicillin')
    const deniedAnswer = visit()
    deniedAnswer.hear('patient', 'I took ibuprofen this week.', 3)
    expect(deniedAnswer.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    deniedAnswer.hear('doctor', 'Are you taking ibuprofen?', 4)
    deniedAnswer.hear('patient', 'No.', 5)
    expect(deniedAnswer.state().suggestion?.verb).not.toBe('Note')
    const retracted = visit()
    retracted.reset('nasser')
    retracted.start()
    retracted.hear('patient', 'I am allergic to penicillin.', 4)
    retracted.hear('patient', 'Sorry, I am not allergic to penicillin.', 6)
    retracted.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(retracted.state().suggestion?.verb).not.toBe('Note')
    const recordDenial = visit()
    recordDenial.hear('patient', 'I am not allergic to penicillin.', 5)
    expect(recordDenial.state().suggestion?.id).toBe('allergy-reconcile:penicillin')
    expect(recordDenial.state().suggestion?.text).toBe('Confirm penicillin allergy')
    expect(recordDenial.bullets.map(b => b.text)).toContain('No penicillin allergy')
    recordDenial.hear('doctor', 'Are you allergic to penicillin?', 6)
    expect(recordDenial.state().suggestion?.id).toBe('allergy-reconcile:penicillin')
    recordDenial.hear('doctor', 'She is not allergic to penicillin.', 8)
    expect(recordDenial.state().suggestion?.id).not.toBe('allergy-reconcile:penicillin')
    const recordAffirmation = visit()
    recordAffirmation.hear('patient', 'I am not allergic to penicillin.', 5)
    recordAffirmation.hear('patient', 'Sorry, I mean I am allergic to penicillin.', 7)
    expect(recordAffirmation.state().suggestion?.id).not.toBe('allergy-reconcile:penicillin')
    expect(recordAffirmation.bullets.map(b => b.text)).not.toContain('No penicillin allergy')
    const alias = visit()
    alias.reset('nasser')
    alias.start()
    alias.hear('patient', 'I am allergic to amoxicillin.', 5)
    alias.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(alias.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')

    const sameSentenceCorrection = visit()
    sameSentenceCorrection.reset('nasser')
    sameSentenceCorrection.start()
    sameSentenceCorrection.hear('patient', 'I am allergic to penicillin, but actually I am not allergic to penicillin.', 5)
    sameSentenceCorrection.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(sameSentenceCorrection.state().suggestion?.verb).not.toBe('Note')

    const reversedCorrection = visit()
    reversedCorrection.reset('nasser')
    reversedCorrection.start()
    reversedCorrection.hear('patient', 'I am not allergic to penicillin, but actually I am allergic to penicillin.', 5)
    reversedCorrection.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(reversedCorrection.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')

    const fluclox = visit()
    fluclox.reset('nasser')
    fluclox.start()
    fluclox.hear('patient', 'I am allergic to penicillin.', 5)
    fluclox.hear('doctor', "I'll prescribe flucloxacillin.", 10)
    expect(fluclox.state().suggestion?.text).toBe('Flucloxacillin · penicillin allergy')

    const familyAllergy = visit()
    familyAllergy.reset('nasser')
    familyAllergy.start()
    familyAllergy.hear('patient', 'My father is allergic to penicillin.', 5)
    familyAllergy.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(familyAllergy.state().suggestion?.verb).not.toBe('Note')

    const plural = visit()
    plural.reset('nasser')
    plural.start()
    plural.hear('patient', 'I am allergic to penicillins.', 5)
    plural.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(plural.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')

    const british = visit()
    british.reset('nasser')
    british.start()
    british.hear('patient', 'I am allergic to amoxycillin.', 5)
    british.hear('doctor', "I'll prescribe amoxycillin.", 10)
    expect(british.state().suggestion?.text).toBe('Amoxicillin · penicillin allergy')
    const exact = visit()
    exact.reset('nasser')
    exact.start()
    exact.hear('patient', 'I am allergic to ibuprofen.', 5)
    expect(exact.bullets.map(b => b.text)).toContain('Ibuprofen allergy')
    exact.hear('doctor', "I'll prescribe ibuprofen.", 10)
    expect(exact.state().suggestion?.text).toBe('Ibuprofen allergy · same medicine')
    expect(exact.state().suggestion?.basis.risk).toBe('Allergy said this visit')

    const exactDirect = visit()
    exactDirect.reset('nasser')
    exactDirect.start()
    exactDirect.hear('doctor', 'Are you allergic to ibuprofen?', 4)
    exactDirect.hear('patient', 'Yes.', 5)
    exactDirect.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(exactDirect.state().suggestion?.text).toBe('Ibuprofen allergy · same medicine')

    const exactDenied = visit()
    exactDenied.reset('nasser')
    exactDenied.start()
    exactDenied.hear('patient', 'I am allergic to ibuprofen.', 4)
    exactDenied.hear('patient', 'Sorry, I am not allergic to ibuprofen.', 6)
    exactDenied.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(exactDenied.state().suggestion?.verb).not.toBe('Note')
    expect(exactDenied.bullets.map(b => b.text)).not.toContain('Ibuprofen allergy')

    const exactFamily = visit()
    exactFamily.reset('nasser')
    exactFamily.start()
    exactFamily.hear('patient', 'My father is allergic to ibuprofen.', 4)
    exactFamily.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(exactFamily.state().suggestion?.verb).not.toBe('Note')

    const classAllergy = visit()
    classAllergy.reset('nasser')
    classAllergy.start()
    classAllergy.hear('patient', 'I am allergic to NSAIDs.', 4)
    expect(classAllergy.bullets.map(b => b.text)).toContain('NSAID allergy')
    classAllergy.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(classAllergy.state().suggestion?.text).toBe('Ibuprofen · NSAID allergy')

    const classDirect = visit()
    classDirect.reset('nasser')
    classDirect.start()
    classDirect.hear('doctor', 'Are you allergic to NSAIDs?', 4)
    classDirect.hear('patient', 'Yes.', 5)
    classDirect.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(classDirect.state().suggestion?.text).toBe('Ibuprofen · NSAID allergy')

    const classBare = visit()
    classBare.reset('nasser')
    classBare.start()
    classBare.hear('doctor', 'Any allergies?', 4)
    classBare.hear('patient', 'NSAID.', 5)
    classBare.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(classBare.state().suggestion?.text).toBe('Ibuprofen · NSAID allergy')

    const classDenied = visit()
    classDenied.reset('nasser')
    classDenied.start()
    classDenied.hear('patient', 'I am allergic to NSAIDs.', 4)
    classDenied.hear('patient', 'Sorry, I am not allergic to NSAIDs.', 6)
    classDenied.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(classDenied.state().suggestion?.verb).not.toBe('Note')
    expect(classDenied.bullets.map(b => b.text)).not.toContain('NSAID allergy')

    const classFamily = visit()
    classFamily.reset('nasser')
    classFamily.start()
    classFamily.hear('patient', 'My father is allergic to NSAIDs.', 4)
    classFamily.hear('doctor', "I'll prescribe ibuprofen.", 8)
    expect(classFamily.state().suggestion?.verb).not.toBe('Note')

    const classSafe = visit()
    classSafe.reset('nasser')
    classSafe.start()
    classSafe.hear('patient', 'I am allergic to NSAIDs.', 4)
    classSafe.hear('doctor', "I'll prescribe paracetamol.", 8)
    expect(classSafe.state().suggestion?.text).not.toBe('Paracetamol · NSAID allergy')

    const sulfa = visit()
    sulfa.reset('nasser')
    sulfa.start()
    sulfa.hear('patient', 'I am allergic to sulfa.', 4)
    expect(sulfa.bullets.map(b => b.text)).toContain('Sulfa allergy')
    sulfa.hear('doctor', "I'll prescribe co-trimoxazole.", 8)
    expect(sulfa.state().suggestion?.text).toBe('Co-trimoxazole · sulfa allergy')

    const sulfaBrand = visit()
    sulfaBrand.reset('nasser')
    sulfaBrand.start()
    sulfaBrand.hear('patient', 'I am allergic to sulfa.', 4)
    sulfaBrand.hear('doctor', "I'll prescribe Septrin.", 8)
    expect(sulfaBrand.state().suggestion?.text).toBe('Co-trimoxazole · sulfa allergy')

    const plainTrimethoprim = visit()
    plainTrimethoprim.reset('nasser')
    plainTrimethoprim.start()
    plainTrimethoprim.hear('patient', 'I am allergic to sulfa.', 4)
    plainTrimethoprim.hear('doctor', "I'll prescribe trimethoprim.", 8)
    expect(plainTrimethoprim.state().suggestion?.verb).not.toBe('Note')

    const combinationPlan = visit()
    combinationPlan.hear('doctor', "I'll prescribe co-trimoxazole twice daily for five days.", 8)
    expect(combinationPlan.plans).toEqual(['Start co-trimoxazole twice daily for five days'])

    const opioidAllergy = visit()
    opioidAllergy.reset('nasser')
    opioidAllergy.start()
    opioidAllergy.hear('patient', 'I am allergic to opioids.', 4)
    expect(opioidAllergy.bullets.map(b => b.text)).toContain('Opioid allergy')
    opioidAllergy.hear('doctor', "I'll prescribe tramadol.", 8)
    expect(opioidAllergy.state().suggestion?.text).toBe('Tramadol · opioid allergy')

    const opiateAllergy = visit()
    opiateAllergy.reset('nasser')
    opiateAllergy.start()
    opiateAllergy.hear('patient', 'I am allergic to opiates.', 4)
    opiateAllergy.hear('doctor', "I'll prescribe codeine.", 8)
    expect(opiateAllergy.state().suggestion?.text).toBe('Codeine · opioid allergy')

    const macrolideAllergy = visit()
    macrolideAllergy.reset('nasser')
    macrolideAllergy.start()
    macrolideAllergy.hear('patient', 'I am allergic to macrolides.', 4)
    expect(macrolideAllergy.bullets.map(b => b.text)).toContain('Macrolide allergy')
    macrolideAllergy.hear('doctor', "I'll prescribe clarithromycin.", 8)
    expect(macrolideAllergy.state().suggestion?.text).toBe('Clarithromycin · macrolide allergy')

    const macrolideSafe = visit()
    macrolideSafe.reset('nasser')
    macrolideSafe.start()
    macrolideSafe.hear('patient', 'I am allergic to macrolides.', 4)
    macrolideSafe.hear('doctor', "I'll prescribe trimethoprim.", 8)
    expect(macrolideSafe.state().suggestion?.verb).not.toBe('Note')

    const doxycyclinePlan = visit()
    doxycyclinePlan.hear('doctor', "I'll prescribe doxycycline twice daily for seven days.", 8)
    expect(doxycyclinePlan.plans).toEqual(['Start doxycycline twice daily for seven days'])

    const doxycyclineExact = visit()
    doxycyclineExact.reset('nasser')
    doxycyclineExact.start()
    doxycyclineExact.hear('patient', 'I am allergic to doxycycline.', 4)
    doxycyclineExact.hear('doctor', "I'll prescribe Vibramycin.", 8)
    expect(doxycyclineExact.state().suggestion?.text).toBe('Doxycycline allergy · same medicine')

    const tetracyclineClass = visit()
    tetracyclineClass.reset('nasser')
    tetracyclineClass.start()
    tetracyclineClass.hear('patient', 'I am allergic to tetracyclines.', 4)
    tetracyclineClass.hear('doctor', "I'll prescribe doxycycline.", 8)
    expect(tetracyclineClass.state().suggestion?.text).toBe('Doxycycline · tetracycline allergy')

    const azithromycinMacrolide = visit()
    azithromycinMacrolide.reset('nasser')
    azithromycinMacrolide.start()
    azithromycinMacrolide.hear('patient', 'I am allergic to macrolides.', 4)
    azithromycinMacrolide.hear('doctor', "I'll prescribe azithromycin.", 8)
    expect(azithromycinMacrolide.state().suggestion?.text).toBe('Azithromycin · macrolide allergy')

    const denied = visit()
    denied.reset('nasser')
    denied.start()
    denied.hear('patient', 'I am not allergic to penicillin.', 5)
    denied.hear('doctor', "I'll prescribe amoxicillin.", 10)
    expect(denied.state().suggestion?.verb).not.toBe('Note')


    const noKnown = visit()
    noKnown.reset('nasser')
    noKnown.start()
    noKnown.hear('patient', 'I have no known allergies.', 2)
    expect(noKnown.bullets.map(b => b.text)).toContain('No known allergies')
    noKnown.hear('doctor', "I'll prescribe ibuprofen.", 5)
    noKnown.hear('doctor', 'Take it twice daily.', 10)
    expect(noKnown.state().suggestion?.id).not.toBe('ask-allergies')

    const genericAnswer = visit()
    genericAnswer.reset('nasser')
    genericAnswer.start()
    genericAnswer.hear('doctor', 'Any allergies?', 2)
    genericAnswer.hear('patient', 'No.', 3)
    expect(genericAnswer.bullets.map(b => b.text)).toContain('No known allergies')

    const noKnownCorrection = visit()
    noKnownCorrection.reset('nasser')
    noKnownCorrection.start()
    noKnownCorrection.hear('patient', 'I am allergic to penicillin.', 2)
    expect(noKnownCorrection.bullets.map(b => b.text)).toContain('Penicillin allergy')
    noKnownCorrection.hear('patient', 'Sorry, I have no known allergies.', 4)
    expect(noKnownCorrection.bullets.map(b => b.text)).not.toContain('Penicillin allergy')
    expect(noKnownCorrection.bullets.map(b => b.text)).toContain('No known allergies')
    noKnownCorrection.hear('doctor', "I'll prescribe amoxicillin.", 8)
    expect(noKnownCorrection.state().suggestion?.verb).not.toBe('Note')

    const noKnownPositive = visit()
    noKnownPositive.reset('nasser')
    noKnownPositive.start()
    noKnownPositive.hear('patient', 'I have no known allergies.', 2)
    noKnownPositive.hear('patient', 'Sorry, I mean I am allergic to penicillin.', 4)
    expect(noKnownPositive.bullets.map(b => b.text)).not.toContain('No known allergies')
    expect(noKnownPositive.bullets.map(b => b.text)).toContain('Penicillin allergy')

    const noKnownConflict = visit()
    noKnownConflict.hear('patient', 'I have no known allergies.', 2)
    expect(noKnownConflict.state().suggestion?.id).toBe('allergy-reconcile:no-known')
    expect(noKnownConflict.state().suggestion?.text).toBe('Confirm penicillin allergy')


    const unknown = visit()
    unknown.reset('nasser')
    unknown.start()
    unknown.hear('patient', 'I am allergic to sulfa.', 2)
    expect(unknown.bullets.map(b => b.text)).toContain('Sulfa allergy')
    unknown.hear('patient', 'Sorry, I am not allergic to sulfa.', 4)
    expect(unknown.bullets.map(b => b.text)).not.toContain('Sulfa allergy')

    const unknownBare = visit()
    unknownBare.reset('nasser')
    unknownBare.start()
    unknownBare.hear('doctor', 'Any allergies?', 2)
    unknownBare.hear('patient', 'Sulfa.', 3)
    expect(unknownBare.bullets.map(b => b.text)).toContain('Sulfa allergy')

    const unknownDirect = visit()
    unknownDirect.reset('nasser')
    unknownDirect.start()
    unknownDirect.hear('doctor', 'Are you allergic to sulfa?', 2)
    unknownDirect.hear('patient', 'Yes.', 3)
    expect(unknownDirect.bullets.map(b => b.text)).toContain('Sulfa allergy')
  })

  it('stays quiet for a safe painkiller on warfarin', () => {
    const s = visit()
    s.hear('patient', 'I took paracetamol for a headache yesterday.', 5)
    expect(s.state().suggestion?.verb).not.toBe('Note')
  })

  it('keeps the consultation checklist off the lens with CHECKLIST=off', () => {
    const quiet = visit({ CHECKLIST: 'off' })
    quiet.hear('patient', 'I get a pain in my chest sometimes.', 4)
    quiet.hear('doctor', 'Okay, let me have a look.', 70)
    expect(quiet.state().suggestion).toBeUndefined()
  })

  it('asks about spread when chest pain is not followed up', () => {
    const s = visit()
    s.hear('patient', 'I get a pain in my chest sometimes.', 4)
    s.hear('doctor', 'Okay, let me have a look.', 20)
    expect(s.state().suggestion).toMatchObject({ verb: 'Ask', text: 'Does it spread to the arm or jaw?' })

    const answeredSpread = visit()
    answeredSpread.hear('patient', 'I have chest pain spreading to my arm.', 1)
    answeredSpread.hear('doctor', 'I have done an ECG.', 5)
    answeredSpread.hear('doctor', 'Anything else?', 16)
    // never asked again; the investigator may still raise what to rule out
    expect(answeredSpread.state().suggestion?.verb).not.toBe('Ask')

    const breathless = visit()
    breathless.hear('patient', 'I have chest pain and I am short of breath.', 1)
    breathless.hear('doctor', 'Does it spread to your arm?', 3)
    breathless.hear('patient', 'No.', 4)
    breathless.hear('doctor', 'Anything else?', 24)
    expect(breathless.state().suggestion).toBeUndefined()

    const blood = visit()
    blood.reset('chen')
    blood.start()
    blood.hear('patient', 'I have been coughing up blood for two days.', 1)
    blood.hear('doctor', 'Anything else?', 20)
    expect(blood.state().suggestion?.text).toBe('Any weight loss?')

    const weight = visit()
    weight.reset('chen')
    weight.start()
    weight.hear('patient', 'I have a cough and weight loss.', 1)
    weight.hear('doctor', 'Anything else?', 20)
    expect(weight.state().suggestion?.text).toBe('Any blood?')

    const both = visit()
    both.reset('chen')
    both.start()
    both.hear('patient', 'I have a cough with weight loss and I am coughing up blood.', 1)
    both.hear('doctor', 'Anything else?', 20)
    expect(both.state().suggestion).toBeUndefined()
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

describe('recalibration', () => {
  it('still catches the interaction when speech-to-text mishears both medicines', () => {
    const s = visit()
    s.hear('patient', 'I took ibu profane a few times this week for the pain.', 40)
    const u = s.utterances.at(-1)!
    expect(u.text).toBe('I took ibuprofen a few times this week for the pain.')
    expect(u.heard).toBe('I took ibu profane a few times this week for the pain.')
    expect(s.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    // The pair is not directional: an NSAID already on record still matters when warfarin is said aloud.
    const ibuprofen = drugById.get('ibuprofen')!
    const warfarin = drugById.get('warfarin')!
    // Rejected alternatives are not exposure: only the prescribed medicine counts.
    const choice = visit()
    choice.hear('doctor', "I'll prescribe paracetamol rather than ibuprofen.", 5)
    expect(choice.state().suggestion?.verb).not.toBe('Note')
    const prescribed = visit()
    prescribed.hear('doctor', "I'll prescribe ibuprofen.", 5)
    expect(prescribed.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    // Bleeding on a blood thinner matters even when the medicine was only said aloud this visit.
    const spokenWarfarin = candidates(factsOf({
      now: 10,
      record: { drugs: [], texts: new Map(), allergies: [], labs: [] },
      spokenAllergies: new Map(),
      deniedAllergies: new Map(),
      noncurrentDrugs: new Map(),
      spokenDrugs: new Map([['warfarin', { drug: warfarin, quote: 'I take warfarin every day.', at: 4 }]]),
      negatedTags: new Map(),
      tags: new Map([['black_stool', { quote: 'My stools have turned black.', at: 8 }]]),
      doctor: [],
    }))
    expect(spokenWarfarin.find(c => c.id === 'rf-bleed-anticoag')?.text).toBe('blood count today')
    const declined = visit()
    declined.hear('doctor', "I won't prescribe ibuprofen.", 5)
    expect(declined.state().suggestion?.verb).not.toBe('Note')
    const contrasted = visit()
    contrasted.hear('doctor', "I'll prescribe paracetamol rather than prescribe ibuprofen.", 5)
    expect(contrasted.state().suggestion?.verb).not.toBe('Note')
    const noChecklist = visit()
    noChecklist.reset('nasser')
    noChecklist.start()
    noChecklist.hear('doctor', "I won't prescribe amoxicillin.", 5)
    noChecklist.hear('doctor', 'Okay.', 12)
    expect(noChecklist.state().suggestion).toBeUndefined()
    const reverse = candidates(factsOf({
      now: 10,
      record: { drugs: [ibuprofen], texts: new Map([[ibuprofen.id, 'Ibuprofen 400 mg PRN']]), allergies: [], labs: [] },
      spokenAllergies: new Map(),
      deniedAllergies: new Map(),
      noncurrentDrugs: new Map(),
      spokenDrugs: new Map([['warfarin', { drug: warfarin, quote: 'I take warfarin every day.', at: 5 }]]),
      negatedTags: new Map(),
      tags: new Map(),
      doctor: [],
    }))
    expect(reverse.find(c => c.id.startsWith('anticoag-nsaid:'))?.text).toBe('Ibuprofen + warfarin · avoid NSAIDs')
    const oxycodone = drugById.get('oxycodone')!
    const alprazolam = drugById.get('alprazolam')!
    const exactNames = candidates(factsOf({
      now: 10,
      record: { drugs: [], texts: new Map(), allergies: [], labs: [] },
      spokenAllergies: new Map(),
      deniedAllergies: new Map(),
      noncurrentDrugs: new Map(),
      spokenDrugs: new Map([
        ['oxycodone', { drug: oxycodone, quote: 'I take oxycodone.', at: 3 }],
        ['alprazolam', { drug: alprazolam, quote: 'I took alprazolam last night.', at: 4 }],
      ]),
      negatedTags: new Map(),
      tags: new Map(),
      doctor: [],
    }))
    expect(exactNames.find(c => c.id === 'opioid-benzo:oxycodone:alprazolam')?.text).toBe('Oxycodone + alprazolam · opioid + benzo')
    const resolutionBase = { id: 'x', verb: 'Check' as const, text: 'ECG', basis: {}, priority: 1, createdAt: 2, resolve: ['ecg', 'stop'] }
    expect(isResolved(resolutionBase, [{ quote: "I won't stop ibuprofen.", at: 3 }])).toBe(false)
    expect(isResolved(resolutionBase, [{ quote: 'Should we order an ECG?', at: 3 }])).toBe(false)
    expect(isResolved(resolutionBase, [{ quote: "I'll order an ECG today.", at: 3 }])).toBe(true)
    expect(isResolved(resolutionBase, [{ quote: 'Do an ECG today.', at: 3 }])).toBe(true)
    expect(isResolved(resolutionBase, [{ quote: 'The pain is nonstop.', at: 3 }])).toBe(false)
    expect(isResolved(resolutionBase, [{ quote: 'So, we will stop it?', at: 3 }])).toBe(false)
    const reconcileBase = { ...resolutionBase, resolve: ['is allergic'], resolveNegative: ['not allergic'] }
    expect(isResolved(reconcileBase, [{ quote: 'She is not allergic.', at: 3 }])).toBe(true)
    expect(isResolved(reconcileBase, [{ quote: "I don't know if she is allergic.", at: 3 }])).toBe(false)
    expect(isResolved(reconcileBase, [{ quote: 'Is she allergic?', at: 3 }])).toBe(false)
    expect(new Extractor().run('I take erythromycin.', 'patient').drugs[0]?.id).toBe('erythromycin')
    expect(new Extractor().run('I use a triptan.', 'patient').drugs[0]?.id).toBe('triptan')
  })

  it('leaves ordinary sentences alone', () => {
    const s = visit()
    s.hear('patient', 'I was in the war, fair enough, and I prefer the morning.', 5)
    expect(s.utterances[0].fixes).toBeUndefined()
  })

  it("re-reads the visit when the doctor corrects a line, and learns the fix", () => {
    const s = visit()
    s.hear('patient', 'I took some Bruce fen this week.', 30)
    expect(s.state().suggestion?.verb).not.toBe('Note')
    s.correct(0, { text: 'I took some Brufen this week.' })
    expect(s.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    // A semantic edit is not a speech correction: moving Tuesday to Wednesday must not rewrite future Tuesdays.
    s.hear('patient', 'I will come back on Tuesday morning.', 50)
    s.correct(1, { text: 'I will come back on Wednesday morning.' })
    s.hear('patient', 'I took 5 milligrams.', 55)
    s.correct(2, { text: 'I took 10 milligrams.' })
    // next time the same mishearing is fixed before anyone sees it
    s.reset()
    s.start()
    s.hear('patient', 'I will come back on Tuesday morning.', 4)
    expect(s.utterances[0].text).toBe('I will come back on Tuesday morning.')
    s.hear('patient', 'I took 5 milligrams.', 5)
    expect(s.utterances[1].text).toBe('I took 5 milligrams.')
    s.hear('patient', 'I took some Bruce fen again.', 6)
    expect(s.utterances[2].text).toBe('I took some Brufen again.')
  })

  it('moves a line to the right speaker', () => {
    const s = visit()
    s.hear('doctor', 'My chest feels tight when I climb the stairs.', 5)
    expect(s.bullets).toHaveLength(0)
    s.correct(0, { speaker: 'patient' })
    expect(s.bullets.map(b => b.text)).toContain('Worse on stairs')
  })
})

describe('the lens keeps up', () => {
  it('revises a duration in place instead of adding a line', () => {
    const s = visit()
    s.hear('patient', "I've had this tightness in my chest for about three days.", 5)
    s.hear('patient', "Actually, it's been more like a week.", 9)
    expect(s.bullets.map(b => b.text)).toEqual(['Chest tightness · 1 week'])
  })

  it('strikes the last line and keeps it gone', () => {
    const s = visit()
    s.hear('patient', 'I feel dizzy in the mornings.', 5)
    s.strike()
    expect(s.bullets).toHaveLength(0)
    s.hear('patient', 'I feel dizzy in the mornings, like I said.', 9)
    expect(s.bullets).toHaveLength(0)
  })

  it('raises a safety note from the running partial, before the sentence ends', () => {
    const s = visit()
    s.preview('I took ibuprofen a few')
    expect(s.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
  })

  it('does not act early on anything that is not urgent', () => {
    const s = visit()
    s.preview('I took paracetamol')
    expect(s.state().suggestion).toBeUndefined()
    s.hear('patient', 'I took paracetamol for a headache.', 5)
    expect(s.coded.some(c => c.text === 'Paracetamol (said)')).toBe(true)
  })

  it('does not treat an allergy, refusal or stopped medicine as current use', () => {
    const s = visit()
    s.hear('patient', "I never take ibuprofen, and I'm allergic to penicillin.", 5)
    expect(s.state().suggestion?.verb).not.toBe('Note')
    const stopped = visit()
    stopped.hear('patient', 'I stopped taking ibuprofen last month.', 5)
    expect(stopped.state().suggestion?.verb).not.toBe('Note')
    const avoiding = visit()
    avoiding.hear('patient', 'I was told to avoid ibuprofen.', 5)
    expect(avoiding.state().suggestion?.verb).not.toBe('Note')
    const past = visit()
    past.hear('patient', 'I used to take ibuprofen years ago.', 5)
    expect(past.state().suggestion?.verb).not.toBe('Note')
    const remote = visit()
    remote.hear('patient', 'I took ibuprofen once last year.', 5)
    expect(remote.state().suggestion?.verb).not.toBe('Note')
    remote.hear('patient', 'Last year I used ibuprofen for a week.', 7)
    expect(remote.state().suggestion?.verb).not.toBe('Note')
    const pastTense = visit()
    pastTense.hear('patient', 'I was on ibuprofen.', 5)
    expect(pastTense.state().suggestion?.verb).not.toBe('Note')
    pastTense.hear('patient', 'I had been taking ibuprofen until last month.', 7)
    expect(pastTense.state().suggestion?.verb).not.toBe('Note')
    const nonadherent = visit()
    nonadherent.hear('patient', 'I was prescribed ibuprofen but never took it.', 5)
    expect(nonadherent.state().suggestion?.verb).not.toBe('Note')
    expect(nonadherent.bullets.map(b => b.text)).not.toContain('Took ibuprofen')
    nonadherent.hear('patient', 'I was prescribed ibuprofen but have not started it.', 7)
    expect(nonadherent.state().suggestion?.verb).not.toBe('Note')
    const started = visit()
    started.hear('patient', 'I started ibuprofen today.', 5)
    expect(started.bullets.map(b => b.text)).toContain('Started ibuprofen today')
    const told = visit()
    told.hear('patient', 'The doctor told me to stop ibuprofen.', 5)
    expect(told.state().suggestion?.verb).not.toBe('Note')
    const resumed = visit()
    resumed.hear('patient', 'I stopped taking ibuprofen last month, but I took some today.', 5)
    expect(resumed.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const retracted = visit()
    retracted.hear('patient', 'I took ibuprofen this week.', 5)
    expect(retracted.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    retracted.hear('patient', 'Sorry, I mean I stopped taking ibuprofen last month.', 8)
    expect(retracted.state().suggestion?.verb).not.toBe('Note')
    const family = visit()
    family.hear('patient', 'My father takes ibuprofen.', 5)
    expect(family.state().suggestion?.verb).not.toBe('Note')
    const permission = visit()
    permission.hear('patient', 'Can I take ibuprofen?', 5)
    expect(permission.state().suggestion?.verb).not.toBe('Note')
    const hypothetical = visit()
    hypothetical.hear('patient', 'If I took ibuprofen, would that be bad?', 5)
    expect(hypothetical.state().suggestion?.verb).not.toBe('Note')
    const sameSentenceRetraction = visit()
    sameSentenceRetraction.hear('patient', 'I took ibuprofen today, but actually I stopped taking ibuprofen last month.', 5)
    expect(sameSentenceRetraction.state().suggestion?.verb).not.toBe('Note')
    const symptomCorrection = visit()
    symptomCorrection.hear('patient', 'I have chest pain.', 4)
    expect(symptomCorrection.bullets.map(b => b.text).some(b => b.startsWith('Chest pain'))).toBe(true)
    symptomCorrection.hear('patient', 'Sorry, I mean I do not have chest pain.', 6)
    expect(symptomCorrection.bullets.map(b => b.text).some(b => b.startsWith('Chest pain'))).toBe(false)
    const radiationReversal = visit()
    radiationReversal.hear('doctor', 'Does the pain spread to your arm?', 4)
    radiationReversal.hear('patient', 'No.', 5)
    expect(radiationReversal.bullets.map(b => b.text)).toContain('No spread to arm or jaw')
    radiationReversal.hear('patient', 'Actually, it does spread to my arm.', 7)
    expect(radiationReversal.bullets.map(b => b.text)).toContain('Spreads to arm or jaw')
    expect(radiationReversal.bullets.map(b => b.text)).not.toContain('No spread to arm or jaw')
    const recordConflict = visit()
    recordConflict.hear('patient', 'I stopped taking warfarin last month.', 5)
    expect(recordConflict.state().suggestion?.id).toBe('med-reconcile:warfarin')
    expect(recordConflict.state().suggestion?.verb).toBe('Ask')
    expect(recordConflict.state().suggestion?.text).toBe('Confirm warfarin use')
    expect(recordConflict.bullets.map(b => b.text)).toContain('Not taking warfarin')
    recordConflict.hear('doctor', 'Are you still taking warfarin?', 6)
    expect(recordConflict.state().suggestion?.id).toBe('med-reconcile:warfarin')
    recordConflict.hear('patient', 'Yes.', 7)
    expect(recordConflict.state().suggestion).toBeUndefined()
    expect(recordConflict.bullets.map(b => b.text)).not.toContain('Not taking warfarin')
    const resolvedSymptom = visit()
    resolvedSymptom.hear('patient', 'I have chest pain.', 4)
    expect(resolvedSymptom.bullets.some(b => b.text.startsWith('Chest pain'))).toBe(true)
    resolvedSymptom.hear('patient', 'The chest pain went away.', 6)
    expect(resolvedSymptom.bullets.some(b => b.text.startsWith('Chest pain'))).toBe(false)
    const deniedSymptom = visit()
    deniedSymptom.hear('patient', 'I have chest pain.', 4)
    expect(deniedSymptom.bullets.some(b => b.text.startsWith('Chest pain'))).toBe(true)
    deniedSymptom.hear('patient', 'I have no chest pain.', 6)
    expect(deniedSymptom.bullets.some(b => b.text.startsWith('Chest pain'))).toBe(false)
    const revisedBp = visit()
    revisedBp.hear('doctor', 'Your blood pressure is 138 over 86.', 4)
    expect(revisedBp.obs).toEqual(['BP 138/86'])
    revisedBp.hear('doctor', 'Sorry, it is 128 over 80. Blood pressure, I mean.', 6)
    expect(revisedBp.obs).toEqual(['BP 128/80'])
    const revisedFollowup = visit()
    revisedFollowup.hear('doctor', 'Come back on Tuesday morning.', 4)
    expect(revisedFollowup.followup).toBe('Tuesday morning')
    revisedFollowup.hear('doctor', 'Actually, no follow-up is needed.', 6)
    expect(revisedFollowup.followup).toBeUndefined()
    const revisedOrder = visit()
    revisedOrder.hear('doctor', 'I would like an ECG today.', 4)
    expect(revisedOrder.orders).toEqual(['ECG'])
    revisedOrder.hear('doctor', "Actually, we don't need an ECG.", 6)
    expect(revisedOrder.orders).toEqual([])
    const revisedPlan = visit()
    revisedPlan.hear('doctor', 'Start ibuprofen.', 4)
    expect(revisedPlan.plans).toEqual(['Start ibuprofen'])
    revisedPlan.hear('doctor', 'Stop ibuprofen.', 6)
    expect(revisedPlan.plans).toEqual(['Stop ibuprofen'])
    const cancelledPlan = visit()
    cancelledPlan.hear('doctor', "I'll prescribe ibuprofen.", 4)
    expect(cancelledPlan.plans).toEqual(['Start ibuprofen'])
    cancelledPlan.hear('doctor', "Sorry, I won't prescribe ibuprofen.", 6)
    expect(cancelledPlan.plans).toEqual([])
    const explicitUse = visit()
    explicitUse.hear('patient', 'I took warfarin today.', 5)
    expect(explicitUse.bullets.map(b => b.text)).toContain('Took warfarin today')
    explicitUse.hear('patient', 'Sorry, I mean I stopped taking warfarin last month.', 8)
    expect(explicitUse.bullets.map(b => b.text)).toContain('Not taking warfarin')
    expect(explicitUse.bullets.map(b => b.text).some(b => b.startsWith('Took warfarin'))).toBe(false)
    const sameSentenceReversal = visit()
    sameSentenceReversal.hear('patient', 'I stopped taking ibuprofen last month, but actually I took ibuprofen today.', 5)
    expect(sameSentenceReversal.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const repeated = visit()
    repeated.hear('patient', 'I stopped taking ibuprofen last month. Later I took ibuprofen today.', 5)
    expect(repeated.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const asked = visit()
    asked.hear('doctor', 'Are you taking ibuprofen?', 5)
    expect(asked.state().suggestion?.verb).not.toBe('Note')
    asked.hear('patient', 'Yes, I took some this week.', 6)
    expect(asked.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const bareYes = visit()
    bareYes.hear('doctor', 'Are you taking ibuprofen?', 5)
    bareYes.hear('patient', 'Yes.', 6)
    expect(bareYes.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const occasional = visit()
    occasional.hear('doctor', 'Are you taking ibuprofen?', 5)
    occasional.hear('patient', 'Yes, but not every day.', 6)
    expect(occasional.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const sometimes = visit()
    sometimes.hear('doctor', 'Are you taking ibuprofen?', 5)
    sometimes.hear('patient', 'Sometimes, when my knee hurts.', 6)
    expect(sometimes.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    const contractionDenied = visit()
    contractionDenied.hear('doctor', 'Are you taking ibuprofen?', 5)
    contractionDenied.hear('patient', "I haven't taken it for months.", 6)
    expect(contractionDenied.state().suggestion?.verb).not.toBe('Note')
    const negatedPreview = visit()
    negatedPreview.preview('I stopped taking ibuprofen')
    expect(negatedPreview.state().suggestion?.verb).not.toBe('Note')
    const partial = visit()
    partial.preview('I took ibuprofen')
    expect(partial.state().suggestion?.text).toBe('INR 3.8 · on warfarin · bleeding risk')
    partial.hear('patient', 'I stopped taking ibuprofen last month.', 6)
    expect(partial.state().suggestion?.verb).not.toBe('Note')
  })
})

describe('memory', () => {
  it('shows the last visit in the brief', () => {
    const s = new Session({}, isolatedServices())
    sessions.push(s)
    const rows = s.state().brief!.rows
    expect(rows.at(-1)).toEqual(['Last', '12 Nov · BP 152/94', 'Memory'])
  })
})

describe('codes', () => {
  it('labels each code with its own lens line', () => {
    const s = visit()
    s.hear('patient', 'It gets worse when I climb the stairs, and I feel dizzy.', 5)
    expect(s.coded.find(c => c.code === 'R42')?.text).toBe('Dizzy spells')
  })
})

describe('spoken clock times', () => {
  // Speech-to-text usually emits words ("ten thirty") or split digits ("10 30 am"),
  // not colons — a voice-first product must understand all three exactly.
  const cases: Array<[string, string | undefined]> = [
    ['to wednesday at ten thirty', 'Wednesday 10:30 am'],
    ['to wednesday at half past ten', 'Wednesday 10:30 am'],
    ['to friday at quarter past two', 'Friday 2:15 pm'],
    ['to friday at quarter to eleven', 'Friday 10:45 am'],
    ['to thursday at ten to three', 'Thursday 2:50 pm'],
    ['to tuesday at nine fifteen', 'Tuesday 9:15 am'],
    ['to monday at ten oh five', 'Monday 10:05 am'],
    ['to tuesday at two forty five', 'Tuesday 2:45 pm'],
    ['to monday at noon', 'Monday 12:00 pm'],
    ['at 10 30 am on wednesday', 'Wednesday 10:30 am'],
    ['to wednesday at 10:30 am', 'Wednesday 10:30 am'],
    ['to wednesday at 10am', 'Wednesday 10:00 am'],
    ['to wednesday', 'Wednesday'],
    ['tomorrow', 'Tomorrow'],
    ['next week', 'Next week'],
    ['in three days', 'In 3 days'],
    ['in ten days', 'In 10 days'],
  ]
  for (const [input, want] of cases) {
    it(`parses "${input}"`, () => {
      expect(parseFollowup(input)).toBe(want)
    })
  }
})

describe('plan scope and attribution', () => {
  const plans = (text: string) => new Extractor().run(text, 'doctor').plans
  it('applies one instruction to every medicine in a spoken list', () => {
    expect(plans('Stop ibuprofen, aspirin and naproxen.')).toEqual(['Stop ibuprofen', 'Stop aspirin', 'Stop naproxen'])
    expect(plans('Stop the aspirin, the ibuprofen and the naproxen.')).toEqual(['Stop aspirin', 'Stop ibuprofen', 'Stop naproxen'])
    expect(plans('Stop aspirin, ibuprofen, naproxen.')).toEqual(['Stop aspirin', 'Stop ibuprofen', 'Stop naproxen'])
    expect(plans("Don't take ibuprofen or naproxen.")).toEqual(['Stop ibuprofen', 'Stop naproxen'])
    expect(plans('Stop ibuprofen, paracetamol is fine.')).toEqual(['Stop ibuprofen'])
  })
  it('ends an instruction at "but"', () => {
    expect(plans('Keep the warfarin but stop the aspirin.')).toEqual(['Continue warfarin', 'Stop aspirin'])
    expect(plans("Don't stop the warfarin but stop the aspirin.")).toEqual(['Continue warfarin', 'Stop aspirin'])
    expect(plans('Avoid ibuprofen but paracetamol is fine if you need it.')).toEqual(['Avoid ibuprofen', 'Paracetamol if needed'])
    expect(plans('Stop ibuprofen but paracetamol is fine.')).toEqual(['Stop ibuprofen'])
    expect(plans('Avoid ibuprofen but paracetamol is fine.')).toEqual(['Avoid ibuprofen'])
  })
  it('reads "and not start" as not starting', () => {
    expect(plans("I'd stop ibuprofen and not start naproxen.")).toEqual(['Stop ibuprofen', 'Avoid naproxen'])
  })
  it('keeps a medicine the patient takes after a contrast or another person', () => {
    const ids = (ds: { id: string }[]) => ds.map(d => d.id)
    const a = new Extractor().run("I'm not taking aspirin but I take warfarin.", 'patient')
    expect(ids(a.taken)).toEqual(['warfarin'])
    expect(ids(a.negatedDrugs)).toEqual(['aspirin'])
    const b = new Extractor().run("I stopped the aspirin but I'm still taking warfarin.", 'patient')
    expect(ids(b.taken)).toEqual(['warfarin'])
    expect(ids(b.stopped)).toEqual(['aspirin'])
    const c = new Extractor().run('My mum takes warfarin and I take aspirin.', 'patient')
    expect(ids(c.taken)).toEqual(['aspirin'])
    expect(ids(c.drugs)).toEqual(['aspirin'])
  })
})

describe('spoken follow-up dates and times', () => {
  const cases: Array<[string, string | undefined]> = [
    ['tomorrow at half eight', 'Tomorrow 8:30 am'],
    ['to monday at half two', 'Monday 2:30 pm'],
    ['tomorrow at 9 30', 'Tomorrow 9:30 am'],
    ['tomorrow at 10.30', 'Tomorrow 10:30 am'],
    ['tomorrow at 10.30am', 'Tomorrow 10:30 am'],
    ['to friday at 2:30', 'Friday 2:30 pm'],
    ['to friday at 14:30', 'Friday 14:30'],
    ['to monday at 5 past 3', 'Monday 3:05 pm'],
    ['tomorrow at 2 to 3', 'Tomorrow 2:00 pm'],
    ['in five to ten days', undefined],
    ['on the 29th of february', '29 Feb'],
    ['on the 31st of april', undefined],
    ['on the 30th of february at 10am', undefined],
    ['in 2 weeks', 'In 2 weeks'],
  ]
  for (const [input, want] of cases) {
    it(`parses "${input}"`, () => {
      expect(parseFollowup(input)).toBe(want)
    })
  }
})
