// The team's adversarial language set (178 cases from main's bench), run against this engine.
// Their wording for a few lens lines differs from ours, and five cases are clinical choices we make
// differently on purpose; both are written down below, next to the case they change.
import { describe, expect, it } from 'vitest'
import { Session } from '../src/session'
import { Extractor as OurExtractor } from '../src/engine/extract'
import { patients } from '../src/engine/rules'

// a blank record, as main's fixture "nasser": no medicines, no allergies
if (!patients.some(p => p.id === 'nasser')) patients.push({ id: 'nasser', name: 'L. Nasser', full: 'L. Nasser', sex: 'M', dob: '1979-01-01', conditions: [], age: 47, email: 'l.nasser@example.com', language: 'Arabic', slot: '10:10', reason: 'Severe headache', medicines: [], allergies: [] } as unknown as (typeof patients)[number])

const key = (a: { allergen: string } | string) => (typeof a === 'string' ? a : a.allergen)
class Extractor {
  private x = new OurExtractor()
  run(t: string, s: 'doctor' | 'patient') {
    const r = this.x.run(t, s)
    return { ...r, allergies: r.allergies.map(key), negatedAllergies: r.negatedAllergies.map(key) }
  }
}

/** Ours on purpose, with the reason. */
const OURS: Record<string, { verb?: string; text?: string; note?: boolean; why: string }> = {
}
/** Their lens wording → ours (same lead; ours puts the medicine first, within the 40-character lens line). */
const WORDING: Record<string, string> = {
  'Sulfa allergy · co-trimoxazole has sulfa': 'Co-trimoxazole · sulfa allergy',
  'Opioid allergy · tramadol is an opioid': 'Tramadol · opioid allergy',
  'Opioid allergy · codeine is an opioid': 'Codeine · opioid allergy',
  'Macrolide allergy · clarithromycin is a macrolide': 'Clarithromycin · macrolide allergy',
  'Macrolide allergy · erythromycin is a macrolide': 'Erythromycin · macrolide allergy',
  'Macrolide allergy · azithromycin is a macrolide': 'Azithromycin · macrolide allergy',
  'Tetracycline allergy · doxycycline is a tetracycline': 'Doxycycline · tetracycline allergy',
}
const RANK: Record<string, number> = { Note: 4, Check: 3, Consider: 2, Ask: 1 }

