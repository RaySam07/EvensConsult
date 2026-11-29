// Rule-based extraction: what was said → symptom tags, medicines, allergies, bullets, plans, vitals.
// Deterministic and offline. Claude can replace or enrich it, but the safety
// engine only ever trusts these structured facts, never free model text.
//
// Who and when matter as much as what: a relative's medicine, a "can I take…?", a dose taken years ago,
// a denied or corrected allergy, and a cancelled test are each read for what they are.
import { allergyClasses, drugs, type Drug } from './rules-data'

export type Speaker = 'doctor' | 'patient'

export interface Vital {
  measure: 'bp_sys' | 'bp_dia' | 'hr' | 'temp' | 'spo2' | 'rr' | 'inr' | 'potassium' | 'glucose' | 'egfr' | 'sodium' | 'neutrophils' | 'hba1c'
  value: number
  /** as the lens shows it: "152/94" for a blood pressure */
  shown: string
  /** "°C" when the unit was said */
  unit?: string
}

export interface Allergy {
  /** what the allergy covers, for the rules: a class word (penicillin, sulfa, nsaid…), a medicine id, or the term said (latex) */
  allergen: string
  /** as the lens says it: "amoxicillin", "NSAID", "latex" */
  shown: string
}

export interface Extraction {
  tags: string[]
  negated: string[]
  /** symptoms said to have gone: kept as history (a passed thunderclap headache still needs ruling out) */
  resolved: string[]
  /** every medicine named, except ones the speaker never takes, is allergic to, or someone else takes */
  drugs: Drug[]
  /** the patient says they are taking or took it */
  taken: Drug[]
  /** the patient says they stopped it, ran out or missed it */
  stopped: Drug[]
  /** the patient is not on it now: stopped, past use, never started, told to avoid */
  noncurrentDrugs: Drug[]
  /** the patient said they are not taking it (a correction can withdraw earlier use) */
  negatedDrugs: Drug[]
  /** of those, the ones denied only by a bare "No" to the doctor's question */
  answeredNo: Drug[]
  /** classes the patient referred to without a name: "my water tablet" */
  classRefs: string[]
  /** linked to a start: "since I started the amlodipine" */
  started: { drugs: Drug[]; classes: string[] } | undefined
  /** allergies the patient states aloud */
  allergies: Allergy[]
  /** allergies the patient denies: "I'm not allergic to penicillin" */
  negatedAllergies: Allergy[]
  /** "No known allergies" */
  noKnownAllergies: boolean
  vitals: Vital[]
  bullets: string[]
  plans: string[]
  orders: string[]
  cancelledOrders: string[]
  obs: string[]
  followup?: string
  cancelledFollowup: boolean
  prescribing: boolean
  /** medicines the doctor is prescribing in this sentence (not the ones offered "rather than") */
  prescribedDrugs: Drug[]
  /** "Sorry, I won't prescribe amoxicillin" */
  cancelledDrugs: Drug[]
  question: boolean
  /** the doctor asked for the patient's name or date of birth */
  askedName: boolean
  /** "Sorry, I mean…", "Actually…": this sentence corrects what was said before */
  correction: boolean
  /** "Actually it's been more like a week": a new duration for the last symptom, not a new symptom. */
  revise?: { duration: string }
}

export const SYMPTOM_TAGS = new Set([
  'chest_pain', 'breathless', 'headache', 'fever', 'cough', 'dizziness', 'faint', 'palpitations',
  'nausea', 'sweating', 'leg_swelling', 'calf_pain', 'black_stool', 'blood_stool', 'vomiting_blood',
  'neck_stiffness', 'self_harm', 'abdominal_pain', 'rash',
  'muscle_pain', 'dark_urine', 'wheeze', 'night_cough', 'sore_throat', 'dysuria', 'frequency', 'thirst',
  'weight_loss', 'weight_gain', 'fatigue', 'cold_intolerance', 'cold_hands', 'bruising', 'nosebleed',
  'bleeding_gums', 'blood_urine', 'tremor', 'shaky', 'diarrhoea', 'constipation', 'vomiting', 'insomnia',
  'low_mood', 'anhedonia', 'facial_droop', 'slurred_speech', 'one_sided_weakness', 'confusion',
  'lip_swelling', 'jaw_claudication', 'scalp_tender', 'vision_change', 'yellow_vision', 'aura',
  'mouth_ulcers', 'indigestion', 'irregular', 'joint_pain', 'big_toe', 'flushing', 'drowsy', 'cramps',
  'runny_nose', 'light_sensitivity', 'loin_pain', 'tendon_pain', 'coughing_blood',
])

/** Things about the patient, not symptoms: they change what is safe to prescribe. */
export const CONDITION_TAGS = new Set(['pregnant', 'trying', 'asthma', 'ckd', 'heart_failure', 'ulcer', 'epilepsy'])

const PEE = String.raw`(?:pee(?:s|ing|d)?|wee(?:s|ing|d)?|urin\w*|passing water|water works)`

