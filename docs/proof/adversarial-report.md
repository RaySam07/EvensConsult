# Adversarial clinical-language evidence

Generated: 2026-11-28T09:05:09.390Z
Bench evidence date: 2026-11-28T08:42:59.009Z
Command: `npm run bench` · report command: `npm run evidence:adversarial`

This report expands the machine-readable adversarial matrix in `bench.json` into a case-by-case human review artifact. Every scripted patient, transcript and record is invented. These are deterministic language-safety regression cases, not clinical validation. Failed rows, if any ever occur, are shown as **fail** rather than hidden.

## Summary

| Metric | Evidence |
| --- | --- |
| Adversarial language cases | 178/178 passing |
| Scenario safety catches | 4/4 expected · 0 control false alarms |
| Mishearing recalibration | 16/16 planted fixed · 34/34 ordinary sentences untouched |
| Browser/server LensState equivalence | 5/5 |
| Engine cost per sentence | p50 2.22 ms · p95 6.58 ms · max 30.03 ms |

## Category totals

Categories are presentational groupings of the same complete case list; each case appears exactly once.

| Category | Cases | Passing | Failing |
| --- | ---: | ---: | ---: |
| Medication use and reconciliation | 24 | 24 | 0 |
| Medication interaction safety | 6 | 6 | 0 |
| Allergy and medication-class safety | 71 | 71 | 0 |
| Treatment plans and prescribing language | 30 | 30 | 0 |
| Symptoms, negation and attribution | 36 | 36 | 0 |
| Observations and corrections | 8 | 8 | 0 |
| Orders and follow-up correction | 3 | 3 | 0 |

## Complete case index

### Medication use and reconciliation

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 1 | doctor question is not use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 2 | stopped medicine is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 3 | past medicine is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 4 | medicine taken once last year is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 5 | remote year-first medicine history is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 6 | past-tense medicine use is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 7 | until-ended medicine use is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 8 | past-tense recorded medicine prompts reconciliation | pass | suggestion: Ask: Confirm warfarin use · plans: [] · orders: [] · obs: [] |
| 12 | recorded medicine nonadherence prompts reconciliation | pass | suggestion: Ask: Confirm warfarin use · plans: [] · orders: [] · obs: [] |
| 15 | told to take but not started is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 16 | avoidance is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 17 | natural yes/sometimes answer confirms the doctor question medicine | pass | suggestion: Note: INR 3.8 · on warfarin · bleeding risk · plans: [] · orders: [] · obs: [] |
| 18 | contrastive current use is caught | pass | suggestion: Note: INR 3.8 · on warfarin · bleeding risk · plans: [] · orders: [] · obs: [] |
| 19 | repeated positive mention is caught | pass | suggestion: Note: INR 3.8 · on warfarin · bleeding risk · plans: [] · orders: [] · obs: [] |
| 50 | hypothetical medicine permission is not use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 51 | third-party medicine use is not patient exposure | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 54 | corrected medicine use retracts exposure | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 55 | bare no answer retracts medicine use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 56 | recorded medicine contradiction prompts reconciliation | pass | suggestion: Ask: Confirm warfarin use · plans: [] · orders: [] · obs: [] |
| 57 | confirmed record medicine use clears reconciliation | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 100 | spoken anticoagulant makes bleeding a red flag | pass | suggestion: Check: blood count today · plans: [] · orders: [] · obs: [] |
| 168 | started medicine is captured: I started ibuprofen today. | pass | drugs: ["ibuprofen"] · bullets: ["Started ibuprofen today"] |
| 169 | started medicine is captured: I just started ibuprofen. | pass | drugs: ["ibuprofen"] · bullets: ["Started ibuprofen"] |
| 176 | resolved symptom is negated: I used to get chest pain. | pass | tags: [] · negated: ["chest_pain"] |

### Medication interaction safety

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 101 | ARB plus potassium supplement warns | pass | suggestion: Note: Losartan + potassium · check potassium · plans: [] · orders: [] · obs: [] |
| 102 | potassium-rich food is not a potassium supplement | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 103 | methotrexate plus NSAID warns | pass | suggestion: Note: Methotrexate + ibuprofen · avoid NSAIDs · plans: [] · orders: [] · obs: [] |
| 104 | methotrexate plus paracetamol does not warn | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 105 | SSRI plus NSAID warns about bleeding | pass | suggestion: Note: Sertraline + ibuprofen · bleeding risk · plans: [] · orders: [] · obs: [] |
| 106 | SSRI with stopped NSAID does not warn | pass | suggestion: none · plans: [] · orders: [] · obs: [] |