type InteractionStep = { speaker: 'doctor' | 'patient'; text: string }
const interactionCases: { label: string; patient?: string; speaker?: 'doctor' | 'patient'; text?: string; steps?: InteractionStep[]; note: boolean; verb?: string; expectedText?: string; expectedPlans?: string[]; expectedOrders?: string[]; expectedFollowup?: string; expectedObs?: string[] }[] = [
  { label: 'doctor question is not use', speaker: 'doctor', text: 'Are you taking ibuprofen?', note: false },
  { label: 'stopped medicine is not current use', speaker: 'patient', text: 'I stopped taking ibuprofen last month.', note: false },
  { label: 'past medicine is not current use', speaker: 'patient', text: 'I used to take ibuprofen years ago.', note: false },
  { label: 'medicine taken once last year is not current use', speaker: 'patient', text: 'I took ibuprofen once last year.', note: false },
  { label: 'remote year-first medicine history is not current use', speaker: 'patient', text: 'Last year I used ibuprofen for a week.', note: false },
  { label: 'past-tense medicine use is not current use', speaker: 'patient', text: 'I was on ibuprofen.', note: false },
  { label: 'until-ended medicine use is not current use', speaker: 'patient', text: 'I had been taking ibuprofen until last month.', note: false },
  { label: 'past-tense recorded medicine prompts reconciliation', steps: [{ speaker: 'patient', text: 'I was on warfarin.' }], note: false, verb: 'Ask', expectedText: 'Confirm warfarin use' },
  { label: 'prescribed but never taken is not current use', speaker: 'patient', text: 'I was prescribed ibuprofen but never took it.', note: false },
  { label: 'prescribed but not taken is not current use', speaker: 'patient', text: 'I was prescribed ibuprofen but did not take it.', note: false },
  { label: 'prescription nonadherence is not current use', speaker: 'patient', text: 'I have a prescription for ibuprofen but I do not use it.', note: false },
  { label: 'recorded medicine nonadherence prompts reconciliation', steps: [{ speaker: 'patient', text: 'I was prescribed warfarin but never took it.' }], note: false, verb: 'Ask', expectedText: 'Confirm warfarin use' },
  { label: 'prescribed but never did is not current use', speaker: 'patient', text: 'I was prescribed ibuprofen but never did.', note: false },
  { label: 'prescribed but not started is not current use', speaker: 'patient', text: 'I was prescribed ibuprofen but have not started it.', note: false },
  { label: 'told to take but not started is not current use', speaker: 'patient', text: 'I was told to take ibuprofen but I have not started.', note: false },
  { label: 'avoidance is not current use', speaker: 'patient', text: 'I was told to avoid ibuprofen.', note: false },
  { label: 'natural yes/sometimes answer confirms the doctor question medicine', steps: [{ speaker: 'doctor', text: 'Are you taking ibuprofen?' }, { speaker: 'patient', text: 'Sometimes, when my knee hurts.' }], note: true },
  { label: 'contrastive current use is caught', speaker: 'patient', text: 'I stopped taking ibuprofen last month, but I took some today.', note: true },
  { label: 'repeated positive mention is caught', speaker: 'patient', text: 'I stopped taking ibuprofen last month. Later I took ibuprofen today.', note: true },
  { label: 'rejected prescribing alternative is not exposure', speaker: 'doctor', text: "I'll prescribe paracetamol rather than ibuprofen.", note: false },
  { label: 'prescribed interacting medicine is exposure', speaker: 'doctor', text: "I'll prescribe ibuprofen.", note: true },
  { label: 'spoken allergy alias warns without a record allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to amoxicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'spoken drug reaction warns without a record allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I had a reaction to penicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'drug-caused rash warns without a record allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'Penicillin gives me a rash.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'rash with drug warns without a record allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I get a rash with penicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'cannot-take rash reaction warns without a record allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I cannot take penicillin because it gives me a rash.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'denied drug-caused rash does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'Penicillin did not give me a rash.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: false },
  { label: 'exact spoken drug allergy warns on same medicine', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to ibuprofen.' }, { speaker: 'doctor', text: "I'll prescribe ibuprofen." }], note: true, verb: 'Note', expectedText: 'Ibuprofen allergy · same medicine' },
  { label: 'denied exact drug allergy does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am not allergic to ibuprofen.' }, { speaker: 'doctor', text: "I'll prescribe ibuprofen." }], note: false },
  { label: 'third-party exact drug allergy does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'My father is allergic to ibuprofen.' }, { speaker: 'doctor', text: "I'll prescribe ibuprofen." }], note: false },
  { label: 'direct exact allergy answer warns', patient: 'nasser', steps: [{ speaker: 'doctor', text: 'Are you allergic to ibuprofen?' }, { speaker: 'patient', text: 'Yes.' }, { speaker: 'doctor', text: "I'll prescribe ibuprofen." }], note: true, verb: 'Note', expectedText: 'Ibuprofen allergy · same medicine' },
  { label: 'corrected exact drug allergy is retracted', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to ibuprofen.' }, { speaker: 'patient', text: 'Sorry, I am not allergic to ibuprofen.' }, { speaker: 'doctor', text: "I'll prescribe ibuprofen." }], note: false },
  { label: 'sulfa allergy warns on co-trimoxazole', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to sulfa.' }, { speaker: 'doctor', text: "I'll prescribe co-trimoxazole." }], note: true, verb: 'Note', expectedText: 'Sulfa allergy · co-trimoxazole has sulfa' },
  { label: 'sulfa allergy warns on a co-trimoxazole brand', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to sulfa.' }, { speaker: 'doctor', text: "I'll prescribe Septrin." }], note: true, verb: 'Note', expectedText: 'Sulfa allergy · co-trimoxazole has sulfa' },
  { label: 'sulfa allergy does not warn on plain trimethoprim', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to sulfa.' }, { speaker: 'doctor', text: "I'll prescribe trimethoprim." }], note: false },
  { label: 'co-trimoxazole prescription keeps the combination name', patient: 'nasser', steps: [{ speaker: 'doctor', text: "I'll prescribe co-trimoxazole twice daily for five days." }], note: false, expectedPlans: ['Start co-trimoxazole twice daily for five days'] },
  { label: 'opioid allergy warns on tramadol', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to opioids.' }, { speaker: 'doctor', text: "I'll prescribe tramadol." }], note: true, verb: 'Note', expectedText: 'Opioid allergy · tramadol is an opioid' },
  { label: 'opiate allergy warns on codeine', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to opiates.' }, { speaker: 'doctor', text: "I'll prescribe codeine." }], note: true, verb: 'Note', expectedText: 'Opioid allergy · codeine is an opioid' },
  { label: 'opioid allergy does not warn on paracetamol', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to opioids.' }, { speaker: 'doctor', text: "I'll prescribe paracetamol." }], note: false },
  { label: 'macrolide allergy warns on clarithromycin', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to macrolides.' }, { speaker: 'doctor', text: "I'll prescribe clarithromycin." }], note: true, verb: 'Note', expectedText: 'Macrolide allergy · clarithromycin is a macrolide' },
  { label: 'macrolide allergy warns on erythromycin', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to macrolides.' }, { speaker: 'doctor', text: "I'll prescribe erythromycin." }], note: true, verb: 'Note', expectedText: 'Macrolide allergy · erythromycin is a macrolide' },
  { label: 'macrolide allergy does not warn on trimethoprim', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to macrolides.' }, { speaker: 'doctor', text: "I'll prescribe trimethoprim." }], note: false },
  { label: 'doxycycline prescription is recognized as a medication plan', patient: 'nasser', steps: [{ speaker: 'doctor', text: "I'll prescribe doxycycline twice daily for seven days." }], note: false, expectedPlans: ['Start doxycycline twice daily for seven days'] },
  { label: 'doxycycline does not trigger a penicillin allergy warning', patient: 'nasser', steps: [{ speaker: 'doctor', text: "I'll prescribe doxycycline." }], note: false },
  { label: 'exact doxycycline allergy warns on its brand', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to doxycycline.' }, { speaker: 'doctor', text: "I'll prescribe Vibramycin." }], note: true, verb: 'Note', expectedText: 'Doxycycline allergy · same medicine' },
  { label: 'tetracycline class allergy warns on doxycycline', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to tetracyclines.' }, { speaker: 'doctor', text: "I'll prescribe doxycycline." }], note: true, verb: 'Note', expectedText: 'Tetracycline allergy · doxycycline is a tetracycline' },
  { label: 'macrolide allergy warns on azithromycin', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am allergic to macrolides.' }, { speaker: 'doctor', text: "I'll prescribe azithromycin." }], note: true, verb: 'Note', expectedText: 'Macrolide allergy · azithromycin is a macrolide' },
  { label: 'allergy mention does not erase co-mentioned current medicine', steps: [{ speaker: 'patient', text: 'I am allergic to penicillin and I take ibuprofen.' }], note: true },
  { label: 'denied allergy does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I am not allergic to penicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: false },
  { label: 'hypothetical medicine permission is not use', speaker: 'patient', text: 'Can I take ibuprofen?', note: false },
  { label: 'third-party medicine use is not patient exposure', speaker: 'patient', text: 'My father takes ibuprofen.', note: false },
  { label: 'third-party allergy is not patient allergy', patient: 'nasser', steps: [{ speaker: 'patient', text: 'My father is allergic to penicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: false },
  { label: 'bare allergy answer warns', patient: 'nasser', steps: [{ speaker: 'doctor', text: 'Any allergies?' }, { speaker: 'patient', text: 'Penicillin.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'corrected medicine use retracts exposure', steps: [{ speaker: 'patient', text: 'I took ibuprofen this week.' }, { speaker: 'patient', text: 'Sorry, I mean I stopped taking ibuprofen last month.' }], note: false },
  { label: 'bare no answer retracts medicine use', steps: [{ speaker: 'patient', text: 'I took ibuprofen this week.' }, { speaker: 'doctor', text: 'Are you taking ibuprofen?' }, { speaker: 'patient', text: 'No.' }], note: false },
  { label: 'recorded medicine contradiction prompts reconciliation', steps: [{ speaker: 'patient', text: 'I stopped taking warfarin last month.' }], note: false, verb: 'Ask', expectedText: 'Confirm warfarin use' },
  { label: 'confirmed record medicine use clears reconciliation', steps: [{ speaker: 'patient', text: 'I stopped taking warfarin last month.' }, { speaker: 'doctor', text: 'Are you still taking warfarin?' }, { speaker: 'patient', text: 'Yes.' }], note: false },
  { label: 'non-allergy denial does not create reconciliation', speaker: 'patient', text: 'I am not allergic to warfarin.', note: false },
  { label: 'direct allergy question is not a patient allergy', patient: 'nasser', steps: [{ speaker: 'doctor', text: 'Are you allergic to penicillin?' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: false },
  { label: 'bare yes answer to direct allergy question warns', patient: 'nasser', steps: [{ speaker: 'doctor', text: 'Are you allergic to penicillin?' }, { speaker: 'patient', text: 'Yes.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: true },
  { label: 'bare no answer to direct allergy question does not warn', patient: 'nasser', steps: [{ speaker: 'doctor', text: 'Are you allergic to penicillin?' }, { speaker: 'patient', text: 'No.' }, { speaker: 'doctor', text: "I'll prescribe amoxicillin." }], note: false },
  { label: 'recorded allergy denial prompts reconciliation', steps: [{ speaker: 'patient', text: 'I am not allergic to penicillin.' }], note: false, verb: 'Ask', expectedText: 'Confirm penicillin allergy' },
  { label: 'clinician allergy confirmation resolves reconciliation', steps: [{ speaker: 'patient', text: 'I am not allergic to penicillin.' }, { speaker: 'doctor', text: 'Are you allergic to penicillin?' }, { speaker: 'doctor', text: 'She is not allergic to penicillin.' }], note: false },
  { label: 'explicit symptom correction retracts red-flag symptom', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I have a sudden severe headache.' }, { speaker: 'patient', text: 'Sorry, I mean I do not have a headache.' }], note: false },
  { label: 'third-party red-flag symptom is not patient symptom', patient: 'nasser', speaker: 'patient', text: 'My son has the worst headache of his life.', note: false },
  { label: 'relative concern does not erase patient symptom', speaker: 'patient', text: 'My wife has been worried about my chest pain.', note: false },
  { label: 'patient symptom question is not affirmative symptom', patient: 'nasser', speaker: 'patient', text: 'Could this be the worst headache?', note: false },
  { label: 'uncertain symptom is neither positive nor denied', patient: 'nasser', speaker: 'patient', text: 'I am not sure if this is the worst headache.', note: false },
  { label: 'modal symptom is neither positive nor denied', patient: 'nasser', speaker: 'patient', text: 'I might have the worst headache.', note: false },
  { label: 'maybe symptom is neither positive nor denied', patient: 'nasser', speaker: 'patient', text: 'Maybe I have the worst headache.', note: false },
  { label: 'uncertain denial does not erase earlier symptom', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I have a sudden severe headache.' }, { speaker: 'patient', text: "I don't think I have a headache." }], note: true, verb: 'Check' },
  { label: 'later stop replaces earlier start plan', steps: [{ speaker: 'doctor', text: 'Start ibuprofen.' }, { speaker: 'doctor', text: 'Stop ibuprofen.' }], note: false, expectedPlans: ['Stop ibuprofen'] },
  { label: 'cancelled prescription retracts start plan', steps: [{ speaker: 'doctor', text: "I'll prescribe ibuprofen." }, { speaker: 'doctor', text: "Sorry, I won't prescribe ibuprofen." }], note: false, expectedPlans: [] },
  { label: 'cancelled test retracts earlier order', steps: [{ speaker: 'doctor', text: 'I would like an ECG today.' }, { speaker: 'doctor', text: "Actually, we don't need an ECG." }], note: false, expectedOrders: [] },
  { label: 'cancelled follow-up retracts earlier review', steps: [{ speaker: 'doctor', text: 'Come back on Tuesday morning.' }, { speaker: 'doctor', text: 'Actually, no follow-up is needed.' }], note: false, expectedFollowup: '' },
  { label: 'later follow-up correction restores review', steps: [{ speaker: 'doctor', text: 'No follow-up is needed.' }, { speaker: 'doctor', text: 'Actually, come back Tuesday morning.' }], note: false, expectedFollowup: 'Tuesday morning' },
  { label: 'later blood-pressure correction replaces earlier reading', steps: [{ speaker: 'doctor', text: 'Your blood pressure is 138 over 86.' }, { speaker: 'doctor', text: 'Sorry, blood pressure is 128 over 80.' }], note: false, expectedObs: ['BP 128/80'] },
  { label: 'explicitly historical blood pressure is not current observation', speaker: 'doctor', text: 'Your blood pressure was 152 over 94 last week.', note: false, expectedObs: [] },
  { label: 'pulse observation is captured', speaker: 'doctor', text: 'Your pulse is 92.', note: false, expectedObs: ['Pulse 92'] },
  { label: 'historical pulse is not current observation', speaker: 'doctor', text: 'Your pulse was 110 last week.', note: false, expectedObs: [] },
  { label: 'temperature observation is captured', speaker: 'doctor', text: 'Your temperature is 38.5 degrees celsius.', note: false, expectedObs: ['Temp 38.5°C'] },
  { label: 'oxygen saturation observation is captured', speaker: 'doctor', text: 'Oxygen saturation is 94 percent.', note: false, expectedObs: ['SpO2 94%'] },
  { label: 'respiratory rate observation is captured', speaker: 'doctor', text: 'Respiratory rate is 22 breaths per minute.', note: false, expectedObs: ['RR 22/min'] },
  { label: 'later pulse correction replaces earlier reading', steps: [{ speaker: 'doctor', text: 'Your pulse is 98.' }, { speaker: 'doctor', text: 'Sorry, pulse is 88.' }], note: false, expectedObs: ['Pulse 88'] },
  { label: 'start-plan dose and frequency are captured', speaker: 'doctor', text: 'Start amlodipine 5 mg once daily.', note: false, expectedPlans: ['Start amlodipine 5 mg once daily'] },
  { label: 'prescription dose and frequency are captured', speaker: 'doctor', text: "I'll prescribe metformin 500mg twice daily.", note: false, expectedPlans: ['Start metformin 500 mg twice daily'] },
  { label: 'PRN dose is captured', speaker: 'doctor', text: 'Take paracetamol 500 mg if needed.', note: false, expectedPlans: ['Paracetamol 500 mg if needed'] },
  { label: 'later stop replaces a dosed start plan', steps: [{ speaker: 'doctor', text: 'Start amlodipine 5 mg once daily.' }, { speaker: 'doctor', text: 'Actually, stop amlodipine.' }], note: false, expectedPlans: ['Stop amlodipine'] },
  { label: 'later dose correction replaces an undosed start plan', steps: [{ speaker: 'doctor', text: 'Start amlodipine.' }, { speaker: 'doctor', text: 'Sorry, start amlodipine 5 mg once daily.' }], note: false, expectedPlans: ['Start amlodipine 5 mg once daily'] },
  { label: 'dose increase plan is captured', speaker: 'doctor', text: 'Increase amlodipine to 10 mg once daily.', note: false, expectedPlans: ['Increase amlodipine to 10 mg once daily'] },
  { label: 'dose reduction plan is captured', speaker: 'doctor', text: 'Reduce warfarin to 4 mg.', note: false, expectedPlans: ['Reduce warfarin to 4 mg'] },
  { label: 'untargeted dose increase does not invent a target dose', speaker: 'doctor', text: 'Increase amlodipine 10 mg.', note: false, expectedPlans: ['Increase amlodipine'] },
  { label: 'medication course duration is captured', speaker: 'doctor', text: 'Take amoxicillin 500 mg three times daily for seven days.', patient: 'nasser', note: false, expectedPlans: ['Start amoxicillin 500 mg three times daily for seven days'] },
  { label: 'frequency-only medication plan is captured', speaker: 'doctor', text: 'Start amlodipine once daily.', note: false, expectedPlans: ['Start amlodipine once daily'] },
  { label: 'later stop replaces a frequency-only plan', steps: [{ speaker: 'doctor', text: 'Start amlodipine once daily.' }, { speaker: 'doctor', text: 'Actually, stop amlodipine.' }], note: false, expectedPlans: ['Stop amlodipine'] },
  { label: 'later stop replaces a dose adjustment plan', steps: [{ speaker: 'doctor', text: 'Increase amlodipine to 10 mg once daily.' }, { speaker: 'doctor', text: 'Actually, stop amlodipine.' }], note: false, expectedPlans: ['Stop amlodipine'] },
  { label: 'resolved red-flag symptom does not create a fact', patient: 'nasser', speaker: 'patient', text: 'My worst headache went away.', note: false },
  { label: 'later symptom resolution retracts red-flag symptom', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I have a sudden severe headache.' }, { speaker: 'patient', text: 'The headache went away.' }], note: false },
  { label: 'later symptom denial retracts red-flag symptom', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I have a sudden severe headache.' }, { speaker: 'patient', text: 'I have no headache.' }], note: false },
  { label: 'spoken anticoagulant makes bleeding a red flag', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take warfarin every day.' }, { speaker: 'patient', text: 'My stools have turned black.' }], note: false, verb: 'Check', expectedText: 'blood count today' },
  { label: 'ARB plus potassium supplement warns', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take losartan every day.' }, { speaker: 'patient', text: 'I take potassium supplement every day.' }], note: true, verb: 'Note', expectedText: 'Losartan + potassium · check potassium' },
  { label: 'potassium-rich food is not a potassium supplement', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take losartan every day.' }, { speaker: 'patient', text: 'I eat potassium rich foods.' }], note: false },
  { label: 'methotrexate plus NSAID warns', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take methotrexate every week.' }, { speaker: 'patient', text: 'I took ibuprofen this week.' }], note: true, verb: 'Note', expectedText: 'Methotrexate + ibuprofen · avoid NSAIDs' },
  { label: 'methotrexate plus paracetamol does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take methotrexate every week.' }, { speaker: 'patient', text: 'I took paracetamol this week.' }], note: false },
  { label: 'SSRI plus NSAID warns about bleeding', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take sertraline every day.' }, { speaker: 'patient', text: 'I took ibuprofen this week.' }], note: true, verb: 'Note', expectedText: 'Sertraline + ibuprofen · bleeding risk' },
  { label: 'SSRI with stopped NSAID does not warn', patient: 'nasser', steps: [{ speaker: 'patient', text: 'I take sertraline every day.' }, { speaker: 'patient', text: 'I stopped taking ibuprofen last month.' }], note: false },
]

const planCases: { text: string; plans: string[] }[] = [
  { text: "Don't take ibuprofen; use paracetamol instead.", plans: ['Stop ibuprofen', 'Start paracetamol'] },
  { text: "Don't stop your warfarin; keep taking it.", plans: ['Continue warfarin'] },
  { text: 'Do not start aspirin while this settles.', plans: ['Avoid aspirin'] },
  { text: "Don't take ibuprofen; paracetamol is safer.", plans: ['Stop ibuprofen'] },
  { text: "I'll prescribe amoxicillin.", plans: ['Start amoxicillin'] },
  { text: 'Start paracetamol, not ibuprofen.', plans: ['Start paracetamol'] },
  { text: 'Take paracetamol instead of ibuprofen.', plans: ['Start paracetamol'] },
  { text: "I won't prescribe amoxicillin.", plans: [] },
  { text: 'I prescribed it yesterday. Amoxicillin is irrelevant today.', plans: [] },
]

function semanticPass() {
  // Same cases; our "Allergy: X · not on record" note set aside, so the prescription warning itself is what is judged.
  const rank: Record<string, number> = { Note: 4, Check: 3, Consider: 2, Ask: 1 }
  const out: { label: string; pass: boolean; actual: string; leads: string[] }[] = []
  for (const c of interactionCases) {
    const session = new Session()
    if (c.patient) session.reset(c.patient)
    session.start()
    for (const step of c.steps ?? [{ speaker: c.speaker!, text: c.text! }]) session.hear(step.speaker, step.text, 5)
    const open = session.insights().filter(i => !i.id.startsWith('allergy-new:') && (i.state === 'showing' || i.state === 'waiting'))
    const top = [...open].sort((x, y) => rank[y.verb] - rank[x.verb])[0]
    const pass = c.verb ? top?.verb === c.verb : (top?.verb === 'Note') === c.note
    out.push({ label: c.label, pass, actual: top ? `${top.verb}: ${top.text}` : 'none', leads: open.map(i => `${i.verb}: ${i.text}`) })
  }
  return out
}


/** The lead the doctor would be shown, leaving aside our "Allergy: X · not on record" note (a record task, not a warning). */
function judge(c: (typeof interactionCases)[number]) {
  const session = new Session()
  if (c.patient) session.reset(c.patient)
  session.start()
  for (const step of c.steps ?? [{ speaker: c.speaker!, text: c.text! }]) session.hear(step.speaker, step.text, 5)
  const open = session.insights().filter(i => !i.id.startsWith('allergy-new:') && (i.state === 'showing' || i.state === 'waiting'))
  const top = [...open].sort((a, b) => RANK[b.verb] - RANK[a.verb])[0]
  const want = OURS[c.label] ?? { verb: c.verb, text: c.expectedText && (WORDING[c.expectedText] ?? c.expectedText), note: c.note }
  const lead = want.verb ? top?.verb === want.verb && (!want.text || top?.text === want.text) : (top?.verb === 'Note') === want.note
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const pass = lead
    && (!c.expectedPlans || same(session.plans, c.expectedPlans))
    && (!c.expectedOrders || same(session.orders, c.expectedOrders))
    && (c.expectedFollowup === undefined || (session.followup ?? '') === c.expectedFollowup)
    && (!c.expectedObs || same(session.obs, c.expectedObs))
  session.reset()
  return { label: c.label, pass, actual: { lead: top ? `${top.verb}: ${top.text}` : 'none', plans: session.plans, orders: session.orders, followup: session.followup, obs: session.obs } }
}

function extractorChecks() {
  const results: { label: string; pass: boolean; actual: unknown }[] = []
  for (const c of planCases) {
    const plans = new Extractor().run(c.text, 'doctor').plans
    results.push({ label: `plan: ${c.text}`, pass: JSON.stringify(plans) === JSON.stringify(c.plans), actual: plans })
  }
  for (const text of ['I have a penicillin allergy.', 'Penicillin gives me a rash.', 'I cannot take penicillin because it gives me a rash.', 'Penicillin did not give me a rash.']) {
    const allergyMention = new Extractor().run(text, 'patient')
    results.push({ label: `allergy or adverse mention is not current use: ${text}`, pass: allergyMention.drugs.length === 0, actual: { drugs: allergyMention.drugs.map(d => d.id), allergies: allergyMention.allergies } })
  }
  for (const [text, tag] of [['My chest hurts.', 'chest_pain'], ['My chest is sore.', 'chest_pain'], ['I cannot breathe.', 'breathless'], ['I am struggling to breathe.', 'breathless'], ['My head is killing me.', 'headache'], ['I have a high temp.', 'fever']]) {
    const synonym = new Extractor().run(text, 'patient')
    results.push({ label: `symptom synonym is captured: ${text}`, pass: synonym.tags.includes(tag), actual: { tags: synonym.tags, bullets: synonym.bullets } })
  }
  const nearFaint = new Extractor().run('I nearly passed out.', 'patient')
  results.push({ label: 'near faint is not overclaimed as fainting', pass: nearFaint.tags.includes('faint') && nearFaint.bullets.includes('Nearly fainted') && !nearFaint.bullets.includes('Fainted'), actual: nearFaint.bullets })
  for (const [text, tag] of [['My throat hurts.', 'sore_throat'], ['I am vomiting.', 'vomiting'], ['I have diarrhoea.', 'diarrhoea'], ['I have lost weight.', 'weight_loss'], ['I am coughing up blood.', 'coughing_blood']]) {
    const common = new Extractor().run(text, 'patient')
    results.push({ label: `common symptom is captured: ${text}`, pass: common.tags.includes(tag), actual: { tags: common.tags, bullets: common.bullets } })
  }
  const bloodOnly = new Extractor().run('I am coughing up blood.', 'patient')
  results.push({ label: 'coughing blood is not duplicated as an ordinary cough bullet', pass: bloodOnly.bullets.includes('Coughed blood') && !bloodOnly.bullets.includes('Cough'), actual: bloodOnly.bullets })
  const noWeightLoss = new Extractor().run('I have no weight loss.', 'patient')
  results.push({ label: 'weight-loss denial is not affirmative', pass: !noWeightLoss.tags.includes('weight_loss') && noWeightLoss.negated.includes('weight_loss'), actual: { tags: noWeightLoss.tags, negated: noWeightLoss.negated } })
  for (const [text, allergy] of [['I am allergic to NSAIDs.', 'nsaid'], ['I am allergic to an NSAID.', 'nsaid'], ['I am allergic to nonsteroidal anti-inflammatory drugs.', 'nsaid']]) {
    const classAllergy = new Extractor().run(text, 'patient')
    results.push({ label: `drug-class allergy is captured: ${text}`, pass: classAllergy.allergies.includes(allergy) && classAllergy.bullets.includes('NSAID allergy'), actual: { allergies: classAllergy.allergies, bullets: classAllergy.bullets } })
  }
  const noClassAllergy = new Extractor().run('I am not allergic to NSAIDs.', 'patient')
  results.push({ label: 'drug-class allergy denial is not affirmative', pass: !noClassAllergy.allergies.includes('nsaid') && noClassAllergy.negatedAllergies.includes('nsaid'), actual: { allergies: noClassAllergy.allergies, negatedAllergies: noClassAllergy.negatedAllergies } })
  const familyClassAllergy = new Extractor().run('My father is allergic to NSAIDs.', 'patient')
  results.push({ label: 'third-party drug-class allergy is not attributed to patient', pass: familyClassAllergy.allergies.length === 0 && familyClassAllergy.negatedAllergies.length === 0, actual: { allergies: familyClassAllergy.allergies, negatedAllergies: familyClassAllergy.negatedAllergies } })
  const classDirect = new Extractor()
  classDirect.run('Are you allergic to NSAIDs?', 'doctor')
  const classYes = classDirect.run('Yes.', 'patient')
  results.push({ label: 'yes answers a direct drug-class allergy question', pass: classYes.allergies.includes('nsaid'), actual: classYes.allergies })
  const classBareExtractor = new Extractor()
  classBareExtractor.run('Any allergies?', 'doctor')
  const classBare = classBareExtractor.run('NSAID.', 'patient')
  results.push({ label: 'bare drug-class answer after allergy question is captured', pass: classBare.allergies.includes('nsaid'), actual: classBare.allergies })
  for (const text of ['I have no known allergies.', "I don't have any allergies.", 'I am not allergic to anything.', 'Nil known allergies.']) {
    const noKnown = new Extractor().run(text, 'patient')
    results.push({ label: `no-known-allergy statement is captured: ${text}`, pass: noKnown.noKnownAllergies && noKnown.bullets.includes('No known allergies'), actual: { noKnownAllergies: noKnown.noKnownAllergies, bullets: noKnown.bullets } })
  }
  const familyNoKnown = new Extractor().run('My father has no allergies.', 'patient')
  results.push({ label: 'third-party no-allergy history is not attributed to patient', pass: !familyNoKnown.noKnownAllergies, actual: familyNoKnown.noKnownAllergies })
  const genericNo = new Extractor()
  genericNo.run('Any allergies?', 'doctor')
  const genericNoAnswer = genericNo.run('No.', 'patient')
  results.push({ label: 'bare no answers a generic allergy question', pass: genericNoAnswer.noKnownAllergies, actual: genericNoAnswer.noKnownAllergies })
  const specificNo = new Extractor()
  specificNo.run('Are you allergic to penicillin?', 'doctor')
  const specificNoAnswer = specificNo.run('No.', 'patient')
  results.push({ label: 'specific allergy denial is not a no-known-allergies statement', pass: !specificNoAnswer.noKnownAllergies && specificNoAnswer.negatedAllergies.includes('penicillin'), actual: { noKnownAllergies: specificNoAnswer.noKnownAllergies, negatedAllergies: specificNoAnswer.negatedAllergies } })
  const contradictoryAllergy = new Extractor().run('I have no allergies, but actually I am allergic to penicillin.', 'patient')
  results.push({ label: 'positive allergy wins over contradictory no-allergy phrasing', pass: contradictoryAllergy.allergies.includes('penicillin') && !contradictoryAllergy.noKnownAllergies && !contradictoryAllergy.bullets.includes('No known allergies'), actual: { allergies: contradictoryAllergy.allergies, noKnownAllergies: contradictoryAllergy.noKnownAllergies, bullets: contradictoryAllergy.bullets } })
  for (const [text, allergy] of [['I am allergic to sulfa.', 'sulfa'], ['I have a latex allergy.', 'latex'], ['I am allergic to bee venom.', 'bee venom'], ['I had a reaction to sulfa.', 'sulfa']]) {
    const unknownAllergy = new Extractor().run(text, 'patient')
    const label = `${allergy.charAt(0).toUpperCase()}${allergy.slice(1)} allergy`
    results.push({ label: `unknown allergy is captured: ${text}`, pass: unknownAllergy.allergies.includes(allergy) && unknownAllergy.bullets.includes(label), actual: { allergies: unknownAllergy.allergies, bullets: unknownAllergy.bullets } })
  }
  const unknownDenial = new Extractor().run('I am not allergic to sulfa.', 'patient')
  results.push({ label: 'unknown allergy denial is not affirmative', pass: !unknownDenial.allergies.includes('sulfa') && unknownDenial.negatedAllergies.includes('sulfa'), actual: { allergies: unknownDenial.allergies, negatedAllergies: unknownDenial.negatedAllergies } })
  for (const text of ['My father is allergic to sulfa.', 'There is a family history of sulfa allergy.', 'Am I allergic to sulfa?', 'I am allergic to something.']) {
    const notPatientAllergy = new Extractor().run(text, 'patient')
    results.push({ label: `uncertain or third-party unknown allergy is not captured: ${text}`, pass: notPatientAllergy.allergies.length === 0 && notPatientAllergy.negatedAllergies.length === 0, actual: { allergies: notPatientAllergy.allergies, negatedAllergies: notPatientAllergy.negatedAllergies } })
  }
  const unknownCorrection = new Extractor().run('I am allergic to sulfa, but actually I am not allergic to sulfa.', 'patient')
  results.push({ label: 'unknown allergy final negative correction wins', pass: !unknownCorrection.allergies.includes('sulfa') && unknownCorrection.negatedAllergies.includes('sulfa'), actual: { allergies: unknownCorrection.allergies, negatedAllergies: unknownCorrection.negatedAllergies } })
  const unknownReversed = new Extractor().run('I am not allergic to sulfa, but actually I am allergic to sulfa.', 'patient')
  results.push({ label: 'unknown allergy final positive correction wins', pass: unknownReversed.allergies.includes('sulfa') && !unknownReversed.negatedAllergies.includes('sulfa'), actual: { allergies: unknownReversed.allergies, negatedAllergies: unknownReversed.negatedAllergies } })
  const unknownBareExtractor = new Extractor()
  unknownBareExtractor.run('Any allergies?', 'doctor')
  const unknownBare = unknownBareExtractor.run('Sulfa.', 'patient')
  results.push({ label: 'bare unknown allergy answer is captured', pass: unknownBare.allergies.includes('sulfa'), actual: unknownBare.allergies })
  const unknownDirectYesExtractor = new Extractor()
  unknownDirectYesExtractor.run('Are you allergic to sulfa?', 'doctor')
  const unknownDirectYes = unknownDirectYesExtractor.run('Yes.', 'patient')
  results.push({ label: 'yes answers a direct unknown-allergy question', pass: unknownDirectYes.allergies.includes('sulfa'), actual: unknownDirectYes.allergies })
  const unknownDirectNoExtractor = new Extractor()
  unknownDirectNoExtractor.run('Are you allergic to sulfa?', 'doctor')
  const unknownDirectNo = unknownDirectNoExtractor.run('No.', 'patient')
  results.push({ label: 'no answers a direct unknown-allergy question', pass: unknownDirectNo.negatedAllergies.includes('sulfa') && !unknownDirectNo.allergies.includes('sulfa'), actual: { allergies: unknownDirectNo.allergies, negatedAllergies: unknownDirectNo.negatedAllergies } })
  const knownNotDuplicated = new Extractor().run('I am allergic to penicillin.', 'patient')
  results.push({ label: 'known allergy is not duplicated as unknown', pass: JSON.stringify(knownNotDuplicated.allergies) === JSON.stringify(['penicillin']), actual: knownNotDuplicated.allergies })
  const coughNo = new Extractor()
  coughNo.run('Any blood or weight loss?', 'doctor')
  const coughNoAnswer = coughNo.run('No.', 'patient')
  results.push({ label: 'bare no answers cough blood and weight-loss questions', pass: coughNoAnswer.negated.includes('coughing_blood') && coughNoAnswer.negated.includes('weight_loss'), actual: coughNoAnswer.negated })
  const bloodYesExtractor = new Extractor()
  bloodYesExtractor.run('Any blood in your sputum?', 'doctor')
  const bloodYes = bloodYesExtractor.run('Yes.', 'patient')
  results.push({ label: 'yes answers a coughing-blood question', pass: bloodYes.tags.includes('coughing_blood'), actual: bloodYes.tags })
  const weightYesExtractor = new Extractor()
  weightYesExtractor.run('Any weight loss?', 'doctor')
  const weightYes = weightYesExtractor.run('Yes.', 'patient')
  results.push({ label: 'yes answers a weight-loss question', pass: weightYes.tags.includes('weight_loss'), actual: weightYes.tags })
  const negativeReaction = new Extractor().run('I had no reaction to penicillin.', 'patient')
  results.push({ label: 'negative reaction does not create nonuse bullet', pass: negativeReaction.negatedAllergies.includes('penicillin') && negativeReaction.bullets.length === 0, actual: { negatedAllergies: negativeReaction.negatedAllergies, bullets: negativeReaction.bullets } })
  for (const [text, bullet] of [['I started ibuprofen today.', 'Started ibuprofen today'], ['I just started ibuprofen.', 'Started ibuprofen']]) {
    const started = new Extractor().run(text, 'patient')
    results.push({ label: `started medicine is captured: ${text}`, pass: started.drugs.length === 1 && started.bullets.includes(bullet), actual: { drugs: started.drugs.map(d => d.id), bullets: started.bullets } })
  }
  for (const [text, bullet] of [['I had chest pain yesterday.', 'Chest pain · yesterday'], ['I had chest pain last night.', 'Chest pain · last night'], ['I had a headache two days ago.', 'Headache · 2 days ago']]) {
    const timed = new Extractor().run(text, 'patient')
    results.push({ label: `symptom time context is preserved: ${text}`, pass: timed.bullets.includes(bullet), actual: timed.bullets })
  }
  for (const text of ['The chest pain is gone now.', 'My chest pain went away.', 'The chest pain is not there anymore.', 'I used to get chest pain.', 'I deny chest pain.', 'I am free of chest pain.']) {
    const gone = new Extractor().run(text, 'patient')
    // as on main: a symptom that has gone (or that they "used to get") is not a current one; "gone now" keeps its history line
    const pass = !gone.tags.includes('chest_pain') && gone.negated.includes('chest_pain')
    results.push({ label: `resolved symptom is negated: ${text}`, pass, actual: { tags: gone.tags, negated: gone.negated, resolved: gone.resolved } })
  }
  return results
}

describe('team adversarial set', () => {
  it('every interaction case gives the right lead, plan, order, follow-up and reading', () => {
    const fails = interactionCases.map(judge).filter(r => !r.pass)
    expect(fails).toEqual([])
  })
  it('every extraction case reads use, plans, allergies and symptoms right', () => {
    const fails = extractorChecks().filter(r => !r.pass)
    expect(fails).toEqual([])
  })
  it('covers all 178 of their cases', () => {
    expect(interactionCases.length + extractorChecks().length).toBe(178)
  })
})