const TAGS: { tag: string; re: RegExp }[] = [
  { tag: 'chest_pain', re: /\bchest\b[^.]*\b(pain|tight\w*|pressure|heav\w*|discomfort|ache|hurts?|sore)\b|\b(pain|tight\w*|pressure|heaviness|discomfort|ache)\b[^.]*\bchest\b/ },
  { tag: 'exertional', re: /\b(stairs|climb\w*|walk\w*|exercis\w*|exert\w*|uphill|running|gym|effort)\b/ },
  { tag: 'rest_relief', re: /\b(rest\w*|sit down|sitting)\b[^.]*\b(eases?|better|goes away|settles?|improves?|stops)\b|\b(eases?|settles?|improves?)\b[^.]*\brest/ },
  { tag: 'radiation_arm_jaw', re: /\b(arm|jaw|shoulder)\b/ },
  { tag: 'sweating', re: /\bsweat\w*|\bclammy\b/ },
  { tag: 'breathless', re: /\bshort(ness)? of breath\b|\bbreathless\w*|\bout of breath\b|\bbreath(ing)?\b[^.]*\b(hard|difficult|bad|worse|struggl\w*)\b|\bcan't (catch|get) my breath\b|\b(?:cannot|can't|can hardly|could not|couldn't)\s+breathe\b|\bstruggling\s+to\s+breathe\b|\b(?:difficulty|trouble)\s+breathing\b/ },
  { tag: 'headache', re: /\bheadaches?\b|\bhead (hurts|pain|is pounding|is killing me)\b|\bmigraines?\b/ },
  { tag: 'sudden_severe', re: /\bworst headache\b|\bthunderclap\b|\bsudden\w*\b[^.]*\b(severe|bad|worst|excruciating)\b|\blike being hit\b/ },
  { tag: 'fever', re: /\bfevers?\b|\bfeverish\b|\b(high )?temperature\b|\bhigh temp\b|\bshiver\w*|\bchills\b|\brigors?\b|\bhot and cold\b/ },
  { tag: 'neck_stiffness', re: /\bstiff neck\b|\bneck\b[^.]*\bstiff\b|\bcan't (bend|move) my neck\b/ },
  { tag: 'coughing_blood', re: /\bcough\w*\b[^.]*\bblood\b|\bblood\s+in\s+(?:my\s+|the\s+)?(?:sputum|phlegm|spit)\b/ },
  { tag: 'night_cough', re: /\bcough\w*\b[^.]*\bnight\b|\bnight\b[^.]*\bcough\w*/ },
  { tag: 'cough', re: /\bcough\w*\b/ },
  { tag: 'wheeze', re: /\bwheez\w*|\bwhistl\w* (when|in my chest)\b/ },
  { tag: 'dizziness', re: /\bdizz\w*|\blight-?headed\w*|\bwoozy\b|\b(room|world) (is )?spinning\b/ },
  { tag: 'on_standing', re: /\b(stand\w* up|get(ting)? up|when i stand|on standing|from (bed|the chair|sitting))\b/ },
  { tag: 'faint', re: /\bfaint\w*|\bpassed out\b|\bblacked out\b|\bcollaps\w*/ },
  { tag: 'palpitations', re: /\bpalpitations?\b|\bheart (is |was |keeps )?(racing|pounding|fluttering|thumping)\b|\bpounding heart\b|\bracing heart\b/ },
  { tag: 'irregular', re: /\birregular\w*|\bskip\w* (a )?beats?\b|\bflutter\w*|\ball over the place\b|\bmissing beats\b/ },
  { tag: 'vomiting_blood', re: /\b(vomit\w*|threw up|been sick)\b[^.]*\bblood\b/ },
  { tag: 'vomiting', re: /\bvomit\w*|\bthrowing up\b|\bthrew up\b|\bbeen sick\b|\bbeing sick\b/ },
  { tag: 'nausea', re: /\bnause\w*|\bfeel(ing)? sick\b|\bqueasy\b|\bsick to my stomach\b/ },
  { tag: 'leg_swelling', re: /\b(legs?|ankles?|calf|calves|feet)\b[^.]*\b(swoll?\w*|puff\w*)|\b(swollen|puffy) (legs?|ankles?|calf|feet)\b/ },
  { tag: 'calf_pain', re: /\b(calf|calves)\b[^.]*\b(pain|hurts|sore|tender|ache)\b/ },
  { tag: 'one_leg', re: /\b(one|left|right) (leg|calf|ankle)\b|\bjust (the|my) (left|right)\b/ },
  { tag: 'black_stool', re: /\b(black|tarry) (stools?|poo\w*|motions?)\b|\b(stools?|poo) (are|were|is|was|has been|have been|have turned|turned|became|look|looks) (black|tarry)\b/ },
  { tag: 'blood_stool', re: /\bblood\b[^.]*\b(stools?|poo\w*|toilet paper|back passage)\b/ },
  { tag: 'blood_urine', re: new RegExp(String.raw`\bblood\b[^.]*\b${PEE}|\b${PEE}\b[^.]*\b(red|pink|bloody)\b`) },
  { tag: 'dark_urine', re: new RegExp(String.raw`\b(dark|brown|cola)\b[^.]*\b${PEE}|\b${PEE}\b[^.]*\b(dark|brown|cola)\b`) },
  { tag: 'dysuria', re: new RegExp(String.raw`\b(burn\w*|sting\w*|hurts|pain\w*)\b[^.]*\b(when i |to )?${PEE}|\b${PEE}\b[^.]*\b(burn\w*|sting\w*|hurts|painful)\b`) },
  { tag: 'frequency', re: new RegExp(String.raw`\b(${PEE}|toilet|loo)\b[^.]*\b(a lot|all the time|more( often)?|often|constantly|every (hour|half hour)|at night|all night|through the night|so much)\b|\bkeep (needing|having|running) to (pee|wee|go|the toilet|the loo)\b`) },
  { tag: 'self_harm', re: /\bkill myself\b|\bend (it all|my life)\b|\bsuicid\w*|\bhurt myself\b|\bself[- ]harm\b|\bbetter off (dead|without me|if i (wasn't|weren't) (here|around))\b|\b(don't|do not) want to (be here|live|wake up)\b|\bno point (in )?(living|going on)\b/ },
  { tag: 'rlq_pain', re: /\b(lower right|right lower|bottom right|right side of my (tummy|stomach|belly)|right side of my lower)\b/ },
  { tag: 'loin_pain', re: /\b(loin|flank|side of my back|kidney area|my kidneys?)\b[^.]*\b(pain|hurts|ache|sore)\b|\b(pain|ache)\b[^.]*\b(loin|flank)\b/ },
  { tag: 'abdominal_pain', re: /\b(stomach|tummy|abdomen|abdominal|belly)\b[^.]*\b(pain|ache|hurts|cramp\w*|sore)\b|\b(pain|ache)\b[^.]*\b(stomach|tummy|abdomen|belly)\b/ },
  { tag: 'indigestion', re: /\bindigestion\b|\bheartburn\b|\bacid reflux\b|\breflux\b|\bdyspeps\w*|\bburning\b[^.]*\b(stomach|after (eating|food|meals))\b/ },
  { tag: 'rash', re: /\brash\w*\b|\bhives\b|\bwelts\b|\bitchy (lumps|bumps|spots)\b|\bblotch\w*/ },
  { tag: 'lip_swelling', re: /\b(lips?|tongue|face|eyelids?)\b[^.]*\b(swell\w*|swoll\w*|puff\w*)|\b(swollen|puffy) (lips?|tongue|face)\b/ },
  { tag: 'muscle_pain', re: /\bmuscles?\b[^.]*\b(ache|aching|pain\w*|sore|hurt\w*|weak\w*)|\baching (muscles|all over)\b|\bmy (legs|thighs|shoulders|arms) (ache|are aching|hurt)\b|\baches and pains\b/ },
  { tag: 'sore_throat', re: /\bsore throat\b|\bthroat\b[^.]*\b(sore|hurts|pain\w*|raw|scratchy)\b|\bswallow\w*\b[^.]*\b(hurts|painful|pain)\b/ },
  { tag: 'runny_nose', re: /\brunny nose\b|\bsneez\w*|\bblocked nose\b|\bstuffy nose\b|\bnose (is )?(running|blocked)\b/ },
  { tag: 'thirst', re: /\bthirst\w*|\bdrinking (a lot|loads|so much|all the time)\b|\bdry mouth\b/ },
  { tag: 'weight_loss', re: /\b(lost|losing|dropped|dropping)\b[^.]*\b(weight|kilos?|kg|pounds|stone)\b|\bweight loss\b|\bloss of weight\b|\bclothes (are )?(loose|baggy)\b/ },
  { tag: 'weight_gain', re: /\b(put on|gained|gaining|putting on)\b[^.]*\b(weight|kilos?|kg|pounds|stone)\b|\bweight gain\b/ },
  { tag: 'fatigue', re: /\btired\w*|\bexhaust\w*|\bno energy\b|\bfatigue\w*|\bworn out\b|\bdrained\b|\blethargic\b/ },
  { tag: 'cold_intolerance', re: /\b(always|feel\w*|feeling|so) (cold|freezing)\b|\bcan't get warm\b/ },
  { tag: 'cold_hands', re: /\bcold (hands|fingers|feet)\b|\b(hands|fingers|feet) (are |go |feel )?(cold|freezing)\b/ },
  { tag: 'bruising', re: /\bbruis\w*/ },
  { tag: 'nosebleed', re: /\bnose ?bleeds?\b|\bnose\b[^.]*\bbleed\w*/ },
  { tag: 'bleeding_gums', re: /\bgums?\b[^.]*\bbleed\w*|\bbleeding gums\b/ },
  { tag: 'tremor', re: /\btremor\w*|\bshak(y|ing|es)\b[^.]*\bhands?\b|\bhands?\b[^.]*\b(shak\w*|trembl\w*)|\btrembl\w*/ },
  { tag: 'shaky', re: /\bshaky\b|\bjittery\b|\bshaking all over\b|\bwobbly\b/ },
  { tag: 'diarrhoea', re: /\bdiarrh?o?ea\b|\bdiarrhea\b|\brunny (stools?|tummy)\b|\bloose (stools?|motions?|bowels?)\b|\brunning to the (toilet|loo)\b/ },
  { tag: 'constipation', re: /\bconstipat\w*|\bhard stools?\b|\bstraining\b|\bcan't (go|poo)\b/ },
  { tag: 'insomnia', re: /\b(can't|cannot|couldn't|not|trouble|struggling to|hard to|unable to) (get to |get off to )?sleep\w*|\binsomnia\b|\bawake (all night|at night|half the night)\b|\bsleeping (badly|poorly)\b|\b(haven't|have not|not) been sleeping\b|\bbarely sleep\w*/ },
  { tag: 'low_mood', re: /\b(feel\w*|been|so|really|quite|very|pretty) (low|down|depressed|hopeless|flat|miserable)\b|\bdepress\w*|\blow mood\b|\bmood (is|has been) (low|down|bad)\b/ },
  { tag: 'anhedonia', re: /\bno (interest|pleasure|joy|motivation)\b|\b(can't|don't) enjoy\b|\blost interest\b/ },
  { tag: 'facial_droop', re: /\b(face|mouth|smile)\b[^.]*\b(droop\w*|dropp\w*|lopsided|sagg\w*|crooked)\b|\bdroop\w*\b[^.]*\b(face|mouth)\b/ },
  { tag: 'slurred_speech', re: /\bslurr\w*|\bwords?\b[^.]*\b(wouldn't|won't|couldn't|can't) come out\b|\btrouble (speaking|talking|getting (my |the )?words)\b|\bspeech\b[^.]*\b(strange|funny|weird|slurred|garbled)\b/ },
  { tag: 'one_sided_weakness', re: /\b(left|right|one) (arm|leg|hand|side)\b[^.]*\b(weak\w*|numb\w*|dead|heavy|couldn't lift|can't lift|gave way)\b|\b(arm|leg|hand)\b[^.]*\b(suddenly|went) (weak|numb|dead|heavy)\b|\bweak(ness)? (on|down) one side\b|\bone side of my (body|face)\b/ },
  { tag: 'confusion', re: /\bconfus\w*|\bmuddled\b|\bnot making sense\b|\bdisorientat\w*|\bforgetting things\b/ },
  { tag: 'jaw_claudication', re: /\bjaw\b[^.]*\b(chew\w*|eating)\b|\b(chew\w*|eating)\b[^.]*\bjaw\b/ },
  { tag: 'scalp_tender', re: /\bscalp\b[^.]*\b(tender|sore|hurts)\b|\b(tender|sore)\b[^.]*\b(temples?|scalp)\b|\bbrush(ing)? my hair\b[^.]*\b(hurts|sore)\b/ },
  { tag: 'yellow_vision', re: /\b(yellow|green)\w* (tinge|vision|haze|halos?)\b|\b(everything|things) (looks?|seems?)\b[^.]*\b(yellow|green)\w*|\bseeing (yellow|green)\b/ },
  { tag: 'aura', re: /\bzig-?zag\w*|\bflashing lights\b|\bshimmering\b|\bsparkl\w* (lights|in my vision)\b/ },
  { tag: 'vision_change', re: /\bblurr\w*|\bdouble vision\b|\bseeing double\b|\bvision\b[^.]*\b(blurr\w*|went|lost|loss|dim|grey|gray|strange|funny|blacked)\b|\blost (the )?sight\b|\bcurtain (over|across) my eye\b/ },
  { tag: 'light_sensitivity', re: /\b(light|bright)\b[^.]*\b(hurts|bothers|sensitive|can't stand|too much)\b|\bphotophob\w*/ },
  { tag: 'mouth_ulcers', re: /\bmouth ulcers?\b|\bulcers? in my mouth\b|\bsores? in my mouth\b/ },
  { tag: 'big_toe', re: /\bbig toe\b[^.]*\b(pain\w*|hurts|swoll\w*|red|hot|throbb\w*)|\b(pain\w*|swoll\w*|red|hot)\b[^.]*\bbig toe\b/ },
  { tag: 'joint_pain', re: /\b(joints?|knees?|hips?|wrists?|fingers|knuckles|elbows?)\b[^.]*\b(pain\w*|ache|aching|hurts|swoll\w*|stiff)\b/ },
  { tag: 'tendon_pain', re: /\b(achilles|heel|tendons?)\b[^.]*\b(pain\w*|hurts|sore|ache)\b/ },
  { tag: 'flushing', re: /\bflush\w*|\bhot flushes\b|\b(face|cheeks) (goes|go|went|gets|get) (red|hot)\b/ },
  { tag: 'drowsy', re: /\bdrows\w*|\bsleepy\b|\bnodding off\b|\bspaced out\b|\bgroggy\b/ },
  { tag: 'cramps', re: /\b(leg|muscle|calf|foot) cramps?\b|\bcramps in my\b/ },
  // about the patient, not symptoms
  { tag: 'pregnant', re: /\bpregnan\w*|\bexpecting (a baby|again)\b|\bmissed (my|a) period\b|\bperiod is late\b|\b\d+ weeks gone\b/ },
  { tag: 'trying', re: /\btrying (for a baby|to (get pregnant|conceive|have a baby))\b|\bplanning (a pregnancy|to get pregnant|a baby)\b|\bwant(ing)? to (start a family|get pregnant)\b/ },
  { tag: 'asthma', re: /\b(my|have|got) asthma\b|\basthmatic\b/ },
  { tag: 'ckd', re: /\bkidney (disease|problems?|failure|function is low)\b|\bmy kidneys (aren't|are not|don't) work\w*/ },
  { tag: 'heart_failure', re: /\bheart failure\b/ },
  { tag: 'ulcer', re: /\b(stomach|peptic|duodenal) ulcer\b|\bbleeding ulcer\b/ },
  { tag: 'epilepsy', re: /\bepilep\w*|\bseizures?\b/ },
]

const LABEL: Record<string, string> = {
  breathless: 'Short of breath', headache: 'Headache', fever: 'Fever', cough: 'Cough', dizziness: 'Dizzy spells',
  faint: 'Fainted', palpitations: 'Palpitations', nausea: 'Feels sick', sweating: 'Sweating', leg_swelling: 'Leg swelling',
  calf_pain: 'Calf pain', black_stool: 'Black stools', blood_stool: 'Blood in stool', vomiting_blood: 'Vomited blood',
  neck_stiffness: 'Stiff neck', self_harm: 'Mentions self-harm', abdominal_pain: 'Stomach pain', rash: 'Rash',
  muscle_pain: 'Muscle aches', dark_urine: 'Dark urine', wheeze: 'Wheeze', night_cough: 'Cough at night',
  sore_throat: 'Sore throat', dysuria: 'Burning urine', frequency: 'Passing urine often', thirst: 'Very thirsty',
  weight_loss: 'Weight loss', weight_gain: 'Weight gain', fatigue: 'Tired', cold_intolerance: 'Feels cold',
  cold_hands: 'Cold hands', bruising: 'Bruising', nosebleed: 'Nosebleeds', bleeding_gums: 'Bleeding gums',
  blood_urine: 'Blood in urine', tremor: 'Tremor', shaky: 'Shaky', diarrhoea: 'Diarrhoea', constipation: 'Constipation',
  vomiting: 'Vomiting', insomnia: 'Sleeping badly', low_mood: 'Low mood', anhedonia: 'No enjoyment',
  facial_droop: 'Face drooping', slurred_speech: 'Slurred speech', one_sided_weakness: 'One-sided weakness',
  confusion: 'Confused', lip_swelling: 'Lip or face swelling', jaw_claudication: 'Jaw pain on chewing',
  scalp_tender: 'Tender scalp', vision_change: 'Vision change', yellow_vision: 'Yellow vision', aura: 'Visual aura',
  mouth_ulcers: 'Mouth ulcers', indigestion: 'Indigestion', irregular: 'Irregular heartbeat', joint_pain: 'Joint pain',
  big_toe: 'Painful big toe', flushing: 'Flushing', drowsy: 'Drowsy', cramps: 'Cramps', runny_nose: 'Runny nose',
  light_sensitivity: 'Light hurts eyes', loin_pain: 'Loin pain', tendon_pain: 'Tendon pain', coughing_blood: 'Coughed blood',
  pregnant: 'Pregnant', trying: 'Trying for a baby',
}

/** The lens label for a tag (used by the investigator's lines too). */
export function labelOf(tag: string): string {
  return LABEL[tag] ?? tag.replace(/_/g, ' ')
}

/** Which symptom a lens line is about, so codes carry the right words. */
export function lineIsAbout(tag: string, line: string): boolean {
  if (tag === 'chest_pain') return /^Chest\b/.test(line)
  if (tag === 'headache') return /headache/i.test(line)
  if (tag === 'dizziness') return /^Dizzy/.test(line)
  if (tag === 'faint') return /^(Fainted|Nearly fainted)/.test(line)
  if (tag === 'pregnant') return /^(Pregnant|Possibly pregnant)/.test(line)
  if (tag === 'leg_swelling') return /^(Swollen (leg|ankles)|One leg swollen|Leg swelling)/.test(line)
  const label = LABEL[tag]
  return !!label && line.startsWith(label)
}

// Generic names a patient uses for a medicine on their record.
const CLASS_PHRASES: { re: RegExp; classes: string[] }[] = [
  { re: /\bblood pressure (tablets?|pills?|medicine|medication|meds)\b|\bbp (tablets?|pills?)\b/, classes: ['antihypertensive'] },
  { re: /\bwater (tablets?|pills?)\b/, classes: ['diuretic'] },
  { re: /\bcholesterol (tablets?|pills?|medicine|medication)\b|\bstatins?\b/, classes: ['statin'] },
  { re: /\bblood thinners?\b|\bthinners\b/, classes: ['anticoagulant'] },
  { re: /\b(diabetes|diabetic|sugar) (tablets?|pills?|medicine|medication)\b/, classes: ['metformin', 'sulfonylurea'] },
  { re: /\bantidepressants?\b/, classes: ['ssri', 'tca'] },
  { re: /\bantibiotics?\b/, classes: ['antibiotic'] },
  { re: /\bsteroids?\b/, classes: ['steroid'] },
  { re: /\bthyroid (tablets?|pills?|medicine|medication)\b/, classes: ['thyroid'] },
  { re: /\bheart (tablets?|pills?|medicine|medication)\b/, classes: ['beta_blocker', 'digoxin', 'ccb', 'amiodarone'] },
  { re: /\b(painkillers?|pain killers?|pain relief)\b/, classes: ['nsaid', 'opioid', 'analgesic'] },
  { re: /\b(inhaler|puffer)\b/, classes: ['saba'] },
]

const NEGATION = /\b(no|not|never|don't|doesn't|didn't|haven't|hasn't|isn't|wasn't|nothing|none|without|deny|denies|denied|free of)\b/
const NUMBERS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', couple: '2', a: '1', few: '3',
}
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const CORRECTION = /\b(sorry|i mean|i meant|actually|no wait|correction|i misspoke|scratch that|let me correct)\b/
/** someone other than the patient, just before the words about them */
const OTHER_PERSON = String.raw`(?:my\s+(?:father|mother|dad|mum|mom|brother|sister|wife|husband|partner|son|daughter|child|kids?|baby|friend|uncle|aunt|grandmother|grandfather|grandson|granddaughter|family|neighbour|neighbor)|he|she|they)`

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function short(s: string, max = 34) {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…'
}

function duration(text: string): string | undefined {
  const m = text.match(/\b(?:for|since|past|last)\s+(?:about\s+|around\s+|almost\s+|nearly\s+|over\s+)?(?:a\s+)?(\w+)\s+(day|days|week|weeks|month|months|hour|hours)\b/)
  if (!m) return
  const n = NUMBERS[m[1]] ?? (/^\d+$/.test(m[1]) ? m[1] : undefined)
  if (!n) return
  const unit = m[2].replace(/s$/, '')
  return `${n} ${unit}${n === '1' ? '' : 's'}`
}

/** "yesterday", "last night", "two days ago": when a symptom happened, kept on its line. */
function timeContext(text: string): string | undefined {
  const ago = text.match(/\b(\w+)\s+(days?|weeks?|months?|hours?)\s+ago\b/)
  if (ago) {
    const n = NUMBERS[ago[1]] ?? ago[1]
    const unit = ago[2].replace(/s$/, '')
    if (/^\d+$/.test(n)) return `${n} ${unit}${n === '1' ? '' : 's'} ago`
  }
  return text.match(/\b(yesterday|last night|this morning|this afternoon|this evening|tonight)\b/)?.[1]
}

// ---- medicine names

const escapeName = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[- ]?').replace(/ /g, '\\s+')
const nameRe = new Map<string, RegExp>()
const nameReG = new Map<string, RegExp>()
function nameMatcher(n: string) {
  let re = nameRe.get(n)
  if (!re) nameRe.set(n, (re = new RegExp(`\\b${escapeName(n)}s?\\b`)))
  return re
}
function nameMatcherG(n: string) {
  let re = nameReG.get(n)
  if (!re) nameReG.set(n, (re = new RegExp(`\\b${escapeName(n)}s?\\b`, 'g')))
  return re
}

export function findDrugs(text: string): Drug[] {
  const found: Drug[] = []
  for (const d of drugs) {
    if (d.names.some(n => nameMatcher(n).test(text))) found.push(d)
  }
  return found
}

/** Every place a medicine is named, in order, overlaps removed ("penicillin v" over "penicillin"). */
function mentionsOf(lower: string, d: Drug): { at: number; end: number }[] {
  const all: { at: number; end: number }[] = []
  for (const n of d.names) for (const m of lower.matchAll(nameMatcherG(n))) all.push({ at: m.index ?? 0, end: (m.index ?? 0) + m[0].length })
  all.sort((a, b) => a.at - b.at || b.end - a.end)
  return all.filter((m, i) => !all.slice(0, i).some(p => m.at < p.end))
}

function firstIndex(lower: string, d: Drug): number {
  return mentionsOf(lower, d)[0]?.at ?? -1
}

// ---- allergies

/** Class words a patient uses for an allergy. The key is what allergyClasses() understands. */
const CLASS_AGENTS: { key: string; shown: string; names: string[] }[] = [
  { key: 'penicillin', shown: 'penicillin', names: ['penicillin', 'penicillins'] },
  { key: 'cephalosporin', shown: 'cephalosporin', names: ['cephalosporin', 'cephalosporins'] },
  { key: 'sulfa', shown: 'sulfa', names: ['sulfa', 'sulpha', 'sulfa drug', 'sulfa drugs', 'sulfonamide', 'sulfonamides', 'sulphonamide', 'sulphonamides'] },
  { key: 'nsaid', shown: 'NSAID', names: ['nsaid', 'nsaids', 'anti-inflammatory', 'anti-inflammatories', 'nonsteroidal anti-inflammatory', 'non-steroidal anti-inflammatory', 'nonsteroidal anti-inflammatories', 'non-steroidal anti-inflammatories'] },
  { key: 'opioid', shown: 'opioid', names: ['opioid', 'opioids', 'opiate', 'opiates'] },
  { key: 'macrolide', shown: 'macrolide', names: ['macrolide', 'macrolides'] },
  { key: 'tetracycline', shown: 'tetracycline', names: ['tetracyclines'] },
]

/** A drug allergy is keyed by what it covers: any penicillin is a penicillin allergy; otherwise the medicine itself. */
function drugAllergy(d: Drug): Allergy {
  return { allergen: d.classes.includes('penicillin') ? 'penicillin' : d.id, shown: d.label.toLowerCase() }
}

const AGENT_BY_NAME = new Map<string, Allergy>()
for (const d of drugs) for (const n of d.names) AGENT_BY_NAME.set(n, drugAllergy(d))
for (const c of CLASS_AGENTS) for (const n of c.names) AGENT_BY_NAME.set(n, { allergen: c.key, shown: c.shown })
const AGENT_NAMES = [...AGENT_BY_NAME.keys()].sort((a, b) => b.length - a.length)
const AGENT_ALT = AGENT_NAMES.map(escapeName).join('|')
const NAMED_ALLERGY_RE = new RegExp(`\\b(${AGENT_ALT})s?\\s+allerg(?:y|ies)\\b`, 'g')
const AGENT_RE = new RegExp(`\\b(${AGENT_ALT})s?\\b`, 'g')

const GENERIC_ALLERGY_TERMS = new Set(['allergy', 'allergies', 'drug', 'drugs', 'medicine', 'medicines', 'medication', 'medications', 'tablet', 'tablets', 'pills', 'something', 'anything', 'nothing', 'things', 'stuff', 'it', 'them', 'that', 'this', 'yes', 'no', 'none', 'any', 'severe', 'bad', 'serious', 'unknown', 'known', 'my', 'his', 'her', 'their', 'your', 'an', 'a', 'the', 'some', 'many', 'lots', 'all', 'mild', 'slight', 'possible', 'previous', 'old', 'family', 'other'])

function normalizeTerm(raw: string): string | undefined {
  const term = raw.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:a|an|the|my|some)\s+/, '')
  const words = term.split(' ').filter(Boolean)
  if (!words.length || words.length > 4) return
  if (words.every(w => GENERIC_ALLERGY_TERMS.has(w))) return
  return words.join(' ')
}

/** An allergy said as a term: a known medicine or class, or anything else ("latex", "bee venom"). */
function agentFor(term: string): Allergy | undefined {
  const t = normalizeTerm(term)
  if (!t) return
  const exact = AGENT_BY_NAME.get(t) ?? AGENT_BY_NAME.get(t.replace(/s$/, ''))
  if (exact) return exact
  for (const n of AGENT_NAMES) if (n.length > 3 && new RegExp(`(?:^|\\s)${escapeName(n)}s?(?:\\s|$)`).test(t)) return AGENT_BY_NAME.get(n)
  if (/\d/.test(t)) return
  return { allergen: t, shown: t }
}

/** The key an allergy term is filed under ("amoxicillin" → penicillin, "sulpha" → sulfa), to compare with the record. */
export function allergenKey(term: string): string | undefined {
  return agentFor(term)?.allergen
}

/** An allergy written down (a letter, a record): filed the same way as one said aloud. */
export function allergyFromTerm(term: string): Allergy | undefined {
  return agentFor(term)
}

/** Whether the allergy before `at` is the patient's, and which way: questions, "if", family history and other people say nothing. */
function allergyPolarity(lower: string, at: number, matched = ''): 'positive' | 'negative' | undefined {
  const before = lower.slice(Math.max(0, at - 64), at)
  const clause = before.split(/[.?!,;]|\b(?:but|however|actually)\b/).pop() ?? before
  if (/^\s*(?:do|does|did|am|is|are|can|could|should|would)\b/.test(clause)) return
  if (/^\s*if\b|\b(?:not sure|unsure|uncertain|maybe|perhaps|might|wonder\w*)\b/.test(clause)) return
  if (/\bfamily history\b/.test(clause)) return
  if (new RegExp(String.raw`\b${OTHER_PERSON}(?:'s)?\s+(?:is|was|has|had|gets?|got)?(?:\s+been)?(?:\s+a|\s+an)?\s*$`).test(clause)) return
  if (/\b(?:did not|didn't|does not|doesn't|do not|don't|never)\s+(?:give|cause|make)\b/.test(matched)) return 'negative'
  // "I could not take penicillin, it gave me a rash" is a reaction, not a denial
  const said = clause.replace(/\b(?:cannot|can't|could not|couldn't)\s+take\b/g, '')
  return /\b(?:no|not|denies|denied|without|never|didn't|don't|doesn't|isn't|wasn't|aren't)\b/.test(said) ? 'negative' : 'positive'
}

const ALLERGY_CONTEXT = /\ballerg\w*|\breact\w*|\brash\b|\bhives\b|\bswell\w*|\bswollen\b|\bwelts\b|\bcame out in\b|\bbreak out\b/
const OBJECT_TRIGGER = /\b(?:allergic(?:\s+reaction)?\s+to|allergy\s+to|allergies\s+to|reaction\s+to|reacted\s+to|react(?:s|ed)?\s+badly\s+to|(?:had|have|get|got|developed?)\s+(?:a\s+)?(?:rash|reaction)\s+(?:to|with|from))\s+/g
const OBJECT_STOP = /[.;!?]|\b(?:because|since|which|that|when|if|so|but|however|it|they|i|i'm|we|he|she|as|though|although|gives?|gave|makes?|made|caused?|years?|last|once|before)\b/

interface AllergyHit extends Allergy {
  at: number
  polarity: 'positive' | 'negative'
  span: [number, number]
}

/** Every allergy statement in a sentence, in the order said (the last word on each allergen wins). */
function allergyHits(lower: string): AllergyHit[] {
  const hits: AllergyHit[] = []
  if (!ALLERGY_CONTEXT.test(lower) && !/\b(?:cannot|can't|could not)\s+take\b/.test(lower)) return hits
  const add = (a: Allergy | undefined, at: number, span: [number, number], polarity = allergyPolarity(lower, at, lower.slice(span[0], span[1] + 30))) => {
    if (a && polarity) hits.push({ ...a, at, polarity, span })
  }
  // "allergic to penicillin and sulfa", "I had a reaction to amoxicillin"
  for (const m of lower.matchAll(OBJECT_TRIGGER)) {
    const start = (m.index ?? 0) + m[0].length
    const raw = lower.slice(start, start + 60)
    const cut = raw.search(OBJECT_STOP)
    const object = cut >= 0 ? raw.slice(0, cut) : raw
    let offset = start
    for (const part of object.split(/(\s*(?:,|\band\b|\bor\b|&)\s*)/)) {
      if (part.trim() && !/^\s*(?:,|and|or|&)\s*$/.test(part)) add(agentFor(part), m.index ?? 0, [offset, offset + part.length])
      offset += part.length
    }
  }
  // "my penicillin allergy", "a latex allergy"
  for (const m of lower.matchAll(NAMED_ALLERGY_RE)) add(AGENT_BY_NAME.get(m[1]) ?? AGENT_BY_NAME.get(m[1].replace(/s$/, '')), m.index ?? 0, [m.index ?? 0, (m.index ?? 0) + m[0].length])
  for (const m of lower.matchAll(/\b([a-z][a-z0-9-]{2,30})\s+allerg(?:y|ies)\b/g)) {
    if (AGENT_BY_NAME.has(m[1]) || GENERIC_ALLERGY_TERMS.has(m[1]) || /^(drug|food|seasonal|no|any|known)$/.test(m[1])) continue
    add(agentFor(m[1]), m.index ?? 0, [m.index ?? 0, (m.index ?? 0) + m[0].length])
  }
  // "co-codamol gave me a rash", "hives after the amoxicillin", "last time I had amoxicillin I came out in a rash"
  for (const m of lower.matchAll(AGENT_RE)) {
    const at = m.index ?? 0
    const end = at + m[0].length
    const a = AGENT_BY_NAME.get(m[1]) ?? AGENT_BY_NAME.get(m[1].replace(/s$/, ''))
    if (!a || hits.some(h => at >= h.span[0] && at < h.span[1])) continue
    const before = lower.slice(Math.max(0, at - 48), at)
    const after = lower.slice(end, end + 60)
    const adverseAfter = /^\W*(?:\w+\s+){0,2}?(?:gives?|gave|causes?|caused|brought|brings|made|makes)\s+(?:me|my\s+\w+)\s+(?:out\s+in\s+|come\s+out\s+in\s+)?(?:a\s+)?(?:rash|reaction|hives|swell\w*|break\s+out|come\s+out|come up)/.test(after)
    const deniedAfter = /^\W*(?:did not|didn't|does not|doesn't|do not|don't|never)\s+(?:give|cause|make)\s+me\b/.test(after)
    const reactionBefore = /\b(?:rash|reaction|hives|swell\w*|swollen|welts|came out in \w+)\s+(?:with|from|after|on)\s+(?:the\s+|that\s+|my\s+|some\s+)?$/.test(before)
    const hadThenReacted = /\b(?:had|took|was on|was given|given)\s+(?:the\s+|some\s+|a course of\s+)?$/.test(before) && /^[^.]{0,40}?\b(?:rash|hives|swell\w*|swollen|welts|came out in)\b/.test(after)
    const cannotTake = /\b(?:cannot|can't|could not|couldn't)\s+take\s+(?:the\s+)?$/.test(before) && /^[^.!?]*\b(?:rash|reaction|allerg\w*|swell\w*|hives)\b/.test(after)
    if (adverseAfter || deniedAfter || reactionBefore || hadThenReacted || cannotTake) add(a, at, [at, end], deniedAfter ? (allergyPolarity(lower, at) && 'negative') : allergyPolarity(lower, at))
  }
  return hits.sort((x, y) => x.at - y.at)
}

/** Explicit no-known-allergy history. Family history, questions and uncertain language are not the patient's allergy status. */
function noKnownAllergiesStatement(clause: string): boolean {
  if (/^(?:do|does|did|am|is|are|can|could|should|would)\s/.test(clause)) return false
  if (new RegExp(String.raw`\b${OTHER_PERSON}\s+(?:has|have|is|was)\b`).test(clause)) return false
  if (/\b(?:not sure|unsure|uncertain)\b/.test(clause)) return false
  return /\b(?:no known(?:\s+drug)?\s+allergies|nil known(?:\s+drug)?\s+allergies|no(?:\s+drug)?\s+allergies|not allergic to anything)\b/.test(clause)
    || /\b(?:don't|do not|haven't|have not)\s+(?:have\s+|got\s+)?any\s+(?:drug\s+)?allergies\b/.test(clause)
}

// ---- medicine use

type Use = 'current' | 'asking' | 'stopped' | 'past' | 'never' | 'third' | 'allergy'

function nonadherenceAfter(after: string): boolean {
  return /\b(?:but|however)\b[^.!?]{0,44}\b(?:never|didn't|did not|don't|do not|avoided|avoid)\b[^.!?]{0,30}\b(?:took|take|taken|use|used|using|it|them)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\b(?:never did|(?:have|has)\s+not\s+started|did\s+not\s+start|haven't\s+started|hasn't\s+started|didn't\s+start|not\s+started)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\bnot\s+(?:taking|using)\s+(?:it|them)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\b(?:don't|do not)\s*$/.test(after.trim())
}

const RESUMED = /\b(?:but|however)\b[^.!?]*\b(?:took|take|taking|use|using|started|restarted)\b[^.!?]*\b(?:some|it|them|again|today|now)\b/

/**
 * What the patient's words say about one medicine: on it now, asking about it, stopped it, took it in the past,
 * never started it, someone else's, or an allergy. Any mention of current use wins ("stopped it, but took some today").
 */
function useOf(lower: string, d: Drug, allergySpans: [number, number][]): Use | undefined {
  const ms = mentionsOf(lower, d)
  if (!ms.length) return
  const anyName = `(?:${d.names.map(escapeName).join('|')})`
  if (new RegExp(`\\b(?:actually|sorry|i mean|i meant)\\b[^.!?]*\\b(?:stopped taking|stopped|came off|not taking|avoid|never)\\b[^.!?]*\\b${anyName}`).test(lower)) return 'stopped'
  const seen: Use[] = []
  for (const m of ms) {
    if (allergySpans.some(([s, e]) => m.at >= s && m.at < e)) {
      seen.push('allergy')
      continue
    }
    // "I'm not taking aspirin but I take warfarin", "my mum takes warfarin and I take aspirin": a contrast starts afresh
    const before = lower.slice(Math.max(0, m.at - 44), m.at).split(/\b(?:but|however|whereas|although|though)\b|\band\s+i\b/).pop() ?? ''
    const after = lower.slice(m.end, m.end + 90)
    let use: Use = 'current'
    if (/^\W*(?:allerg\w*|intoleran\w*)\b/.test(after) || /\b(?:allergic(?:\s+reaction)?\s+to|allergy\s+to|allergies\s+to|reaction\s+to|reacted\s+to)\s+(?:(?:a|an|the|my)\s+)?$/.test(before)) use = 'allergy'
    else if (new RegExp(String.raw`\b${OTHER_PERSON}(?:'s)?\s+(?:takes|is taking|uses|is on|was on|has been on|takes some)\b[^.?!,;]*$`).test(before)) use = 'third'
    else if (/\b(?:can|could|should|may|shall)\s+i\s+(?:take|have|use|try)\b[^.?!,;]*$|\bis it (?:ok|okay|alright|safe|fine) (?:for me )?to (?:take|have|use)\b[^.?!,;]*$|\bwhat about\b[^.?!,;]*$|\bif\s+i\s+(?:took|take|use|used)\b[^.?!,;]*$|\b(?:plan|planning|going|thinking about|thinking of)\s+(?:to\s+)?(?:take|taking|use|using|start|starting|try|trying)\b[^.?!,;]*$/.test(before)) use = 'asking'
    else if (/\b(stopped|stop taking|ran out of|run out of|haven't been taking|not been taking|have not been taking|gave up|came off|come off|quit|missed|forgot|forgotten|told to stop|told me to stop)\b[^.,]*$/.test(before)) use = 'stopped'
    else if (/\b(?:was|had been)\s+(?:on|taking|using)\s*$/.test(before) || /^\W*(?:until|up to)\s+/.test(after) || /\bused to\s+(?:take|be on|use)?\s*$/.test(before)
      || /^\W*(?:once\s+)?(?:in\s+)?(?:last\s+year|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|many|a few)\s+years?\s+ago)\b/.test(after)
      || /\b(?:last\s+year|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|many|a few)\s+years?\s+ago)\b[^.!?]{0,34}\b(?:took|used|was given|had)\s+(?:some\s+)?$/.test(before)
      || /\b(?:took|had)\s+(?:some\s+)?$/.test(before) && /^\W*once\b/.test(after)) use = 'past'
    else if (nonadherenceAfter(after) || /\b(never|don't|do not|haven't|have not|didn't|did not|not|cannot take|can't take|could not take|avoid|told not to take|no longer)\b[^.,]*$/.test(before)) use = 'never'
    if (use !== 'current' && use !== 'asking' && use !== 'third' && use !== 'allergy' && RESUMED.test(lower.slice(m.end)) && !nonadherenceAfter(lower.slice(m.end))) use = 'current'
    seen.push(use)
  }
  for (const u of ['current', 'asking', 'stopped', 'past', 'never', 'third', 'allergy'] as Use[]) if (seen.includes(u)) return u
}

// ---- symptoms

/** Another person's illness is not the patient's symptom, but "worried about my chest pain" stays the patient's. */
function thirdPartySymptom(before: string): boolean {
  if (/\bmy\s+$/.test(before)) return false
  return new RegExp(String.raw`\b${OTHER_PERSON}\s+(?:(?:has|had|have)(?:\s+been\s+(?:having|getting))?|gets?|got|is|was|suffers?\s+from|complained\s+of)(?:\s+(?:a|an|the|very|severe|sudden|terrible|worst|bad|high|really))*\s+$`).test(before)
    || /\b(?:my\s+(?:father|mother|dad|mum|mom|brother|sister|wife|husband|partner|son|daughter|child|friend|uncle|aunt|grandmother|grandfather)|his|her|their)'s?\s+$/.test(before)
}

/** Questions, hypotheticals and uncertainty are not affirmative patient symptoms. */
function uncertainSymptom(clause: string): boolean {
  if (/^is it (?:normal|ok|okay|bad|serious|worrying|common)\b/.test(clause)) return false
  return /^(?:do|does|did|am|is|are|can|could|should|would)\s+(?:i|this|that|it)\b/.test(clause)
    || /^if\s+i\s+(?:had|have|get|got)\b/.test(clause)
    || /\b(?:don't|do not)\s+think\b/.test(clause)
    || /^(?:maybe|perhaps)\b/.test(clause)
    || /\b(?:might|may|could)\s+(?:have|be)\b/.test(clause)
    || /\b(?:not sure|unsure|uncertain|wondering)\b[^.!?]*\b(?:might|could|may|if)\b/.test(clause)
}

const GONE = /\b(?:went away|gone|has gone|resolved|cleared up|settled( down)?|disappeared|not there any ?more|no longer there|stopped now|eased off now|better now|used to (?:get|have))\b/
const NOT_GONE = /\b(?:not|hasn't|haven't|didn't|isn't|never)\s+(?:gone|resolved|cleared up|settled|disappeared|went away|go away)\b/

function clauses(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .split(/[.!?;]+|,\s*(?=but\b|and\b|so\b|though\b)|\bbut\b/)
    .map(s => s.trim())
    .filter(Boolean)
}

// ---- readings

/** Numbers as Whisper writes them: "38.9", "38 point 9". */
function num(s: string): number {
  return Number(s.replace(/\s*point\s*/, '.'))
}

const N = String.raw`(\d{1,3}(?:(?:\.|\s*point\s*)\d+)?)`
const HISTORICAL = /\b(?:last (?:week|month|year|time|visit|appointment)|(?:days?|weeks?|months?|years?) ago|previous(?:ly)?|before|at your last|used to be)\b/
const CURRENT = /\b(?:today|now|currently|this morning|just now|right now)\b/

/** In-room readings from another day ("152 over 94 last week") are history, not today's observation. Results keep their "was". */
function historical(lower: string, index: number, length: number): boolean {
  // the sentence the reading is in (a decimal point is not a sentence end), at most 32 characters either side
  const from = Math.max(0, index - 32)
  const to = Math.min(lower.length, index + length + 32)
  const before = lower.slice(from, index)
  const ends = [...before.matchAll(/[.!?](?=\s|$)/g)]
  const start = ends.length ? from + (ends.at(-1)!.index ?? 0) + 1 : from
  const after = lower.slice(index + length, to)
  const stop = after.search(/[.!?](?=\s|$)/)
  const around = lower.slice(start, stop >= 0 ? index + length + stop : to)
  return HISTORICAL.test(around) && !CURRENT.test(around)
}

/** Observations and results, from the doctor or the patient: "your temperature is 38.9", "INR was 4.8". */
export function readVitals(lower: string): Vital[] {
  const out: Vital[] = []
  // once blood pressure is named, "Today it is 138 over 86" in the next sentence is a reading too
  const bpRe = /\b(?:blood pressure|bp)\b/.test(lower) ? /\b(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})\b/g : /\b(?:blood pressure|bp)\b[^.]*?\b(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})\b/g
  const bps = [...lower.matchAll(bpRe)].filter(m => +m[1] >= 60 && +m[1] <= 260 && +m[2] >= 30 && +m[2] <= 160 && !historical(lower, m.index ?? 0, m[0].length))
  const bp = bps.find(m => CURRENT.test(lower.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 24))) ?? bps.at(-1)
  if (bp) {
    out.push({ measure: 'bp_sys', value: +bp[1], shown: `${bp[1]}/${bp[2]}` })
    out.push({ measure: 'bp_dia', value: +bp[2], shown: `${bp[1]}/${bp[2]}` })
  }
  const inRoom = new Set<Vital['measure']>(['hr', 'temp', 'spo2', 'rr'])
  const one = (measure: Vital['measure'], re: RegExp, ok: (v: number) => boolean, unitOf?: (m: RegExpMatchArray) => string | undefined) => {
    const ms = [...lower.matchAll(re)].filter(m => !inRoom.has(measure) || !historical(lower, m.index ?? 0, m[0].length))
    const m = ms.find(x => CURRENT.test(lower.slice(x.index ?? 0, (x.index ?? 0) + x[0].length + 24))) ?? ms.at(-1)
    if (!m) return
    const v = num(m[2])
    if (Number.isFinite(v) && ok(v)) out.push({ measure, value: v, shown: String(v), ...(unitOf?.(m) ? { unit: unitOf(m) } : {}) })
  }
  one('hr', /\b(heart rate|pulse|heart's going at)\b[^\d.]{0,24}?(\d{2,3})\b/g, v => v >= 20 && v <= 250)
  one('temp', new RegExp(String.raw`\b(temperature|temp)\b[^\d]{0,24}?${N}(\s*(?:degrees\s*)?(?:celsius|centigrade|fahrenheit|c\b|f\b))?`, 'g'), v => v >= 30 && v <= 43, m => (/f/.test(m[3] ?? '') && !/celsius|centigrade/.test(m[3] ?? '') ? '°F' : m[3] ? '°C' : undefined))
  one('spo2', /\b(sats|saturations?|oxygen(?: level| saturation)?|spo2|o2)\b[^\d]{0,24}?(\d{2,3})\b/g, v => v >= 50 && v <= 100)
  one('rr', /\b(respiratory rate|breathing rate|resp rate|breaths? per minute)\b[^\d]{0,24}?(\d{1,2})\b/g, v => v >= 4 && v <= 60)
  one('inr', new RegExp(String.raw`\b(inr)\b[^\d]{0,20}?${N}`, 'g'), v => v > 0.5 && v < 15)
  one('potassium', new RegExp(String.raw`\b(potassium)\b[^\d]{0,20}?${N}`, 'g'), v => v > 1 && v < 10)
  one('glucose', new RegExp(String.raw`\b(glucose|blood sugar|sugar|bm)\b[^\d]{0,24}?${N}`, 'g'), v => v > 0.5 && v < 60)
  one('egfr', /\b(egfr)\b[^\d]{0,20}?(\d{1,3})\b/g, v => v > 0 && v < 150)
  one('sodium', new RegExp(String.raw`\b(sodium)\b[^\d]{0,20}?${N}`, 'g'), v => v >= 100 && v <= 180)
  one('neutrophils', new RegExp(String.raw`\b(neutrophils?|neuts)\b[^\d]{0,20}?${N}`, 'g'), v => v >= 0 && v <= 50)
  one('hba1c', new RegExp(String.raw`\b(hba1c|a1c)\b[^\d]{0,20}?${N}`, 'g'), v => v >= 15 && v <= 200)
  return out
}

const MEASURE_WORDS: [RegExp, Vital['measure'] | 'bp'][] = [
  [/\b(blood pressure|bp)\b/, 'bp'],
  [/\b(temperature|temp)\b/, 'temp'],
  [/\b(pulse|heart rate)\b/, 'hr'],
  [/\b(sats|saturations?|oxygen)\b/, 'spo2'],
  [/\b(respiratory rate|breathing rate)\b/, 'rr'],
  [/\b(blood sugar|sugar|glucose)\b/, 'glucose'],
  [/\binr\b/, 'inr'],
  [/\bpotassium\b/, 'potassium'],
  [/\begfr\b/, 'egfr'],
  [/\bsodium\b/, 'sodium'],
  [/\bneutrophils?\b/, 'neutrophils'],
  [/\b(hba1c|a1c)\b/, 'hba1c'],
]
/** Plausible values for each reading; anything outside is a mishearing or a misread, not a result. */
export const RANGE: Record<Vital['measure'], [number, number]> = {
  bp_sys: [60, 260], bp_dia: [30, 160], hr: [20, 250], temp: [30, 43], spo2: [50, 100], rr: [4, 60], inr: [0.5, 15], potassium: [1, 10], glucose: [0.5, 60], egfr: [1, 150],
  sodium: [100, 180], neutrophils: [0, 50], hba1c: [15, 200],
}

/** The readings as the note writes them. */
export function obsOf(vitals: Vital[]): string[] {
  const out: string[] = []
  const bp = vitals.find(v => v.measure === 'bp_sys')
  if (bp) out.push(`BP ${bp.shown}`)
  const NAME: Partial<Record<Vital['measure'], (v: Vital) => string>> = {
    hr: v => `Pulse ${v.shown}`, temp: v => `Temp ${v.shown}${v.unit ?? ''}`, spo2: v => `SpO2 ${v.shown}%`, rr: v => `RR ${v.shown}/min`,
    inr: v => `INR ${v.shown}`, potassium: v => `Potassium ${v.shown}`, glucose: v => `Glucose ${v.shown}`, egfr: v => `eGFR ${v.shown}`,
    sodium: v => `Sodium ${v.shown}`, neutrophils: v => `Neutrophils ${v.shown}`, hba1c: v => `HbA1c ${v.shown}`,
  }
  for (const v of vitals) {
    const f = NAME[v.measure]
    if (f) out.push(f(v))
  }
  return out
}

// ---- the doctor's plan

/** A "won't", "don't", "rather than" just before the verb. */
function negatedPrefix(prefix: string): boolean {
  return /\b(?:won't|will not|not going to|do not|don't|never|avoid|rather than|instead of|no need to)\b[^.?!,;]*$|\bnot\s*$/.test(prefix.slice(-42))
}

type PlanVerb = 'continue' | 'pause' | 'stop' | 'avoid' | 'increase' | 'reduce' | 'switch' | 'start' | 'prescribe'

const PLAN_VERBS: [RegExp, PlanVerb][] = [
  [/\b(?:continue|keep taking|keep on|keep (?:the|your)|stay on|carry on(?: with)?)\b/g, 'continue'],
  [/\b(?:hold|pause|omit)\b/g, 'pause'],
  [/\b(?:stop|stopping|come off)\b/g, 'stop'],
  [/\b(?:avoid|steer clear of)\b/g, 'avoid'],
  [/\b(?:increase|raise|go up on)\b/g, 'increase'],
  [/\b(?:decrease|reduce|lower|cut down)\b/g, 'reduce'],
  [/\b(?:switch|change|swap)\w*\b[^.?!,;]*?\bto\b/g, 'switch'],
  [/\b(?:prescrib\w*|give you|start you on|put you on|course of)\b/g, 'prescribe'],
  [/\b(?:take|use|start|try|can have)\b/g, 'start'],
]

/** Only medicine names and joining words: "aspirin and" in "Stop ibuprofen, aspirin and naproxen". */
function listItem(text: string): boolean {
  let rest = text
  for (const d of findDrugs(text)) for (const n of d.names) rest = rest.replace(nameMatcherG(n), ' ')
  return /^(?:[\s,]*\b(?:and|or|the|your|also)\b)*[\s,]*$/.test(rest)
}

/** The instruction that governs this mention of a medicine: the nearest verb before it in the same clause, or before the list it is in. */
function governing(lower: string, at: number, end = at): { verb: PlanVerb; negated: boolean } | undefined {
  const before = lower.slice(Math.max(0, at - 90), at)
  const parts = (before.split(/[.?!;]/).pop() ?? before).split(',')
  let clause = parts.pop() ?? ''
  if (listItem(clause) && (/\b(?:and|or)\b/.test(clause) || /^\s*(?:[,.;!?]|and\b|or\b|$)/.test(lower.slice(end)))) {
    while (parts.length && listItem(clause)) clause = parts.pop() + ',' + clause
  }
  const verbs: { verb: PlanVerb; index: number; end: number }[] = []
  for (const [re, verb] of PLAN_VERBS) {
    for (const m of clause.matchAll(re)) verbs.push({ verb, index: m.index ?? 0, end: (m.index ?? 0) + m[0].length })
  }
  if (!verbs.length) return
  verbs.sort((a, b) => a.index - b.index)
  const best = verbs[verbs.length - 1]
  const prev = verbs.filter(v => v.index < best.index).pop()
  // "Do you take ibuprofen?" asks; "Could you stop the ibuprofen" is still an instruction
  if (/^\s*(?:(?:do|does|did|are|is|have|has|were|was|should|shall|would|will)\s+(?:you|i|we|they|he|she|it)\b|(?:can|could|may)\s+i\b|any\b|how\b|what\b|when\b|why\b)/.test(clause)) return
  // "Don't stop the warfarin but stop the aspirin": a "don't" governs only the verb right after it
  const negated = negatedPrefix(clause.slice(prev ? Math.min(prev.end, best.index) : 0, best.index))
  const between = clause.slice(best.end)
  if ((negated ? /\b(?:not|rather than|instead of|unless|but)\b/ : /\b(?:not|rather than|instead of|or|unless|but)\b/).test(between)) return
  return { verb: best.verb, negated }
}

function frequencyLabel(raw: string): string {
  const f = raw.toLowerCase()
  if (f === 'once a day' || f === 'od') return 'once daily'
  if (f === 'twice a day' || f === 'bd') return 'twice daily'
  if (f === 'three times a day' || f === 'tds') return 'three times daily'
  if (f === 'four times a day' || f === 'qds') return 'four times daily'
  return f
}

/** Dose, frequency and course right after this mention, without crossing into another clause. */
function dosageAfter(after: string, requireTarget = false): string | undefined {
  const dosePattern = requireTarget ? /^[\s,]*to\s+(\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b)/ : /^[\s,]*(\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b)/
  const dose = after.match(dosePattern)
  if (!dose && requireTarget) return
  const doseText = dose ? dose[1].replace(/(\d)(mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b/i, '$1 $2').replace(/\s+/g, ' ') : ''
  const rest = dose ? after.slice(dose[0].length) : after
  const frequency = rest.match(/^[\s,]*(once daily|once a day|twice daily|twice a day|three times daily|three times a day|four times daily|four times a day|every morning|every night|at night|at bedtime|every \d+ hours|od|bd|tds|qds)\b/)
  if (!dose && !frequency) return
  const afterFrequency = frequency ? rest.slice(frequency[0].length) : rest
  const course = afterFrequency.match(/^[\s,]*for\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen)\s+(days?|weeks?|months?)\b/)
  return [doseText, frequency ? frequencyLabel(frequency[1]) : '', course ? `for ${course[1]} ${course[2]}` : ''].filter(Boolean).join(' ')
}

// ---- tests and follow-up

const ORDER_VERB = /\b(?:order|arrange|book|send|do|done|perform|get|run|add|need|want|like|check|test|take|repeat|organi[sz]e|let's|let me|we'll|i'll|we will|i will|going to|request|refer|have)\b/
const QUESTION_LEAD = /^\s*(?:should|shall|can|could|would|did|does|have|has|is|are|was|were)\b|^\s*do\s+(?:we|you|they|i)\b/

function orderState(lower: string, re: RegExp): 'ordered' | 'cancelled' | undefined {
  const match = lower.match(re)
  if (!match) return
  const before = lower.slice(0, match.index ?? 0)
  const clause = before.split(/[.!?;]/).pop() ?? before
  if (QUESTION_LEAD.test(clause)) return
  if (/\b(?:won't|will not|don't|do not|not|no need|never|without|cancel|skip|no)\b/.test(clause)) return 'cancelled'
  if (ORDER_VERB.test(clause)) return 'ordered'
  // a bare "ECG today, please" orders it; "the ECG was normal" reports one
  const after = lower.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 24)
  return /^\s*(?:an?|some)?\s*$/.test(clause) && !/^\s*(?:was|is|were|are|shows?|showed|came back|looks?|looked|results?|from|last)\b/.test(after) ? 'ordered' : undefined
}

function followupCancellation(lower: string): number | undefined {
  const re = /\b(?:no\s+(?:need\s+(?:for\s+|to\s+)?)?|don't\s+need\s+(?:for\s+|to\s+)?|do\s+not\s+need\s+(?:for\s+|to\s+)?|don't|do\s+not|cancel|skip)\s*(?:a\s+|the\s+)?(?:follow[- ]?up|appointment|review|come\s+back|see\s+you)\b|\b(?:follow[- ]?up|appointment|review)\b[^.!?]{0,24}\b(?:not\s+needed|cancelled|canceled)\b/
  const match = lower.match(re)
  if (!match) return
  const before = lower.slice(0, match.index ?? 0)
  const clause = before.split(/[.!?;]/).pop() ?? before
  if (QUESTION_LEAD.test(clause)) return
  return match.index ?? 0
}

// Spoken clock time: speech-to-text usually emits words ("ten thirty") or split
// digits ("10 30 am"), not colons — a voice-first product must understand all three.
const SMALL_HOURS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
}
const MINUTE_WORDS: Record<string, number> = {
  oh: 0, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  'oh one': 1, 'oh two': 2, 'oh three': 3, 'oh four': 4, 'oh five': 5, 'oh six': 6, 'oh seven': 7, 'oh eight': 8, 'oh nine': 9,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  'twenty one': 21, 'twenty two': 22, 'twenty three': 23, 'twenty four': 24, 'twenty five': 25, 'twenty six': 26, 'twenty seven': 27, 'twenty eight': 28, 'twenty nine': 29,
  'thirty one': 31, 'thirty two': 32, 'thirty three': 33, 'thirty four': 34, 'thirty five': 35, 'thirty six': 36, 'thirty seven': 37, 'thirty eight': 38, 'thirty nine': 39,
  'forty one': 41, 'forty two': 42, 'forty three': 43, 'forty four': 44, 'forty five': 45, 'forty six': 46, 'forty seven': 47, 'forty eight': 48, 'forty nine': 49,
  'fifty one': 51, 'fifty two': 52, 'fifty three': 53, 'fifty four': 54, 'fifty five': 55, 'fifty six': 56, 'fifty seven': 57, 'fifty eight': 58, 'fifty nine': 59,
  quarter: 15, half: 30,
}
const MINUTE_ALT = Object.keys(MINUTE_WORDS).sort((a, b) => b.length - a.length).join('|')
const HOUR_ALT = Object.keys(SMALL_HOURS).join('|')

function clinicHour(hour: number, meridiem: string | undefined): string | undefined {
  if (meridiem) {
    if (hour < 1 || hour > 12) return undefined
    return meridiem
  }
  // Clinic speech normally means the daytime hour; the close screen shows the result before anything is sent.
  if (hour >= 1 && hour <= 7) return 'pm'
  if (hour >= 8 && hour <= 11) return 'am'
  if (hour === 12) return 'pm'
  return undefined
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

function exactTime(lower: string): string | undefined {
  const meridiem = lower.match(/\b(?:at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)/)
  if (meridiem) {
    const hour = Number(meridiem[1])
    if (hour >= 1 && hour <= 12) return `${hour}:${meridiem[2] ?? '00'} ${meridiem[3].replace(/\./g, '')}`
  }
  const twentyFour = lower.match(/\bat\s+([01]?\d|2[0-3])[:.]([0-5]\d)\b/)
  if (twentyFour) {
    const hour = Number(twentyFour[1])
    const half = clinicHour(hour, undefined)
    return `${hour}:${twentyFour[2]}${half ? ' ' + half : ''}`
  }
  // "10 30 am": STT often splits digits without a colon; must run before the bare-hour rule
  const splitDigits = lower.match(/\bat\s+(\d{1,2})\s+([0-5]\d)\b(?!\s*(?:minutes?|mins?|hours?|days?|weeks?|months?))\s*(am|pm)?/)
  if (splitDigits) {
    const hour = Number(splitDigits[1])
    const half = clinicHour(hour, splitDigits[3])
    if (half !== undefined) return `${hour}:${splitDigits[2]} ${half}`
  }
  if (/\b(?:at\s+)?(?:noon|midday|mid-day)\b/.test(lower)) return '12:00 pm'
  if (/\b(?:at\s+)?midnight\b/.test(lower)) return '12:00 am'
  // "half past ten", "quarter past two", "twenty five to three", "ten past nine"
  const pastTo = lower.match(new RegExp(`\\b(${MINUTE_ALT}|(?<=\\bat\\s+)[1-5]?\\d)\\s+(past|after|to)\\s+(${HOUR_ALT}|\\d{1,2})\\b(?!\\s*(?:days?|weeks?|months?))\\s*(am|pm)?`))
  if (pastTo && !(pastTo[2] === 'to' && /^\d/.test(pastTo[1]))) {
    let minute = MINUTE_WORDS[pastTo[1]] ?? Number(pastTo[1])
    let hour = SMALL_HOURS[pastTo[3]] ?? Number(pastTo[3])
    if (pastTo[2] === 'to') {
      // "quarter to eleven" = 10:45, "ten to nine" = 8:50
      minute = 60 - minute
      hour = hour === 1 ? 12 : hour - 1
    }
    const half = clinicHour(hour, pastTo[4])
    if (half !== undefined) return `${hour}:${pad2(minute)} ${half}`
  }
  // "at half eight": British for 8:30
  const halfHour = lower.match(new RegExp(`\\bat\\s+half\\s+(${HOUR_ALT}|\\d{1,2})\\b\\s*(am|pm)?`))
  if (halfHour) {
    const hour = SMALL_HOURS[halfHour[1]] ?? Number(halfHour[1])
    const half = clinicHour(hour, halfHour[2])
    if (half !== undefined) return `${hour}:30 ${half}`
  }
  // "at ten thirty", "at nine fifteen", "at ten oh five"
  const spelled = lower.match(new RegExp(`\\bat\\s+(${HOUR_ALT})\\s+(${MINUTE_ALT})\\b\\s*(am|pm)?`))
  if (spelled && spelled[2] !== 'quarter' && spelled[2] !== 'half') {
    const hour = SMALL_HOURS[spelled[1]]
    const minute = MINUTE_WORDS[spelled[2]]
    const half = clinicHour(hour, spelled[3])
    if (half !== undefined && minute !== undefined) return `${hour}:${pad2(minute)} ${half}`
  }
  // "at ten", "at two": a bare spelled hour, anchored by "at" ("at ten days" is not a time)
  const bareSpelled = lower.match(new RegExp(`\\bat\\s+(${HOUR_ALT})\\b(?!\\s*(?:days?|weeks?|months?))\\s*(am|pm)?`))
  if (bareSpelled) {
    const hour = SMALL_HOURS[bareSpelled[1]]
    const half = clinicHour(hour, bareSpelled[2])
    if (half !== undefined) return `${hour}:00 ${half}`
  }
  const bareHour = lower.match(/\bat\s+(\d{1,2})\b(?!\s*(?:days?|weeks?|months?))/)
  if (bareHour) {
    const half = clinicHour(Number(bareHour[1]), undefined)
    if (half !== undefined) return `${Number(bareHour[1])}:00 ${half}`
  }
}

/** The time words Consult understands in "come back on Tuesday morning" or "see you in three months at 10". */
const MONTH_DAYS: Record<string, number> = { feb: 29, apr: 30, jun: 30, sep: 30, nov: 30 }
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
/** "4th December", "the 4th of December", "December 4th": "4 Dec". */
export function spokenDate(lower: string): string | undefined {
  const dayFirst = lower.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`))
  const monthFirst = dayFirst ? undefined : lower.match(new RegExp(`\\b${MONTH}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`))
  const d = Number(dayFirst ? dayFirst[1] : monthFirst?.[2])
  const m = (dayFirst ? dayFirst[2] : monthFirst?.[1])?.slice(0, 3)
  if (!m || !(d >= 1 && d <= (MONTH_DAYS[m] ?? 31))) return
  return `${d} ${m[0].toUpperCase()}${m.slice(1)}`
}

export function parseFollowup(rest: string): string | undefined {
  const lower = rest.toLowerCase()
  const date = spokenDate(lower)
  const day = DAYS.find(d => lower.includes(d))
  const exact = exactTime(lower)
  const dayPart = lower.match(/\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow)\s+(am|pm)\b/)?.[1]
  const spokenPart = lower.match(/\b(morning|afternoon|evening)\b/)?.[1] ?? (dayPart === 'am' ? 'morning' : dayPart === 'pm' ? 'afternoon' : undefined)
  const part = exact ?? spokenPart
  const inN = lower.match(/\bin (?:a |about |around )?(\w+) (days?|weeks?|months?)\b/) ?? lower.match(/\bin (a) (week|month|fortnight)\b/)
  if (date) return date + (part ? ' ' + part : '')
  if (day) return cap(day) + (part ? ' ' + part : '')
  if (/\btomorrow\b/.test(lower)) return 'Tomorrow' + (part ? ' ' + part : '')
  if (/\bnext week\b/.test(lower)) return 'Next week' + (exact ? ' ' + exact : '')
  if (inN) {
    const n = NUMBERS[inN[1]] ?? inN[1]
    if (inN[2] === 'fortnight') return 'In 2 weeks'
    if (/^\d+$/.test(n)) return `In ${n} ${n === '1' ? inN[2].replace(/s$/, '') : inN[2].replace(/([^s])$/, '$1s')}${exact ? ' ' + exact : ''}`
  }
}

/** One extractor per visit: it remembers the doctor's last question so a bare "No" or "Yes" can answer it. */
export class Extractor {
  private lastQuestionTags: string[] = []
  private lastQuestionDrugs: Drug[] = []
  private lastQuestionAllergy = false
  /** the allergens named in the doctor's allergy question ("Are you allergic to penicillin?") */
  private lastQuestionAllergens: Allergy[] = []
  private nameAsked = false
  /** "Let me check your temperature." … "It's 38.4": the reading named in one sentence, its number in the next */
  private pendingMeasure?: Vital['measure'] | 'bp'

  private carryReading(lower: string, out: Extraction) {
    const pending = this.pendingMeasure
    this.pendingMeasure = undefined
    if (!out.vitals.length && pending) {
      const lead = String.raw`^(?:it's|it is|that's|that is|it was|so|okay|ok|right)?[,\s]*`
      if (pending === 'bp') {
        const m = lower.match(new RegExp(lead + String.raw`(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})\b`))
        if (m) out.vitals.push({ measure: 'bp_sys', value: +m[1], shown: `${m[1]}/${m[2]}` }, { measure: 'bp_dia', value: +m[2], shown: `${m[1]}/${m[2]}` })
      } else {
        const m = lower.match(new RegExp(lead + N + String.raw`\b`))
        const v = m ? num(m[1]) : NaN
        const [lo, hi] = RANGE[pending]
        if (Number.isFinite(v) && v >= lo && v <= hi) out.vitals.push({ measure: pending, value: v, shown: String(v) })
      }
    }
    if (!out.vitals.length) this.pendingMeasure = MEASURE_WORDS.find(([re]) => re.test(lower))?.[1]
  }

  /** The doctor asked for a name and this is the next patient line. */
  get answeringName() {
    return this.nameAsked
  }

  run(text: string, speaker: Speaker): Extraction {
    const out: Extraction = {
      tags: [], negated: [], resolved: [], drugs: [], taken: [], stopped: [], noncurrentDrugs: [], negatedDrugs: [], answeredNo: [], classRefs: [], started: undefined,
      allergies: [], negatedAllergies: [], noKnownAllergies: false, vitals: [], bullets: [], plans: [], orders: [], cancelledOrders: [], obs: [],
      cancelledFollowup: false, prescribing: false, prescribedDrugs: [], cancelledDrugs: [], question: false, askedName: false, correction: false,
    }
    const lower = text.toLowerCase().replace(/[’']/g, "'")
    out.correction = CORRECTION.test(lower)
    const named = findDrugs(lower)
    out.vitals = readVitals(lower)
    this.carryReading(lower, out)
    out.obs = obsOf(out.vitals)

    if (speaker === 'doctor') {
      out.drugs = named
      this.doctor(lower, out)
      return out
    }
    this.nameAsked = false

    // ---- allergies: said, denied, answered, or none known
    const hits = allergyHits(lower)
    const finalAllergy = new Map<string, AllergyHit>()
    for (const h of hits) finalAllergy.set(h.allergen, h)
    const bare = lower.trim().replace(/[.!?]+$/, '').replace(/^(?:yes|yeah)[, ]+/, '').replace(/^(?:the|just)\s+/, '')
    if (this.lastQuestionAllergy) {
      const known = AGENT_BY_NAME.get(bare) ?? AGENT_BY_NAME.get(bare.replace(/s$/, ''))
      const term = !known && /^[a-z0-9]+(?:[ -][a-z0-9]+){0,2}$/.test(bare) && !/\b(?:i|im|am|not|yes|no|none|nope|maybe|think|know|allergic|sure|nothing)\b/.test(bare) ? agentFor(bare) : undefined
      const answer = known ?? term
      // "Any allergies?" — "Penicillin." names the allergy, not a medicine they take
      if (answer && !finalAllergy.has(answer.allergen)) finalAllergy.set(answer.allergen, { ...answer, at: 0, polarity: 'positive', span: [0, lower.length] })
      if (answer) hits.push({ ...answer, at: 0, polarity: 'positive', span: [0, lower.length] })
      if (this.lastQuestionAllergens.length === 1) {
        const a = this.lastQuestionAllergens[0]
        if (/^(?:yes|yeah|yep|i am|i do)$/.test(bare)) finalAllergy.set(a.allergen, { ...a, at: 0, polarity: 'positive', span: [0, 0] })
        if (/^(?:no|nope|i'm not|i am not|not that i know of)$/.test(bare)) finalAllergy.set(a.allergen, { ...a, at: 0, polarity: 'negative', span: [0, 0] })
      }
    }
    for (const h of finalAllergy.values()) (h.polarity === 'positive' ? out.allergies : out.negatedAllergies).push({ allergen: h.allergen, shown: h.shown })
    const bareNoKnown = this.lastQuestionAllergy && !this.lastQuestionAllergens.length && /^(?:no|nope|none|nil|not that i know of|no,? not that i know of|none that i know of)$/.test(bare)
    if ((bareNoKnown || clauses(text).some(noKnownAllergiesStatement)) && !out.allergies.length) {
      out.noKnownAllergies = true
      out.bullets.push('No known allergies')
    }
    const allergySpans = hits.map(h => h.span)

    // ---- medicines: taken, asked about, stopped, past, never, someone else's, or an allergy
    for (const d of named) {
      const use = useOf(lower, d, allergySpans) ?? 'current'
      if (finalAllergy.has(drugAllergy(d).allergen) && use !== 'current') continue
      if (use === 'current') {
        out.drugs.push(d)
        out.taken.push(d)
      } else if (use === 'asking') {
        // a question, not a medicine they're on: the doctor answers it, nothing is flagged
        out.bullets.push(short(`Asks about ${d.label.toLowerCase()}`))
      } else if (use === 'stopped' || use === 'past' || use === 'never') {
        out.noncurrentDrugs.push(d)
        out.negatedDrugs.push(d)
        if (use === 'stopped') out.stopped.push(d)
      }
    }
    // "Are you taking ibuprofen?" — "Yes, sometimes." The answer carries the medicine.
    if (!named.length && this.lastQuestionDrugs.length === 1 && !this.lastQuestionAllergy) {
      const d = this.lastQuestionDrugs[0]
      const t = lower.trim()
      const yes = /^(yes|yeah|yep|sometimes|occasionally|often|daily|every day|i do|only when\b|now and then|a bit)/.test(t) || /\b(?:took|take|taken|use|using|taking)\s+(?:some|it|them)\b/.test(t) || /\b(?:was|been)\s+taking\s+(?:it|them)\b/.test(t)
      const no = /^(no|nope|never)\b/.test(t) || /\b(?:don't|do not|never|stopped|avoid|no longer)\b/.test(t) || /\b(?:haven't|hasn't|hadn't|wasn't|weren't|didn't)\b/.test(t) || /\b(?:am|was|were|have|had|did)\s+not\b/.test(t)
      if (yes && !no) {
        out.drugs.push(d)
        out.taken.push(d)
      } else if (no) {
        out.noncurrentDrugs.push(d)
        out.negatedDrugs.push(d)
        if (/^(no|nope|never)\W*$/.test(t)) out.answeredNo.push(d)
        if (/\bstopped\b/.test(t)) out.stopped.push(d)
      }
    }
    for (const p of CLASS_PHRASES) {
      const m = p.re.exec(lower)
      if (!m) continue
      if (/\b(stopped|stop taking|ran out of|run out of|haven't been taking|not been taking|gave up|came off|quit|missed|forgot)\b[^.,]*$/.test(lower.slice(Math.max(0, m.index - 40), m.index))) out.classRefs.push(...p.classes.map(c => `stopped:${c}`))
      else out.classRefs.push(...p.classes)
    }
    if (/\b(since|after|when) (i |i've |i have )?(start\w*|began|went on|was put on|switched to|changed to)\b|\b(since|after) (the|my|that) new\b|\bnew (tablets?|pills?|medicine|medication)\b/.test(lower)) {
      out.started = { drugs: out.taken, classes: out.classRefs.filter(c => !c.startsWith('stopped:')) }
    }
    // "it made my lips swell up" describes the old reaction, not today's symptom
    const pastReaction = hits.length > 0

    // ---- symptoms
    for (const clause of clauses(text)) {
      const pos: string[] = []
      const gone: string[] = []
      const unsure = uncertainSymptom(clause)
      for (const { tag, re } of TAGS) {
        const m = clause.match(re)
        if (!m) continue
        const before = clause.slice(0, m.index ?? 0)
        const after = clause.slice((m.index ?? 0) + m[0].length)
        if (thirdPartySymptom(before)) continue
        // "I might be pregnant" still matters before prescribing; other uncertainty is not a symptom
        if (unsure && tag !== 'pregnant') continue
        const used = /\bused\s+to\s+(?:get|have|had)\s*$/.test(before) || /\bused\s+to\s+(?:happen|occur)\b/.test(after)
        if (NEGATION.test(before) || used) out.negated.push(tag)
        else {
          pos.push(tag)
          if (GONE.test(after) && !NOT_GONE.test(after)) gone.push(tag)
        }
      }
      const drop = (t: string) => {
        const i = pos.indexOf(t)
        if (i >= 0) pos.splice(i, 1)
      }
      // "My breathing is fine"
      if (/\bbreath(ing)?\b[^.]*\b(fine|ok|okay|normal|good)\b/.test(clause)) {
        out.negated.push('breathless')
        drop('breathless')
      }
      // A bare "No, ..." answers the doctor's last question; a bare "Yes" confirms it.
      if (/^(no|nope|not really|never|none)\b/.test(clause) && this.lastQuestionTags.length) {
        for (const t of this.lastQuestionTags) if (!pos.includes(t)) out.negated.push(t)
        // "it stays in the middle of my chest" restates the symptom, not a new one
        if (pos.includes('chest_pain') && !/\b(pain|tight)/.test(clause)) drop('chest_pain')
      }
      const affirmed = /^(yes|yeah|yep|i do|it does|they do|a bit|a little|sometimes|definitely)\b/.test(clause) ? this.lastQuestionTags.filter(t => !pos.includes(t)) : []
      // exertion words only count with a symptom nearby or "worse"/"when"
      if (pos.includes('exertional') && !/\b(worse|when|after|during|on the|climb)\b/.test(clause)) drop('exertional')
      // radiation needs a pain word or "spread"/"go", and is not jaw pain on chewing
      if (pos.includes('radiation_arm_jaw') && (!/\b(pain|spread\w*|goes?|going|went|into|down|ache)\b/.test(clause) || pos.includes('jaw_claudication') || pos.includes('one_sided_weakness'))) drop('radiation_arm_jaw')
      if (pos.includes('coughing_blood')) drop('vomiting_blood')
      if (pos.includes('vomiting_blood')) drop('vomiting')
      if (pos.includes('big_toe')) drop('joint_pain')
      if (pos.includes('yellow_vision') || pos.includes('aura')) drop('vision_change')
      if (pos.includes('shaky') && pos.includes('tremor') && !/\bhands?\b/.test(clause)) drop('tremor')
      if (pos.includes('lip_swelling')) drop('leg_swelling')
      if (pos.includes('dark_urine') || pos.includes('blood_urine')) drop('frequency')
      if (pos.includes('rlq_pain') && !pos.includes('abdominal_pain') && /\b(pain|ache|hurts)\b/.test(clause)) pos.push('abdominal_pain')
      if (pos.includes('on_standing') && !pos.some(t => t === 'dizziness' || t === 'faint')) drop('on_standing')
      pos.push(...affirmed)
      if (pastReaction) for (const t of ['lip_swelling', 'rash']) drop(t)
      out.tags.push(...pos)
      out.resolved.push(...gone.filter(t => pos.includes(t)))
      out.bullets.push(...this.bulletsFor(clause, pos, gone, unsure))
    }

    for (const d of out.taken) {
      const took = /\b(took|taken|been taking|was taking|i take|i'm taking|i am taking|using|used|i'm on|i am on|been on|started|on it)\b/.test(lower)
      if (!took) continue
      const when = lower.match(/\b(this week|today|yesterday|last night|this morning|every day|daily)\b/)
      const verb = /\bstarted\b/.test(lower) ? 'Started' : /\b(took|taken|used)\b/.test(lower) ? 'Took' : 'Takes'
      out.bullets.push(short(`${verb} ${d.label.toLowerCase()}${when ? ' ' + when[1] : ''}`))
    }
    for (const d of out.noncurrentDrugs) out.bullets.push(short(`Not taking ${d.label.toLowerCase()}`))
    for (const a of out.allergies) out.bullets.push(short(`${cap(a.shown)} allergy`))
    for (const t of out.negated) {
      if (t === 'radiation_arm_jaw') out.bullets.push('No spread to arm or jaw')
      else if (t === 'breathless') out.bullets.push('Breathing fine')
      else if (t === 'chest_pain' && this.lastQuestionTags.includes('chest_pain')) out.bullets.push('No chest pain')
      else if (t === 'fever' && this.lastQuestionTags.includes('fever')) out.bullets.push('No fever')
    }
    if (!out.tags.some(t => SYMPTOM_TAGS.has(t))) {
      const d = duration(lower) ?? lower.match(/\b(?:more like|about|nearly|almost|over|it's been|its been|been)\s+(?:a\s+)?(\w+)\s+(days?|weeks?|months?)\b/)?.slice(1).join(' ')
      const norm = d && !/^\d|^(a|one|two|three|four|five|six|seven|eight|nine|ten|couple)\b/.test(d) ? undefined : d
      if (norm && /\b(actually|more like|sorry|no wait|wait|correction|i mean|it's been|its been|been going on)\b/.test(lower)) {
        const m = norm.match(/^(\w+)\s+(\w+)/)
        if (m) {
          const n = NUMBERS[m[1]] ?? m[1]
          const unit = m[2].replace(/s$/, '')
          if (/^\d+$/.test(n)) out.revise = { duration: `${n} ${unit}${n === '1' ? '' : 's'}` }
        }
      }
    }
    out.resolved = [...new Set(out.resolved)]
    out.bullets = out.bullets.filter(b => !out.resolved.some(t => lineIsAbout(t, b)))
    out.tags = [...new Set(out.tags)].filter(t => !out.resolved.includes(t))
    out.negated = [...new Set([...out.negated, ...out.resolved])].filter(t => !out.tags.includes(t))
    out.bullets = [...new Set(out.bullets)]
    this.lastQuestionTags = []
    this.lastQuestionDrugs = []
    this.lastQuestionAllergy = false
    this.lastQuestionAllergens = []
    return out
  }

  private bulletsFor(clause: string, tags: string[], gone: string[], unsure: boolean): string[] {
    const b: string[] = []
    const when = (t?: string) => {
      const d = duration(clause) ?? timeContext(clause)
      return d ? ' · ' + d : t && gone.includes(t) ? ' · gone now' : ''
    }
    if (tags.includes('chest_pain')) {
      const word = clause.match(/\b(tightness|tight|pain|pressure|heaviness|discomfort|ache)\b/)?.[1] ?? 'pain'
      const w = word === 'tight' ? 'tightness' : word
      b.push(short(`Chest ${w}${when('chest_pain')}`))
    }
    if (tags.includes('exertional')) {
      if (/\bstairs\b/.test(clause)) b.push('Worse on stairs')
      else if (/\bwalk/.test(clause)) b.push('Worse when walking')
      else if (/\buphill\b/.test(clause)) b.push('Worse uphill')
      else b.push('Worse with exertion')
    }
    if (tags.includes('rest_relief')) b.push('Eases with rest')
    if (tags.includes('radiation_arm_jaw')) b.push('Spreads to arm or jaw')
    if (tags.includes('headache') && tags.includes('sudden_severe')) b.push(short(`Sudden, severe headache${gone.includes('headache') || gone.includes('sudden_severe') ? ' · gone now' : ''}`))
    for (const t of tags) {
      if (t === 'chest_pain' || t === 'exertional' || t === 'rest_relief' || t === 'radiation_arm_jaw' || t === 'sudden_severe' || t === 'on_standing' || t === 'rlq_pain') continue
      if (t === 'headache' && tags.includes('sudden_severe')) continue
      if (t === 'cough' && (tags.includes('night_cough') || tags.includes('coughing_blood'))) continue
      if (t === 'abdominal_pain' && tags.includes('rlq_pain')) {
        b.push(short(`Pain lower right tummy${when(t)}`))
        continue
      }
      if (t === 'one_leg' || CONDITION_TAGS.has(t) && t !== 'pregnant' && t !== 'trying') continue
      let label = LABEL[t]
      if (!label) continue
      if (t === 'dizziness' && tags.includes('on_standing')) label = 'Dizzy on standing'
      if (t === 'leg_swelling') label = tags.includes('one_leg') ? 'One leg swollen' : /\bankles\b|\bboth\b|\bfeet\b|\blegs\b/.test(clause) ? 'Swollen ankles' : 'Swollen leg'
      if (t === 'faint' && /\b(?:nearly|almost|close to|feel(?:s|ing)? like)\b/.test(clause)) label = 'Nearly fainted'
      if (t === 'pregnant' && unsure) label = 'Possibly pregnant'
      b.push(short(SYMPTOM_TAGS.has(t) ? `${label}${when(t)}` : label))
    }
    return b
  }

  private doctor(lower: string, out: Extraction) {
    out.question = lower.includes('?') || /^(does|do|is|are|any|have|has|did|can|could|how|when|where|what|which)\b/.test(lower)
    out.askedName = /\b(your|the patient's) (full )?name\b|\bdate of birth\b|\bwho (do )?we have\b/.test(lower) && out.question
    this.nameAsked = out.askedName
    if (out.question) {
      this.lastQuestionDrugs = out.drugs
      this.lastQuestionAllergy = /\ballerg/.test(lower)
      this.lastQuestionAllergens = []
      if (this.lastQuestionAllergy) {
        const seen = new Set<string>()
        for (const m of lower.matchAll(AGENT_RE)) {
          const a = AGENT_BY_NAME.get(m[1]) ?? AGENT_BY_NAME.get(m[1].replace(/s$/, ''))
          if (a && !seen.has(a.allergen)) seen.add(a.allergen) && this.lastQuestionAllergens.push(a)
        }
        // "Are you allergic to latex?"
        const other = lower.match(/\ballergic to\s+(?:(?:a|an|the|any)\s+)?([a-z][a-z -]{1,30}?)\s*(?:\?|$|,|\bor\b)/)?.[1]
        if (!this.lastQuestionAllergens.length && other) {
          const a = agentFor(other)
          if (a) this.lastQuestionAllergens.push(a)
        }
      }
      const q: string[] = []
      const ask = (re: RegExp, tag: string) => re.test(lower) && q.push(tag)
      ask(/\b(arm|jaw|spread|radiat)/, 'radiation_arm_jaw')
      if (/\bchew/.test(lower)) {
        q.splice(q.indexOf('radiation_arm_jaw'), 1)
        q.push('jaw_claudication')
      }
      ask(/\bbreath/, 'breathless')
      ask(/\bsweat/, 'sweating')
      ask(/\bfever|temperature\b|\bhot and cold\b|\bshiver/, 'fever')
      ask(/\bpregnan/, 'pregnant')
      ask(/\bcough/, 'cough')
      ask(/\bdizz|light-?headed/, 'dizziness')
      ask(/\b(feel(ing)? sick|nause)/, 'nausea')
      ask(/\bvomit|\bbeen sick\b/, 'vomiting')
      ask(/\bburn\w*\b[^?]*\b(pee|wee|urin|water)/, 'dysuria')
      ask(/\brash\b/, 'rash')
      ask(/\bneck\b/, 'neck_stiffness')
      ask(/\blight\b[^?]*\b(eyes|bother|hurt)/, 'light_sensitivity')
      ask(/\b(vision|eyesight|seeing)\b/, 'vision_change')
      ask(/\bscalp|brush(ing)? your hair/, 'scalp_tender')
      ask(/\b(mood|feeling (low|down))\b/, 'low_mood')
      ask(/\bsleep/, 'insomnia')
      ask(/\bthirst/, 'thirst')
      ask(/\b(urine|pee|wee)\b[^?]*\bdark/, 'dark_urine')
      ask(/\bmuscle/, 'muscle_pain')
      ask(/\bblack\b[^?]*\b(stool|poo)/, 'black_stool')
      ask(/\bchest pain\b/, 'chest_pain')
      ask(/\b(swollen|swelling)\b[^?]*\b(ankle|leg)/, 'leg_swelling')
      ask(/\b(lips?|tongue|face)\b[^?]*\bswell/, 'lip_swelling')
      ask(/\bwheez/, 'wheeze')
      ask(/\b(face|droop)\b|\bspeech\b|\bslur/, 'facial_droop')
      ask(/\bbruis|\bbleed/, 'bruising')
      ask(/\b(tired|energy)\b/, 'fatigue')
      ask(/\btremor|\bshak/, 'tremor')
      ask(/\bdiarrh/, 'diarrhoea')
      ask(/\b(sputum|phlegm)\b|\bcough\w*\b[^?]*\bblood\b|\bblood\b(?![^?]*\b(stool|poo|urine|pee|wee|pressure|test|sugar)\b)/, 'coughing_blood')
      ask(/\bweight\s*loss\b|\blost\s+(any\s+)?weight\b|\blosing weight\b/, 'weight_loss')
      this.lastQuestionTags = q
    }
    const order = (re: RegExp, name: string) => {
      const s = orderState(lower, re)
      if (s === 'ordered' && !out.orders.includes(name)) out.orders.push(name)
      if (s === 'cancelled' && !out.cancelledOrders.includes(name)) out.cancelledOrders.push(name)
    }
    order(/\becg\b|\belectrocardiogram\b/, 'ECG')
    order(/\b(full |complete )?blood count\b|\bfbc\b|\bcbc\b/, 'CBC')
    order(/\bblood tests?\b|\bbloods\b/, 'Blood tests')
    order(/\bx-?ray\b/, 'X-ray')
    order(/\burine (dip|dipstick|sample|test)\b|\bdip (the|your) urine\b/, 'Urine dip')
    order(/\bck\b|\bcreatine kinase\b/, 'CK')
    if (/\binr\b[^.]*\b(check|test|today|tomorrow)\b|\b(check|test) (your |the )?inr\b/.test(lower)) order(/\binr\b/, 'INR')
    order(/\bthyroid (test|function|bloods?)\b|\btfts?\b/, 'Thyroid test')
    order(/\bhba1c\b/, 'HbA1c')
    order(/\bd-?dimer\b/, 'D-dimer')
    order(/\besr\b|\bcrp\b/, 'ESR and CRP')
    order(/\bpeak flow\b/, 'Peak flow')
    order(/\b(lithium|digoxin) level\b/, lower.includes('lithium level') ? 'Lithium level' : 'Digoxin level')
    if (/\bglucose\b[^.]*\b(check|test|now)\b|\b(check|test) (your |the )?(sugar|glucose)\b/.test(lower)) order(/\bglucose\b|\bsugar\b/, 'Glucose')

    // the plan: the nearest instruction before each medicine decides it, with dose, frequency and course
    const plans: { at: number; plan: string }[] = []
    for (const d of out.drugs) {
      const label = d.label.toLowerCase()
      const ms = mentionsOf(lower, d)
      let plan: string | undefined
      let at = ms[0]?.at ?? 0
      for (const m of ms) {
        const g = governing(lower, m.at, m.end)
        const after = lower.slice(m.end, m.end + 72)
        const prn = /\bif (you need|needed|required|necessary)\b|\bas needed\b|\bwhen (you need|needed|required)\b/.test(lower)
        const dose = dosageAfter(after)
        const target = dosageAfter(after, true)
        const medicine = `${label}${dose ? ` ${dose}` : ''}`
        let p: string | undefined
        if (g) {
          if (g.negated) {
            if (g.verb === 'stop') p = `Continue ${medicine}`
            else if (g.verb === 'start' && /\b(?:don't|do not)\s+(?:take|use)\b/.test(lower.slice(Math.max(0, m.at - 60), m.at))) p = `Stop ${label}`
            else if (g.verb === 'start' || g.verb === 'avoid') p = `Avoid ${label}`
            else if (g.verb === 'prescribe') out.cancelledDrugs.push(d)
          } else if (g.verb === 'continue') p = `Continue ${medicine}`
          else if (g.verb === 'pause') p = `Pause ${label}`
          else if (g.verb === 'stop') p = `Stop ${label}`
          else if (g.verb === 'avoid') p = `Avoid ${label}`
          else if (g.verb === 'increase') p = `Increase ${label}${target ? ` to ${target}` : ''}`
          else if (g.verb === 'reduce') p = `Reduce ${label}${target ? ` to ${target}` : ''}`
          else if (g.verb === 'switch') p = `Switch to ${medicine}`
          else p = prn ? `${d.label}${dose ? ` ${dose}` : ''} if needed` : `Start ${medicine}`
        } else if (new RegExp(`^\\w*\\s+(?:instead|if (?:you need|needed|required))\\b`).test(after) || /^\s*(?:is|are)\s+(?:fine|ok|okay|safe|better)\b[^.]*\bif (?:you need|needed)\b/.test(after)) {
          p = prn ? `${d.label}${dose ? ` ${dose}` : ''} if needed` : `Start ${medicine}`
        } else if (new RegExp(`\\b(?:avoid|never)\\b(?:(?!\\bbut\\b)[^.;!?])*$`).test(lower.slice(Math.max(0, m.at - 40), m.at))) p = `Avoid ${label}`
        if (p) {
          plan = p
          at = m.at
        }
      }
      if (plan) plans.push({ at, plan })
    }
    out.plans = [...new Set(plans.sort((a, b) => a.at - b.at).map(p => p.plan))]

    const back =
      lower.match(/\bcome back\b([^.]*)/) ??
      lower.match(/\bsee you\b([^.]*)/) ??
      lower.match(/\b(?:follow[- ]?up|review)\b[^.]*?\b(in (?:a |about )?\w+ (?:days?|weeks?|months?)|next week|tomorrow|on \w+day)\b/) ??
      // "our next consultation on the 4th of December", "book the next appointment for December 4th"
      lower.match(/\bnext (?:consultation|appointment|visit|review|check-?up)\b([^.]*)/) ??
      lower.match(/\b(?:book|schedule|arrange)\b[^.]*?\b(?:follow[- ]?up|appointment|consultation|visit|review)\b([^.]*)/) ??
      // "let's meet up on the 10th of December at 3pm", "shall we meet again next Friday"
      lower.match(/\b(?:let's|lets|let us|shall we|we'll|we will|we can)\s+(?:meet|catch up|see each other)\b([^.]*)/)
    const cancel = followupCancellation(lower)
    if (back && (cancel === undefined || (back.index ?? 0) > cancel)) out.followup = parseFollowup(back[1])
    if (cancel !== undefined && (!back || cancel > (back.index ?? 0))) out.cancelledFollowup = true
    out.prescribing = [...lower.matchAll(/\b(?:prescrib\w*|i'll give you|i will give you|start you on|put you on|course of|i'd like you to (?:take|start))\b/g)].some(m => !negatedPrefix(lower.slice(0, m.index ?? 0)))
    out.prescribedDrugs = out.drugs.filter(d => out.plans.some(p => /^(Start|Switch to) /.test(p) && planKey(p) === d.label.toLowerCase()) || out.plans.includes(`${d.label} if needed`))
  }
}

/** The medicine a plan line is about, without its dose, frequency or course: "Start amlodipine 5 mg once daily" → "amlodipine". */
export function planKey(plan: string): string {
  return plan
    .replace(/^(?:Start|Stop|Pause|Avoid|Continue|Increase|Reduce|Switch to)\s+/i, '')
    .replace(/\s+if needed$/i, '')
    .replace(/\s+(?:to\s+)?\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b.*$/i, '')
    .replace(/\s+(?:once daily|twice daily|three times daily|four times daily|every morning|every night|at night|at bedtime|every \d+ hours)\b.*$/i, '')
    .replace(/\s+for\s+\w+\s+(?:days?|weeks?|months?)$/i, '')
    .toLowerCase()
}

/** What a plan line does: start, stop, pause, avoid, continue, increase, reduce, switch, or prn. */
export function planAction(plan: string): string {
  if (/\s+if needed$/i.test(plan)) return 'prn'
  if (/^switch to\b/i.test(plan)) return 'switch'
  return plan.split(' ')[0].toLowerCase()
}

export { allergyClasses }