### Allergy and medication-class safety

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 22 | spoken allergy alias warns without a record allergy | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 23 | spoken drug reaction warns without a record allergy | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 24 | drug-caused rash warns without a record allergy | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 25 | rash with drug warns without a record allergy | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 26 | cannot-take rash reaction warns without a record allergy | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 27 | denied drug-caused rash does not warn | pass | suggestion: none · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 28 | exact spoken drug allergy warns on same medicine | pass | suggestion: Note: Ibuprofen allergy · same medicine · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 29 | denied exact drug allergy does not warn | pass | suggestion: none · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 30 | third-party exact drug allergy does not warn | pass | suggestion: none · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 31 | direct exact allergy answer warns | pass | suggestion: Note: Ibuprofen allergy · same medicine · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 32 | corrected exact drug allergy is retracted | pass | suggestion: none · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 33 | sulfa allergy warns on co-trimoxazole | pass | suggestion: Note: Sulfa allergy · co-trimoxazole has sulfa · plans: ["Start co-trimoxazole"] · orders: [] · obs: [] |
| 34 | sulfa allergy warns on a co-trimoxazole brand | pass | suggestion: Note: Sulfa allergy · co-trimoxazole has sulfa · plans: ["Start co-trimoxazole"] · orders: [] · obs: [] |
| 35 | sulfa allergy does not warn on plain trimethoprim | pass | suggestion: none · plans: ["Start trimethoprim"] · orders: [] · obs: [] |
| 36 | co-trimoxazole prescription keeps the combination name | pass | suggestion: none · plans: ["Start co-trimoxazole twice daily for five days"] · orders: [] · obs: [] |
| 37 | opioid allergy warns on tramadol | pass | suggestion: Note: Opioid allergy · tramadol is an opioid · plans: ["Start tramadol"] · orders: [] · obs: [] |
| 38 | opiate allergy warns on codeine | pass | suggestion: Note: Opioid allergy · codeine is an opioid · plans: ["Start codeine"] · orders: [] · obs: [] |
| 39 | opioid allergy does not warn on paracetamol | pass | suggestion: none · plans: ["Start paracetamol"] · orders: [] · obs: [] |
| 40 | macrolide allergy warns on clarithromycin | pass | suggestion: Note: Macrolide allergy · clarithromycin is a macrolide · plans: ["Start clarithromycin"] · orders: [] · obs: [] |
| 41 | macrolide allergy warns on erythromycin | pass | suggestion: Note: Macrolide allergy · erythromycin is a macrolide · plans: ["Start erythromycin"] · orders: [] · obs: [] |
| 42 | macrolide allergy does not warn on trimethoprim | pass | suggestion: none · plans: ["Start trimethoprim"] · orders: [] · obs: [] |
| 43 | doxycycline prescription is recognized as a medication plan | pass | suggestion: none · plans: ["Start doxycycline twice daily for seven days"] · orders: [] · obs: [] |
| 44 | doxycycline does not trigger a penicillin allergy warning | pass | suggestion: none · plans: ["Start doxycycline"] · orders: [] · obs: [] |
| 45 | exact doxycycline allergy warns on its brand | pass | suggestion: Note: Doxycycline allergy · same medicine · plans: ["Start doxycycline"] · orders: [] · obs: [] |
| 46 | tetracycline class allergy warns on doxycycline | pass | suggestion: Note: Tetracycline allergy · doxycycline is a tetracycline · plans: ["Start doxycycline"] · orders: [] · obs: [] |
| 47 | macrolide allergy warns on azithromycin | pass | suggestion: Note: Macrolide allergy · azithromycin is a macrolide · plans: ["Start azithromycin"] · orders: [] · obs: [] |
| 48 | allergy mention does not erase co-mentioned current medicine | pass | suggestion: Note: INR 3.8 · on warfarin · bleeding risk · plans: [] · orders: [] · obs: [] |
| 49 | denied allergy does not warn | pass | suggestion: none · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 52 | third-party allergy is not patient allergy | pass | suggestion: none · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 53 | bare allergy answer warns | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 58 | non-allergy denial does not create reconciliation | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 59 | direct allergy question is not a patient allergy | pass | suggestion: none · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 60 | bare yes answer to direct allergy question warns | pass | suggestion: Note: Penicillin allergy · amoxicillin is a penicillin · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 61 | bare no answer to direct allergy question does not warn | pass | suggestion: none · plans: ["Start amoxicillin"] · orders: [] · obs: [] |
| 62 | recorded allergy denial prompts reconciliation | pass | suggestion: Ask: Confirm penicillin allergy · plans: [] · orders: [] · obs: [] |
| 63 | clinician allergy confirmation resolves reconciliation | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 116 | allergy or adverse mention is not current use: I have a penicillin allergy. | pass | drugs: [] · allergies: ["penicillin"] |
| 117 | allergy or adverse mention is not current use: Penicillin gives me a rash. | pass | drugs: [] · allergies: ["penicillin"] |
| 118 | allergy or adverse mention is not current use: I cannot take penicillin because it gives me a rash. | pass | drugs: [] · allergies: ["penicillin"] |
| 119 | allergy or adverse mention is not current use: Penicillin did not give me a rash. | pass | drugs: [] · allergies: [] |
| 134 | drug-class allergy is captured: I am allergic to NSAIDs. | pass | allergies: ["nsaid"] · bullets: ["NSAID allergy"] |
| 135 | drug-class allergy is captured: I am allergic to an NSAID. | pass | allergies: ["nsaid"] · bullets: ["NSAID allergy"] |
| 136 | drug-class allergy is captured: I am allergic to nonsteroidal anti-inflammatory drugs. | pass | allergies: ["nsaid"] · bullets: ["NSAID allergy"] |
| 137 | drug-class allergy denial is not affirmative | pass | allergies: [] · negatedAllergies: ["nsaid"] |
| 138 | third-party drug-class allergy is not attributed to patient | pass | allergies: [] · negatedAllergies: [] |
| 139 | yes answers a direct drug-class allergy question | pass | ["nsaid"] |
| 140 | bare drug-class answer after allergy question is captured | pass | ["nsaid"] |
| 141 | no-known-allergy statement is captured: I have no known allergies. | pass | noKnownAllergies: true · bullets: ["No known allergies"] |
| 142 | no-known-allergy statement is captured: I don't have any allergies. | pass | noKnownAllergies: true · bullets: ["No known allergies"] |
| 143 | no-known-allergy statement is captured: I am not allergic to anything. | pass | noKnownAllergies: true · bullets: ["No known allergies"] |
| 144 | no-known-allergy statement is captured: Nil known allergies. | pass | noKnownAllergies: true · bullets: ["No known allergies"] |
| 145 | third-party no-allergy history is not attributed to patient | pass | false |
| 146 | bare no answers a generic allergy question | pass | true |
| 147 | specific allergy denial is not a no-known-allergies statement | pass | noKnownAllergies: false · negatedAllergies: ["penicillin"] |
| 148 | positive allergy wins over contradictory no-allergy phrasing | pass | allergies: ["penicillin"] · noKnownAllergies: false · bullets: ["Penicillin allergy"] |
| 149 | unknown allergy is captured: I am allergic to sulfa. | pass | allergies: ["sulfa"] · bullets: ["Sulfa allergy"] |
| 150 | unknown allergy is captured: I have a latex allergy. | pass | allergies: ["latex"] · bullets: ["Latex allergy"] |
| 151 | unknown allergy is captured: I am allergic to bee venom. | pass | allergies: ["bee venom"] · bullets: ["Bee venom allergy"] |
| 152 | unknown allergy is captured: I had a reaction to sulfa. | pass | allergies: ["sulfa"] · bullets: ["Sulfa allergy"] |
| 153 | unknown allergy denial is not affirmative | pass | allergies: [] · negatedAllergies: ["sulfa"] |
| 154 | uncertain or third-party unknown allergy is not captured: My father is allergic to sulfa. | pass | allergies: [] · negatedAllergies: [] |
| 155 | uncertain or third-party unknown allergy is not captured: There is a family history of sulfa allergy. | pass | allergies: [] · negatedAllergies: [] |
| 156 | uncertain or third-party unknown allergy is not captured: Am I allergic to sulfa? | pass | allergies: [] · negatedAllergies: [] |
| 157 | uncertain or third-party unknown allergy is not captured: I am allergic to something. | pass | allergies: [] · negatedAllergies: [] |
| 158 | unknown allergy final negative correction wins | pass | allergies: [] · negatedAllergies: ["sulfa"] |
| 159 | unknown allergy final positive correction wins | pass | allergies: ["sulfa"] · negatedAllergies: [] |
| 160 | bare unknown allergy answer is captured | pass | ["sulfa"] |
| 161 | yes answers a direct unknown-allergy question | pass | ["sulfa"] |
| 162 | no answers a direct unknown-allergy question | pass | allergies: [] · negatedAllergies: ["sulfa"] |
| 163 | known allergy is not duplicated as unknown | pass | ["penicillin"] |
| 167 | negative reaction does not create nonuse bullet | pass | negatedAllergies: ["penicillin"] · bullets: [] |

### Treatment plans and prescribing language

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 9 | prescribed but never taken is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 10 | prescribed but not taken is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 11 | prescription nonadherence is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 13 | prescribed but never did is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 14 | prescribed but not started is not current use | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 20 | rejected prescribing alternative is not exposure | pass | suggestion: none · plans: ["Start paracetamol"] · orders: [] · obs: [] |
| 21 | prescribed interacting medicine is exposure | pass | suggestion: Note: INR 3.8 · on warfarin · bleeding risk · plans: ["Start ibuprofen"] · orders: [] · obs: [] |
| 72 | later stop replaces earlier start plan | pass | suggestion: none · plans: ["Stop ibuprofen"] · orders: [] · obs: [] |
| 73 | cancelled prescription retracts start plan | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 85 | start-plan dose and frequency are captured | pass | suggestion: none · plans: ["Start amlodipine 5 mg once daily"] · orders: [] · obs: [] |
| 86 | prescription dose and frequency are captured | pass | suggestion: none · plans: ["Start metformin 500 mg twice daily"] · orders: [] · obs: [] |
| 87 | PRN dose is captured | pass | suggestion: none · plans: ["Paracetamol 500 mg if needed"] · orders: [] · obs: [] |
| 88 | later stop replaces a dosed start plan | pass | suggestion: none · plans: ["Stop amlodipine"] · orders: [] · obs: [] |
| 89 | later dose correction replaces an undosed start plan | pass | suggestion: none · plans: ["Start amlodipine 5 mg once daily"] · orders: [] · obs: [] |
| 90 | dose increase plan is captured | pass | suggestion: none · plans: ["Increase amlodipine to 10 mg once daily"] · orders: [] · obs: [] |
| 91 | dose reduction plan is captured | pass | suggestion: none · plans: ["Reduce warfarin to 4 mg"] · orders: [] · obs: [] |
| 92 | untargeted dose increase does not invent a target dose | pass | suggestion: none · plans: ["Increase amlodipine"] · orders: [] · obs: [] |
| 93 | medication course duration is captured | pass | suggestion: none · plans: ["Start amoxicillin 500 mg three times daily for seven days"] · orders: [] · obs: [] |
| 94 | frequency-only medication plan is captured | pass | suggestion: none · plans: ["Start amlodipine once daily"] · orders: [] · obs: [] |
| 95 | later stop replaces a frequency-only plan | pass | suggestion: none · plans: ["Stop amlodipine"] · orders: [] · obs: [] |
| 96 | later stop replaces a dose adjustment plan | pass | suggestion: none · plans: ["Stop amlodipine"] · orders: [] · obs: [] |
| 107 | plan: Don't take ibuprofen; use paracetamol instead. | pass | ["Stop ibuprofen","Start paracetamol"] |
| 108 | plan: Don't stop your warfarin; keep taking it. | pass | ["Continue warfarin"] |
| 109 | plan: Do not start aspirin while this settles. | pass | ["Avoid aspirin"] |
| 110 | plan: Don't take ibuprofen; paracetamol is safer. | pass | ["Stop ibuprofen"] |
| 111 | plan: I'll prescribe amoxicillin. | pass | ["Start amoxicillin"] |
| 112 | plan: Start paracetamol, not ibuprofen. | pass | ["Start paracetamol"] |
| 113 | plan: Take paracetamol instead of ibuprofen. | pass | ["Start paracetamol"] |
| 114 | plan: I won't prescribe amoxicillin. | pass | [] |
| 115 | plan: I prescribed it yesterday. Amoxicillin is irrelevant today. | pass | [] |

### Symptoms, negation and attribution

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 64 | explicit symptom correction retracts red-flag symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 65 | third-party red-flag symptom is not patient symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 66 | relative concern does not erase patient symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 67 | patient symptom question is not affirmative symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 68 | uncertain symptom is neither positive nor denied | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 69 | modal symptom is neither positive nor denied | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 70 | maybe symptom is neither positive nor denied | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 71 | uncertain denial does not erase earlier symptom | pass | suggestion: Check: urgent same-day review · plans: [] · orders: [] · obs: [] |
| 97 | resolved red-flag symptom does not create a fact | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 98 | later symptom resolution retracts red-flag symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 99 | later symptom denial retracts red-flag symptom | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 120 | symptom synonym is captured: My chest hurts. | pass | tags: ["chest_pain"] · bullets: ["Chest pain"] |
| 121 | symptom synonym is captured: My chest is sore. | pass | tags: ["chest_pain"] · bullets: ["Chest pain"] |
| 122 | symptom synonym is captured: I cannot breathe. | pass | tags: ["breathless"] · bullets: ["Short of breath"] |
| 123 | symptom synonym is captured: I am struggling to breathe. | pass | tags: ["breathless"] · bullets: ["Short of breath"] |
| 124 | symptom synonym is captured: My head is killing me. | pass | tags: ["headache"] · bullets: ["Headache"] |
| 125 | symptom synonym is captured: I have a high temp. | pass | tags: ["fever"] · bullets: ["Fever"] |
| 126 | near faint is not overclaimed as fainting | pass | ["Nearly fainted"] |
| 127 | common symptom is captured: My throat hurts. | pass | tags: ["sore_throat"] · bullets: ["Sore throat"] |
| 128 | common symptom is captured: I am vomiting. | pass | tags: ["vomiting"] · bullets: ["Vomiting"] |
| 129 | common symptom is captured: I have diarrhoea. | pass | tags: ["diarrhoea"] · bullets: ["Diarrhoea"] |
| 130 | common symptom is captured: I have lost weight. | pass | tags: ["weight_loss"] · bullets: ["Weight loss"] |
| 131 | common symptom is captured: I am coughing up blood. | pass | tags: ["cough","coughing_blood"] · bullets: ["Coughed blood"] |
| 132 | coughing blood is not duplicated as an ordinary cough bullet | pass | ["Coughed blood"] |
| 133 | weight-loss denial is not affirmative | pass | tags: [] · negated: ["weight_loss"] |
| 164 | bare no answers cough blood and weight-loss questions | pass | ["coughing_blood","weight_loss"] |
| 165 | yes answers a coughing-blood question | pass | ["coughing_blood"] |
| 166 | yes answers a weight-loss question | pass | ["weight_loss"] |
| 170 | symptom time context is preserved: I had chest pain yesterday. | pass | ["Chest pain · yesterday"] |
| 171 | symptom time context is preserved: I had chest pain last night. | pass | ["Chest pain · last night"] |
| 172 | symptom time context is preserved: I had a headache two days ago. | pass | ["Headache · 2 days ago"] |
| 173 | resolved symptom is negated: The chest pain is gone now. | pass | tags: [] · negated: ["chest_pain"] |
| 174 | resolved symptom is negated: My chest pain went away. | pass | tags: [] · negated: ["chest_pain"] |
| 175 | resolved symptom is negated: The chest pain is not there anymore. | pass | tags: [] · negated: ["chest_pain"] |
| 177 | resolved symptom is negated: I deny chest pain. | pass | tags: [] · negated: ["chest_pain"] |
| 178 | resolved symptom is negated: I am free of chest pain. | pass | tags: [] · negated: ["chest_pain"] |

### Observations and corrections

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 77 | later blood-pressure correction replaces earlier reading | pass | suggestion: none · plans: [] · orders: [] · obs: ["BP 128/80"] |
| 78 | explicitly historical blood pressure is not current observation | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 79 | pulse observation is captured | pass | suggestion: none · plans: [] · orders: [] · obs: ["Pulse 92"] |
| 80 | historical pulse is not current observation | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 81 | temperature observation is captured | pass | suggestion: none · plans: [] · orders: [] · obs: ["Temp 38.5°C"] |
| 82 | oxygen saturation observation is captured | pass | suggestion: none · plans: [] · orders: [] · obs: ["SpO2 94%"] |
| 83 | respiratory rate observation is captured | pass | suggestion: none · plans: [] · orders: [] · obs: ["RR 22/min"] |
| 84 | later pulse correction replaces earlier reading | pass | suggestion: none · plans: [] · orders: [] · obs: ["Pulse 88"] |

### Orders and follow-up correction

| # | Case | Result | Observed actual output |
| ---: | --- | --- | --- |
| 74 | cancelled test retracts earlier order | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 75 | cancelled follow-up retracts earlier review | pass | suggestion: none · plans: [] · orders: [] · obs: [] |
| 76 | later follow-up correction restores review | pass | suggestion: none · plans: [] · orders: [] · followup: Tuesday morning · obs: [] |

## Reproduce

```bash
npm run bench
npm run evidence:adversarial
```

`npm run bench` exits nonzero if any adversarial case fails. This renderer reads the resulting evidence and preserves every row; it is not a second clinical decision layer.
