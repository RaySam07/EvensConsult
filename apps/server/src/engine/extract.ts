// Rule-based extraction: what was said → symptom tags, medicines, bullets, plans.
// Deterministic and offline. Claude can replace or enrich it, but the safety
// engine only ever trusts these structured facts, never free model text.
import { allergyClasses, drugById, drugs, type Drug } from './rules-data'

export type Speaker = 'doctor' | 'patient'

export interface Extraction {
  tags: string[]
  negated: string[]
  drugs: Drug[]
  negatedDrugs: Drug[]
  noncurrentDrugs: Drug[]
  bullets: string[]
  plans: string[]
  orders: string[]
  cancelledOrders: string[]
  obs: string[]
  followup?: string
  cancelledFollowup: boolean
  prescribing: boolean
  prescribedDrugs: Drug[]
  cancelledDrugs: Drug[]
  allergies: string[]
  negatedAllergies: string[]
  /** Explicit patient statement that they have no known allergies. */
  noKnownAllergies: boolean
  question: boolean
  /** "Actually it's been more like a week": a new duration for the last symptom, not a new symptom. */
  revise?: { duration: string }
}

export const SYMPTOM_TAGS = new Set([
  'chest_pain', 'breathless', 'headache', 'fever', 'cough', 'dizziness', 'faint', 'palpitations',
  'nausea', 'sweating', 'leg_swelling', 'calf_pain', 'black_stool', 'blood_stool', 'vomiting_blood',
  'neck_stiffness', 'self_harm', 'abdominal_pain', 'rash', 'sore_throat', 'vomiting', 'diarrhoea', 'weight_loss', 'coughing_blood',
])

const TAGS: { tag: string; re: RegExp }[] = [
  { tag: 'chest_pain', re: /\bchest\b[^.]*\b(pain|tight\w*|pressure|heav\w*|discomfort|ache|hurts?|sore)\b|\b(pain|tight\w*|pressure|heaviness|discomfort|ache|hurts?|sore)\b[^.]*\bchest\b/ },
  { tag: 'exertional', re: /\b(stairs|climb\w*|walk\w*|exercis\w*|exert\w*|uphill|running|gym|effort)\b/ },
  { tag: 'rest_relief', re: /\b(rest\w*|sit down|sitting)\b[^.]*\b(eases?|better|goes away|settles?|improves?|stops)\b|\b(eases?|settles?|improves?)\b[^.]*\brest/ },
  { tag: 'radiation_arm_jaw', re: /\b(arm|jaw|shoulder)\b/ },
  { tag: 'sweating', re: /\bsweat\w*|\bclammy\b/ },
  { tag: 'breathless', re: /\bshort(ness)? of breath\b|\bbreathless\w*|\bout of breath\b|\b(?:cannot|can't|can hardly)\s+breathe\b|\bstruggling\s+to\s+breathe\b|\b(?:difficulty|trouble)\s+breathing\b|\bbreath(ing)?\b[^.]*\b(hard|difficult|bad|worse)\b/ },
  { tag: 'headache', re: /\bheadaches?\b|\bhead (hurts|pain|is killing me)\b/ },
  { tag: 'sudden_severe', re: /\bworst headache\b|\bthunderclap\b|\bsudden\w*\b[^.]*\b(severe|bad|worst)\b|\blike being hit\b/ },
  { tag: 'fever', re: /\bfevers?\b|\bfeverish\b|\bhigh temp(?:erature)?\b|\btemperature\b/ },
  { tag: 'neck_stiffness', re: /\bstiff neck\b|\bneck\b[^.]*\bstiff\b/ },
  { tag: 'cough', re: /\bcough\w*\b/ },
  { tag: 'dizziness', re: /\bdizz\w*|\blight-?headed\b/ },
  { tag: 'faint', re: /\bfaint\w*|\bpassed out\b|\bblacked out\b|\bcollaps\w*/ },
  { tag: 'palpitations', re: /\bpalpitations?\b|\bheart (is )?racing\b|\bpounding heart\b/ },
  { tag: 'nausea', re: /\bnause\w*|\bfeel(ing)? sick\b/ },
  { tag: 'leg_swelling', re: /\b(leg|ankle|calf)\b[^.]*\bswoll?\w*|\bswollen (leg|ankle|calf)\b/ },
  { tag: 'calf_pain', re: /\bcalf\b[^.]*\b(pain|hurts|sore|tender)\b/ },
  { tag: 'one_leg', re: /\b(one|left|right) (leg|calf|ankle)\b/ },
  { tag: 'black_stool', re: /\b(black|tarry) (stools?|poo\w*)\b|\bstools?\s+(?:are|were|is|was|have turned|turned|became|look)\s+black\b/ },
  { tag: 'blood_stool', re: /\bblood\b[^.]*\b(stools?|poo\w*|toilet)\b/ },
  { tag: 'vomiting_blood', re: /\b(vomit\w*|threw up|been sick)\b[^.]*\bblood\b/ },
  { tag: 'self_harm', re: /\bkill myself\b|\bend (it all|my life)\b|\bsuicid\w*|\bhurt myself\b|\bself[- ]harm\b/ },
  { tag: 'abdominal_pain', re: /\b(stomach|tummy|abdomen|abdominal)\b[^.]*\b(pain|ache|hurts)\b/ },
  { tag: 'rash', re: /\brash\b/ },
  { tag: 'sore_throat', re: /\bsore throat\b|\bthroat\b[^.]*\b(?:sore|hurts|pain)\b/ },
  { tag: 'vomiting', re: /\bvomit(?:ing|ed|s)?\b|\b(?:throwing|threw)\s+up\b/ },
  { tag: 'diarrhoea', re: /\bdiarrh(?:oe|ea)a\b|\bloose stools?\b/ },
  { tag: 'weight_loss', re: /\bweight loss\b|\b(?:lost|losing|loss of)\s+(?:\d+\s*(?:kg|kilos?)\s+(?:of\s+)?)?weight\b/ },
  { tag: 'coughing_blood', re: /\bcough\w*\s+up\s+blood\b|\bcoughing blood\b|\bblood\s+in\s+(?:sputum|phlegm)\b/ },
]

const LABEL: Record<string, string> = {
  breathless: 'Short of breath', headache: 'Headache', fever: 'Fever', cough: 'Cough', dizziness: 'Dizzy spells',
  faint: 'Fainted', palpitations: 'Palpitations', nausea: 'Feels sick', sweating: 'Sweating', leg_swelling: 'Swollen leg',
  calf_pain: 'Calf pain', black_stool: 'Black stools', blood_stool: 'Blood in stool', vomiting_blood: 'Vomited blood',
  neck_stiffness: 'Stiff neck', self_harm: 'Mentions self-harm', abdominal_pain: 'Stomach pain', rash: 'Rash',
  sore_throat: 'Sore throat', vomiting: 'Vomiting', diarrhoea: 'Diarrhoea', weight_loss: 'Weight loss', coughing_blood: 'Coughed blood',
}

/** Which symptom a lens line is about, so codes carry the right words. */
export function lineIsAbout(tag: string, line: string): boolean {
  if (tag === 'chest_pain') return /^Chest\b/.test(line)
  if (tag === 'headache') return /headache/i.test(line)
  const label = LABEL[tag]
  return !!label && line.startsWith(label)
}

const NEGATION = /\b(no|not|never|don't|doesn't|didn't|haven't|hasn't|isn't|wasn't|nothing|none|without|deny|denies|denied|free of)\b/
const NUMBERS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', couple: '2', a: '1',
}
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function short(s: string, max = 34) {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…'
}

function timeContext(text: string): string | undefined {
  const ago = text.match(/\b(\w+)\s+(days?|weeks?|months?|hours?)\s+ago\b/)
  if (ago) {
    const n = NUMBERS[ago[1]] ?? ago[1]
    const unit = ago[2].replace(/s$/, '')
    if (/^\d+$/.test(n)) return `${n} ${unit}${n === '1' ? '' : 's'} ago`
  }
  return text.match(/\b(yesterday|last night|last week|this morning|this afternoon|this evening|today|tonight)\b/)?.[1]
}

function duration(text: string): string | undefined {
  const m = text.match(/\b(?:for|since|past|last)\s+(?:about\s+|around\s+|almost\s+|nearly\s+)?(?:a\s+)?(\w+)\s+(day|days|week|weeks|month|months|hour|hours)\b/)
  if (!m) return
  const n = NUMBERS[m[1]] ?? (/^\d+$/.test(m[1]) ? m[1] : undefined)
  if (!n) return
  const unit = m[2].replace(/s$/, '')
  return `${n} ${unit}${n === '1' ? '' : 's'}`
}

export function findDrugs(text: string): Drug[] {
  const found: Drug[] = []
  for (const d of drugs) {
    if (d.names.some(n => new RegExp(`\\b${n.replace(/[-]/g, '[- ]?')}\\b`).test(text))) found.push(d)
  }
  return found
}

function negatedPrescriptionPrefix(prefix: string): boolean {
  return /\b(?:won't|will not|not going to|do not|don't|never|avoid|rather than|instead of)\b[^.?!,;]*$/.test(prefix.slice(-42))
}

/** Which mentioned medicine is actually being prescribed, so " prescribe paracetamol rather than ibuprofen" does not expose the patient to both. */
function prescribedMention(lower: string, d: Drug): boolean {
  for (const name of d.names) {
    const re = new RegExp(`\\b${name.replace(/[-]/g, '[- ]?')}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      const at = match.index ?? 0
      const before = lower.slice(Math.max(0, at - 90), at)
      const clause = before.split(/[.?!,;]/).pop() ?? before
      const verbs = [...clause.matchAll(/\b(?:prescrib\w*|give you|start you on|put you on)\b/g)]
      const verb = verbs.at(-1)
      if (!verb) continue
      if (negatedPrescriptionPrefix(clause.slice(0, verb.index ?? 0))) continue
      const between = clause.slice((verb.index ?? 0) + verb[0].length)
      if (/\b(?:not|don't|do not|never|avoid|rather than|instead of|or)\b/.test(between)) continue
      return true
    }
  }
  return false
}

/** A negated prescribing phrase cancels an earlier start plan rather than creating exposure. */
function negatedPrescribedMention(lower: string, d: Drug): boolean {
  for (const name of d.names) {
    const re = new RegExp(`\\b${name.replace(/[-]/g, '[- ]?')}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      const before = lower.slice(Math.max(0, (match.index ?? 0) - 90), match.index ?? 0)
      const clause = before.split(/[.?!,;]/).pop() ?? before
      const verbs = [...clause.matchAll(/\b(?:prescrib\w*|give you|start you on|put you on)\b/g)]
      const verb = verbs.at(-1)
      if (!verb) continue
      if (!negatedPrescriptionPrefix(clause.slice(0, verb.index ?? 0))) continue
      const between = clause.slice((verb.index ?? 0) + verb[0].length)
      if (/\b(?:not|rather than|instead of|or)\b/.test(between)) continue
      return true
    }
  }
  return false
}

/** Whether an instruction verb in the same clause genuinely governs this medicine mention. */
function instructionApplies(lower: string, d: Drug, verbRe: RegExp): boolean {
  for (const name of d.names) {
    const re = new RegExp(`\\b${name.replace(/[-]/g, '[- ]?')}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      const before = lower.slice(0, match.index ?? 0)
      const clause = before.split(/[.?!,;]/).pop() ?? before
      const verbs = [...clause.matchAll(verbRe)]
      const verb = verbs.at(-1)
      if (!verb) continue
      if (negatedPrescriptionPrefix(clause.slice(0, verb.index ?? 0))) continue
      const between = clause.slice((verb.index ?? 0) + verb[0].length)
      if (/\b(?:not|rather than|instead of|or)\b/.test(between)) continue
      if (/\b(?:take|use|start|try|stop|continue|keep|increase|raise|decrease|reduce|lower)\b/.test(between)) continue
      return true
    }
  }
  return false
}

function frequencyLabel(raw: string): string {
  const f = raw.toLowerCase()
  if (f === 'once a day' || f === 'od') return 'once daily'
  if (f === 'twice a day' || f === 'bd') return 'twice daily'
  if (f === 'three times a day' || f === 'tds') return 'three times daily'
  if (f === 'four times a day' || f === 'qds') return 'four times daily'
  return f
}

/** Dose and frequency immediately attached to this medicine mention, without crossing into another clause. */
function dosageAfter(lower: string, d: Drug, requireTarget = false): string | undefined {
  for (const name of d.names) {
    const re = new RegExp(`\\b${name.replace(/[-]/g, '[- ]?')}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      const after = lower.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 72)
      const dosePattern = requireTarget ? /^[\s,]*to\s+(\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b)/ : /^[\s,]*(\d+(?:\.\d+)?\s*(?:mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b)/
      const dose = after.match(dosePattern)
      if (!dose && requireTarget) continue
      const doseText = dose ? dose[1].replace(/(\d)(mg|milligrams?|micrograms?|mcg|g|grams?|ml|units?)\b/i, '$1 $2').replace(/\s+/g, ' ') : ''
      const rest = dose ? after.slice(dose[0].length) : after
      const frequency = rest.match(/^[\s,]*(once daily|once a day|twice daily|twice a day|three times daily|three times a day|four times daily|four times a day|every morning|every night|at night|at bedtime|every \d+ hours|od|bd|tds|qds)\b/)
      if (!dose && !frequency) continue
      const afterFrequency = frequency ? rest.slice(frequency[0].length) : rest
      const duration = afterFrequency.match(/^[\s,]*for\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?|months?)\b/)
      return `${doseText}${frequency ? `${doseText ? ' ' : ''}${frequencyLabel(frequency[1])}` : ''}${duration ? `${doseText || frequency ? ' ' : ''}for ${duration[1]} ${duration[2]}` : ''}`
    }
  }
  return undefined
}

function escapeName(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[- ]?')
}

function allergyKey(d: Drug): string {
  return d.classes.includes('penicillin') ? 'penicillin' : d.id
}

function allergyLabel(key: string): string {
  if (key === 'penicillin') return 'Penicillin'
  return allergyClasses.find(c => c.key === key)?.label ?? drugById.get(key)?.label ?? cap(key)
}

const classAllergyAgents: Drug[] = allergyClasses.map(c => ({ id: c.key, label: c.label, names: c.names, classes: [c.key] }))
const allergyAgents = [...drugs, ...classAllergyAgents]

function mentionsDrug(lower: string, d: Drug): boolean {
  return d.names.some(name => new RegExp(`\\b${escapeName(name)}\\b`).test(lower))
}


const GENERIC_ALLERGY_TERMS = new Set(['allergy', 'allergies', 'drug', 'drugs', 'medicine', 'medicines', 'medication', 'medications', 'something', 'anything', 'nothing', 'things', 'stuff', 'it', 'them', 'yes', 'no', 'none', 'any', 'severe', 'bad', 'serious', 'unknown', 'known'])

function normalizeAllergyTerm(raw: string): string | undefined {
  const term = raw.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:a|an|the)\s+/, '')
  const words = term.split(' ').filter(Boolean).slice(0, 4)
  const normalized = words.join(' ')
  if (!normalized || GENERIC_ALLERGY_TERMS.has(normalized)) return
  if (words.every(w => GENERIC_ALLERGY_TERMS.has(w))) return
  return normalized
}

function knownAllergyKey(term: string): string | undefined {
  for (const d of allergyAgents) {
    if (d.id === term || d.label.toLowerCase() === term || d.names.some(name => name === term || term.includes(`${name} `) || term.includes(` ${name}`))) return allergyKey(d)
  }
}

function allergyTermMatches(lower: string): { term: string; index: number }[] {
  const out: { term: string; index: number }[] = []
  const objectRe = /\b(?:allergic(?:\s+reaction)?\s+to|allergy\s+to|reaction\s+to)\s+(?:(?:a|an|the)\s+)?([a-z][a-z0-9 -]{0,40}?)(?=\s+(?:and|but|because|since|which|that|when|if|so|it|they|i|we|he|she|as)\b|[,.!?;]|$)/g
  const namedRe = /\b([a-z][a-z0-9-]{0,30})\s+allergy\b/g
  for (const match of lower.matchAll(objectRe)) {
    const term = normalizeAllergyTerm(match[1] ?? '')
    if (term && !knownAllergyKey(term)) out.push({ term, index: match.index ?? 0 })
  }
  for (const match of lower.matchAll(namedRe)) {
    const term = normalizeAllergyTerm(match[1] ?? '')
    if (term && !knownAllergyKey(term)) out.push({ term, index: match.index ?? 0 })
  }
  return out.sort((a, b) => a.index - b.index)
}

function unknownAllergyPolarity(lower: string, index: number): 'positive' | 'negative' | undefined {
  const before = lower.slice(Math.max(0, index - 64), index)
  const clause = before.split(/[.?!,;]|\b(?:but|however|actually)\b/).pop() ?? before
  if (/^\s*(?:do|does|did|am|is|are|can|could|should|would)\b/.test(clause)) return
  if (/^\s*if\b|\b(?:not sure|unsure|uncertain|maybe|perhaps|might)\b/.test(clause)) return
  if (/\bfamily history\b/.test(clause)) return
  const thirdParty = /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|friend|uncle|aunt|grandmother|grandfather|family)|he|she)\s+(?:is|was|has|had)(?:\s+been)?(?:\s+a)?\s*$/.test(clause)
  if (thirdParty) return
  return /\b(?:no|not|denies|denied|without|never|didn't|don't|doesn't)\b/.test(clause) ? 'negative' : 'positive'
}

function unknownAllergyStates(lower: string): Map<string, 'positive' | 'negative'> {
  const states = new Map<string, 'positive' | 'negative'>()
  for (const mention of allergyTermMatches(lower)) {
    const polarity = unknownAllergyPolarity(lower, mention.index)
    if (polarity) states.set(mention.term, polarity)
  }
  return states
}

function bareUnknownAllergyAnswer(lower: string): string | undefined {
  const trimmed = lower.trim()
  if (!/^[a-z0-9]+(?:[ -][a-z0-9]+){0,2}\s*[.!?]?$/.test(trimmed)) return
  if (/\b(?:i|im|am|not|yes|no|none|maybe|think|know|allergic)\b/.test(trimmed)) return
  const term = normalizeAllergyTerm(trimmed)
  if (!term || knownAllergyKey(term)) return
  return term
}

const allergyReCache = new Map<string, RegExp>()
function allergyRe(d: Drug): RegExp {
  const cached = allergyReCache.get(d.id)
  if (cached) return cached
  const agent = `(?:${d.names.map(escapeName).join('|')})`
  const re = new RegExp(`\\b(?:allergic(?: reaction)? to|allergy to|reaction to)\\s+(?:(?:a|an|the)\\s+)?${agent}\\b|\\b${agent}\\s+allergy\\b|\\b(?:had|have|get|got|developed?)\\s+(?:a\\s+)?(?:rash|reaction)\\s+(?:to|with|from)\\s+(?:(?:a|an|the)\\s+)?${agent}\\b|\\b${agent}\\s+(?:gives?|gave|causes?|caused)\\s+me\\s+(?:a\\s+)?(?:rash|reaction)\\b|\\b${agent}\\s+(?:did not|didn't|does not|doesn't|do not|don't)\\s+(?:give|cause)\\s+me\\s+(?:a\\s+)?(?:rash|reaction)\\b|\\b(?:cannot|can't|could not)\\s+take\\s+${agent}\\b[^.!?]*\\b(?:rash|reaction|allergy)\\b`, 'g')
  allergyReCache.set(d.id, re)
  return re
}

function drugAllergyPolarity(lower: string, d: Drug): 'positive' | 'negative' | undefined {
  let polarity: 'positive' | 'negative' | undefined
  for (const match of lower.matchAll(allergyRe(d))) {
    const before = lower.slice(Math.max(0, (match.index ?? 0) - 48), match.index ?? 0)
    const clause = before.split(/[.?!,;]|\b(?:but|however|actually)\b/).pop() ?? before
    if (/^\s*(?:do|does|did|am|is|are|can|could|should|would)\b/.test(clause)) continue
    if (/^\s*if\b|\b(?:not sure|unsure|uncertain|maybe|perhaps|might)\b/.test(clause)) continue
    if (/\bfamily history\b/.test(clause)) continue
    const thirdParty = /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|friend|uncle|aunt|grandmother|grandfather)|he|she)\s+(?:is|was|has|had)(?:\s+been)?(?:\s+a)?\s*$/.test(clause)
    if (thirdParty) continue
    polarity = /\b(?:no|not|denies|denied|without|never|didn't|don't|doesn't)\b/.test(clause) || /\b(?:did not|didn't|does not|doesn't|do not|don't)\b/.test(match[0]) ? 'negative' : 'positive'
  }
  return polarity
}

function bareDrugAnswer(lower: string, d: Drug): boolean {
  return d.names.some(name => new RegExp(`^\\s*(?:yes,\\s*)?(?:the\\s+)?${escapeName(name)}\\s*[.!?]?\\s*$`).test(lower))
}

function adverseDrugContext(before: string, after: string): boolean {
  return /^\W*allergy\b/.test(after)
    || /^\W*(?:gives?|gave|causes?|caused)\s+me\s+(?:a\s+)?(?:rash|reaction)\b/.test(after)
    || /^\W*(?:did not|didn't|does not|doesn't|do not|don't)\s+(?:give|cause)\s+me\s+(?:a\s+)?(?:rash|reaction)\b/.test(after)
    || /\b(?:rash|reaction)\s+(?:with|from)\s*$/.test(before)
}

function nonadherenceAfter(after: string): boolean {
  return /\b(?:but|however)\b[^.!?]{0,44}\b(?:never|didn't|did not|don't|do not|avoided|avoid)\b[^.!?]{0,30}\b(?:took|take|taken|use|used|using|it|them)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\b(?:never did|(?:have|has)\s+not\s+started|did\s+not\s+start|haven't\s+started|hasn't\s+started|didn't\s+start|not\s+started)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\bnot\s+(?:taking|using)\s+(?:it|them)\b/.test(after)
    || /\b(?:but|however)\b[^.!?]{0,44}\b(?:don't|do not)\s*$/.test(after.trim())
}

/** "I never take ibuprofen", "I stopped taking ibuprofen", "I'm allergic to penicillin": mentioned, but not currently taken. */
function notTaken(lower: string, d: Drug): boolean {
  let mentioned = false
  for (const name of d.names) {
    const escaped = name.replace(/[-]/g, '[- ]?')
    const correctedStop = new RegExp(`\\b(?:actually|sorry|i mean|i meant)\\b[^.!?]*\\b(?:stopped taking|stopped|came off|not taking|avoid|never)\\b[^.!?]*\\b${escaped}\\b`).test(lower)
    if (correctedStop) return true
    const re = new RegExp(`\\b${escaped}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      mentioned = true
      const at = match.index ?? 0
      const before = lower.slice(Math.max(0, at - 44), at)
      const hypothetical = /\b(?:can|could|should)\s+i\s+(?:take|use|try)\b[^.?!,;]*$|\bif\s+i\s+(?:took|take|use|used)\b[^.?!,;]*$|\b(?:plan|planning|going)\s+to\s+(?:take|use|start|try)\b[^.?!,;]*$/.test(before)
      const thirdParty = /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|friend|uncle|aunt|grandmother|grandfather)|he|she)\s+(?:takes|is taking|uses|is on)\b[^.?!,;]*$/.test(before)
      const afterMention = lower.slice(at + name.length, at + name.length + 56)
      const remotePast = /^\W*(?:once\s+)?(?:in\s+)?(?:last\s+year|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\s+ago)\b/.test(afterMention) || /\b(?:last\s+year|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\s+ago)\b[^.!?]{0,34}\b(?:took|used|was given)\s+(?:some\s+)?$/.test(before)
      const pastUse = /\b(?:was|had been)\s+(?:on|taking|using)\s*$/.test(before) || /^\W*(?:until|up to)\s+/.test(afterMention)
      const nonadherence = nonadherenceAfter(afterMention)
      const adverse = adverseDrugContext(before, afterMention)
      const allergyObject = /\b(?:allergic(?:\s+reaction)?\s+to|allergy\s+to|reaction\s+to)\s+(?:(?:a|an|the)\s+)?$/.test(before)
      const negated = hypothetical || thirdParty || remotePast || pastUse || nonadherence || adverse || allergyObject || /\b(never|don't|do not|haven't|have not|didn't|did not|not|cannot take|can't take|could not take|stopped taking|stopped|came off|told to stop|told me to stop|used to|avoid|told not to take)\b[^.,]*$/.test(before)
      if (!negated) return false
      // "stopped ... but took some today" is a noncurrent-use clause followed by current use by pronoun.
      const after = lower.slice(at + name.length)
      const resumed = /\b(?:but|however)\b[^.!?]*\b(?:took|take|taking|use|using|started|restarted)\b[^.!?]*\b(?:some|it|them|again|today|now)\b/.test(after) && !nonadherenceAfter(after)
      if (resumed) return false
    }
  }
  return mentioned
}

/** Patient statements that contradict an active recorded medicine. Hypotheticals and family history are excluded. */
function statedNoncurrent(lower: string, d: Drug): boolean {
  if (!notTaken(lower, d)) return false
  for (const name of d.names) {
    const escaped = name.replace(/[-]/g, '[- ]?')
    if (new RegExp(`\\b(?:actually|sorry|i mean|i meant)\\b[^.!?]*\\b(?:stopped taking|stopped|came off|not taking|avoid|never)\\b[^.!?]*\\b${escaped}\\b`).test(lower)) return true
    const re = new RegExp(`\\b${escaped}\\b`, 'g')
    for (const match of lower.matchAll(re)) {
      const at = match.index ?? 0
      const before = lower.slice(Math.max(0, at - 34), at)
      const hypothetical = /\b(?:can|could|should)\s+i\s+(?:take|use|try)\b[^.?!,;]*$|\bif\s+i\s+(?:took|take|use|used)\b[^.?!,;]*$|\b(?:plan|planning|going)\s+to\s+(?:take|use|start|try)\b[^.?!,;]*$/.test(before)
      const thirdParty = /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|friend|uncle|aunt|grandmother|grandfather)|he|she)\s+(?:takes|is taking|uses|is on)\b[^.?!,;]*$/.test(before)
      if (hypothetical || thirdParty) continue
      if (/\b(?:not allergic to|no allergy to|never had a reaction to|had no reaction to|have no reaction to|did not have a reaction to|no reaction to)\b[^.,]*$/.test(before)) continue
      const afterMention = lower.slice(at + name.length, at + name.length + 90)
      if (nonadherenceAfter(afterMention)) return true
      if (/\b(?:was|had been)\s+(?:on|taking|using)\s*$/.test(before)) return true
      if (/\b(never|don't\s+(?:take|use)|do not\s+(?:take|use)|haven't\s+(?:taken|used)|have not\s+(?:taken|used)|didn't\s+(?:take|use)|did not\s+(?:take|use)|not\s+(?:taking|using|on)|stopped taking|stopped|came off|told to stop|told me to stop|used to|avoid|told not to take)\b[^.,]*$/.test(before)) return true
    }
  }
  return false
}
/** Symptom attribution: family/another person's illness is not the patient's symptom, but "worried about my chest pain" remains the patient's. */
function thirdPartySymptom(before: string): boolean {
  if (/\bmy\s+$/.test(before)) return false
  return /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|child|friend|uncle|aunt|grandmother|grandfather)|he|she)\s+(?:(?:has|had)(?:\s+been\s+(?:having|getting))?|gets?|is|was|suffers?\s+from|complained\s+of)(?:\s+(?:a|an|the|very|severe|sudden|terrible|worst|bad|high))*\s+$/.test(before)
    || /\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|child|friend|uncle|aunt|grandmother|grandfather)|his|her)'s\s+$/.test(before)
}

/** Explicit no-known-allergy history. Family history, questions and uncertain language are not the patient's allergy status. */
function noKnownAllergiesStatement(clause: string): boolean {
  if (/^(?:do|does|did|am|is|are|can|could|should|would)\s/.test(clause)) return false
  if (/\b(?:my\s+(?:father|mother|brother|sister|wife|husband|son|daughter|child|friend|uncle|aunt|grandmother|grandfather)|he|she)\s+(?:has|have|is|was)\b/.test(clause)) return false
  if (/\b(?:not sure|unsure|uncertain)\b/.test(clause)) return false
  return /\b(?:no known(?:\s+drug)?\s+allergies|nil known(?:\s+drug)?\s+allergies|no(?:\s+drug)?\s+allergies|not allergic to anything)\b/.test(clause)
    || /\b(?:don't|do not|haven't|have not)\s+(?:have\s+)?any\s+(?:drug\s+)?allergies\b/.test(clause)
}

/** Questions, hypotheticals and uncertainty are not affirmative patient symptoms. */
function uncertainSymptom(clause: string): boolean {
  return /^(?:do|does|did|am|is|are|can|could|should|would)\s+(?:i|this|that|it)\b/.test(clause)
    || /^if\s+i\s+(?:had|have|get|got)\b/.test(clause)
    || /\b(?:don't|do not)\s+think\b/.test(clause)
    || /^(?:maybe|perhaps)\b/.test(clause)
    || /\b(?:might|may|could)\s+(?:have|be)\b/.test(clause)
    || /\b(?:not sure|unsure|uncertain|wondering)\b[^.!?]*\b(?:might|could|may|if)\b/.test(clause)
}

function clauses(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .split(/[.!?;]+|,\s*(?=but\b|and\b|so\b)|\bbut\b/)
    .map(s => s.trim())
    .filter(Boolean)
}

function cancelledTest(lower: string, re: RegExp): boolean {
  const match = lower.match(re)
  if (!match) return false
  const before = lower.slice(0, match.index ?? 0)
  const clause = before.split(/[.!?;]/).pop() ?? before
  if (/^\s*(?:should|shall|can|could|would|did|does|have|has|is|are)\b|^\s*do\s+(?:we|you|they|i)\b/.test(clause)) return false
  return /\b(?:won't|will not|don't|do not|not|no need|never|avoid|without|cancel|skip|no)\b/.test(clause)
}

function orderedTest(lower: string, re: RegExp): boolean {
  const match = lower.match(re)
  if (!match) return false
  const before = lower.slice(0, match.index ?? 0)
  const clause = before.split(/[.!?;]/).pop() ?? before
  if (/^\s*(?:should|shall|can|could|would|did|does|have|has|is|are)\b|^\s*do\s+(?:we|you|they|i)\b/.test(clause)) return false
  if (/\b(?:don't|do not|not|no need|never|avoid|without)\b/.test(clause)) return false
  return /\b(?:order|arrange|book|send for|do|perform|get|run|add|need|want|like)\b/.test(clause)
}

function followupCancellation(lower: string): number | undefined {
  const re = /\b(?:no\s+(?:need\s+(?:for\s+|to\s+)?)?|don't\s+need\s+(?:for\s+|to\s+)?|do\s+not\s+need\s+(?:for\s+|to\s+)?|don't|do\s+not|cancel|skip)\s*(?:a\s+|the\s+)?(?:follow[- ]?up|appointment|review|come\s+back|see\s+you)\b|\b(?:follow[- ]?up|appointment|review)\b[^.!?]{0,24}\b(?:not\s+needed|cancelled|canceled)\b/
  const match = lower.match(re)
  if (!match) return
  const before = lower.slice(0, match.index ?? 0)
  const clause = before.split(/[.!?;]/).pop() ?? before
  if (/^\s*(?:should|shall|can|could|would|did|does|have|has|is|are)\b|^\s*do\s+(?:we|you|they|i)\b/.test(clause)) return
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
  // Clinic speech normally means the daytime hour; the close preview shows the exact result before approval.
  if (hour >= 1 && hour <= 7) return 'pm'
  if (hour >= 8 && hour <= 11) return 'am'
  if (hour === 12) return 'pm'
  return undefined
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

function exactTime(lower: string): string | undefined {
  const meridiem = lower.match(/\b(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/)
  if (meridiem) {
    const hour = Number(meridiem[1])
    if (hour >= 1 && hour <= 12) return `${hour}:${meridiem[2] ?? '00'} ${meridiem[3]}`
  }
  const twentyFour = lower.match(/\bat\s+([01]?\d|2[0-3]):([0-5]\d)\b/)
  if (twentyFour) return `${Number(twentyFour[1])}:${twentyFour[2]}`
  // "10 30 am" — STT often splits digits without a colon; must run before the bare-hour rule.
  const splitDigits = lower.match(/\bat\s+(\d{1,2})\s+([0-5]\d)\s*(am|pm)\b/)
  if (splitDigits) {
    const hour = Number(splitDigits[1])
    if (hour >= 1 && hour <= 12) return `${hour}:${splitDigits[2]} ${splitDigits[3]}`
  }
  if (/\b(?:at\s+)?(?:noon|midday|mid-day)\b/.test(lower)) return '12:00 pm'
  if (/\b(?:at\s+)?midnight\b/.test(lower)) return '12:00 am'
  // "half past ten", "quarter past two", "twenty five to three", "ten past nine"
  const pastTo = lower.match(new RegExp(`\\b(${MINUTE_ALT})\\s+(past|after|to)\\s+(${HOUR_ALT}|\\d{1,2})\\b\\s*(am|pm)?`))
  if (pastTo) {
    let minute = MINUTE_WORDS[pastTo[1]]
    let hour = SMALL_HOURS[pastTo[3]] ?? Number(pastTo[3])
    if (pastTo[2] === 'to') {
      // "quarter to eleven" = 10:45, "ten to nine" = 8:50
      minute = 60 - minute
      hour = hour === 1 ? 12 : hour - 1
    }
    const half = clinicHour(hour, pastTo[4])
    if (half !== undefined) return `${hour}:${pad2(minute)} ${half}`
  }
  // "at ten thirty", "at nine fifteen", "at ten oh five"
  const spelled = lower.match(new RegExp(`\\bat\\s+(${HOUR_ALT})\\s+(${MINUTE_ALT})\\b\\s*(am|pm)?`))
  if (spelled && spelled[2] !== 'quarter' && spelled[2] !== 'half') {
    const hour = SMALL_HOURS[spelled[1]]
    const minute = MINUTE_WORDS[spelled[2]]
    const half = clinicHour(hour, spelled[3])
    if (half !== undefined && minute !== undefined) return `${hour}:${pad2(minute)} ${half}`
  }
  // "at ten", "at two" — bare spelled hour, anchored by "at"
  const bareSpelled = lower.match(new RegExp(`\\bat\\s+(${HOUR_ALT})\\b\\s*(am|pm)?`))
  if (bareSpelled) {
    const hour = SMALL_HOURS[bareSpelled[1]]
    const half = clinicHour(hour, bareSpelled[2])
    if (half !== undefined) return `${hour}:00 ${half}`
  }
  const bareHour = lower.match(/\bat\s+(\d{1,2})\b/)
  if (bareHour) {
    const hour = Number(bareHour[1])
    const half = clinicHour(hour, undefined)
    if (half !== undefined) return `${hour}:00 ${half}`
  }
}

/** The time words Consult understands in "come back on Tuesday" and close-screen voice edits. */
export function parseFollowup(rest: string): string | undefined {
  const lower = rest.toLowerCase()
  const day = DAYS.find(d => lower.includes(d))
  const exact = exactTime(lower)
  const spokenPart = lower.match(/\b(morning|afternoon|evening|am|pm)\b/)?.[1]
  const part = exact ?? (spokenPart === 'am' ? 'morning' : spokenPart === 'pm' ? 'afternoon' : spokenPart)
  const inN = lower.match(/\bin (\w+) (days?|weeks?)\b/)
  if (day) return cap(day) + (part ? ' ' + part : '')
  if (/\btomorrow\b/.test(lower)) return 'Tomorrow' + (part ? ' ' + part : '')
  if (/\bnext week\b/.test(lower)) return 'Next week' + (exact ? ' ' + exact : '')
  if (inN) return `In ${NUMBERS[inN[1]] ?? inN[1]} ${inN[2]}${exact ? ' ' + exact : ''}`
}

/** One extractor per visit: it remembers the doctor's last question so a bare "No" can answer it. */
export class Extractor {
  private lastQuestionTags: string[] = []
  private lastQuestionDrugs: Drug[] = []
  private lastQuestionAllergy = false
  private lastQuestionAllergyDrugs: Drug[] = []
  private lastQuestionPenicillinAllergy = false
  private lastQuestionUnknownAllergy?: string

  run(text: string, speaker: Speaker): Extraction {
    const out: Extraction = { tags: [], negated: [], drugs: [], negatedDrugs: [], noncurrentDrugs: [], bullets: [], plans: [], orders: [], cancelledOrders: [], obs: [], prescribing: false, prescribedDrugs: [], cancelledDrugs: [], cancelledFollowup: false, allergies: [], negatedAllergies: [], noKnownAllergies: false, question: false }
    const lower = text.toLowerCase()
    // Known-medicine allergies are structured exactly as spoken. Class-level penicillin
    // allergy keeps its deterministic cross-agent rule; other exact drug allergies still
    // become reviewable facts without inventing a broader class reaction.
    const allergyContext = /\ballerg\w*\b|\b(?:reaction|rash)\b|\b(?:cannot|can't|could not)\s+take\b/.test(lower)
    const allergyStates = new Map<string, 'positive' | 'negative'>()
    if (allergyContext) {
      for (const d of allergyAgents) {
        const polarity = drugAllergyPolarity(lower, d)
        if (polarity) allergyStates.set(allergyKey(d), polarity)
      }
    }
    if (speaker === 'patient' && allergyContext) {
      for (const [key, polarity] of allergyStates) {
        if (polarity === 'positive' && !out.allergies.includes(key)) out.allergies.push(key)
        if (polarity === 'negative' && !out.negatedAllergies.includes(key)) out.negatedAllergies.push(key)
      }
      for (const [key, polarity] of unknownAllergyStates(lower)) {
        if (polarity === 'positive' && !out.allergies.includes(key)) out.allergies.push(key)
        if (polarity === 'negative' && !out.negatedAllergies.includes(key)) out.negatedAllergies.push(key)
      }
    }
    if (speaker === 'patient' && this.lastQuestionAllergy) {
      const bareDrug = allergyAgents.find(d => bareDrugAnswer(lower, d))
      if (bareDrug) {
        const key = allergyKey(bareDrug)
        if (!out.allergies.includes(key)) out.allergies.push(key)
      } else {
        const unknownBare = bareUnknownAllergyAnswer(lower)
        if (unknownBare && !out.allergies.includes(unknownBare)) out.allergies.push(unknownBare)
      }
      if (this.lastQuestionAllergyDrugs.length === 1) {
        const key = allergyKey(this.lastQuestionAllergyDrugs[0])
        if (/^\s*(?:yes|yeah|yep)\s*[.!?]?\s*$/.test(lower) && !out.allergies.includes(key)) out.allergies.push(key)
        if (/^\s*(?:no|nope)\s*[.!?]?\s*$/.test(lower) && !out.negatedAllergies.includes(key)) out.negatedAllergies.push(key)
      } else if (this.lastQuestionUnknownAllergy) {
        const key = this.lastQuestionUnknownAllergy
        if (/^\s*(?:yes|yeah|yep)\s*[.!?]?\s*$/.test(lower) && !out.allergies.includes(key)) out.allergies.push(key)
        if (/^\s*(?:no|nope)\s*[.!?]?\s*$/.test(lower) && !out.negatedAllergies.includes(key)) out.negatedAllergies.push(key)
      }
    }
    const mentionedDrugs = findDrugs(lower)
    if (speaker === 'patient') {
      out.negatedDrugs = mentionedDrugs.filter(d => notTaken(lower, d))
      out.noncurrentDrugs = mentionedDrugs.filter(d => statedNoncurrent(lower, d) && !(d.classes.includes('penicillin') && out.allergies.includes('penicillin')))
    }
    out.drugs = speaker === 'doctor' ? mentionedDrugs : mentionedDrugs.filter(d => !notTaken(lower, d))
    if (speaker === 'patient' && this.lastQuestionAllergy) {
      const bareDrug = allergyAgents.find(d => bareDrugAnswer(lower, d))
      if (bareDrug) {
        const key = allergyKey(bareDrug)
        out.drugs = out.drugs.filter(d => allergyKey(d) !== key)
      }
    }

    if (speaker === 'doctor') {
      this.doctor(lower, out)
      return out
    }

    const bareNoKnownAnswer = this.lastQuestionAllergy && !this.lastQuestionAllergyDrugs.length
      && (/^(?:no|nope|none)(?:\s*,?\s*not that i know of)?\s*[.!?]?\s*$/.test(lower.trim()) || /^not that i know of\s*[.!?]?\s*$/.test(lower.trim()))
    if (bareNoKnownAnswer || clauses(text).some(noKnownAllergiesStatement)) {
      // A positive allergy in the same correction is the safer fact; never carry both forward.
      out.noKnownAllergies = !out.allergies.length
      if (out.noKnownAllergies) out.bullets.push('No known allergies')
    }

    // "Are you taking ibuprofen?" — "Yes, I took some this week." The pronoun carries the medicine.
    if (!out.drugs.length && this.lastQuestionDrugs.length === 1 && !this.lastQuestionPenicillinAllergy) {
      const affirmative = /^(yes|yeah|yep|sometimes|occasionally|often|daily|every day|only when\b)/.test(lower.trim()) || /\b(?:took|take|taken|use|using|taking)\s+(?:some|it|them)\b/.test(lower) || /\b(?:was|been)\s+taking\s+(?:it|them)\b/.test(lower)
      const denied = /^(no|nope)\b/.test(lower.trim()) || /\b(?:don't|do not|never|stopped|avoid|no longer)\b/.test(lower) || /\b(?:haven't|hasn't|hadn't|wasn't|weren't|didn't)\b/.test(lower) || /\b(?:am|was|were|have|had|did)\s+not\b/.test(lower)
      if (affirmative && !denied) out.drugs = [...this.lastQuestionDrugs]
      else if (denied) {
        out.negatedDrugs.push(...this.lastQuestionDrugs)
        out.noncurrentDrugs.push(...this.lastQuestionDrugs)
      }
    }

    for (const clause of clauses(text)) {
      const pos: string[] = []
      for (const { tag, re } of TAGS) {
        const m = clause.match(re)
        if (!m) continue
        const before = clause.slice(0, m.index ?? 0)
        const after = clause.slice((m.index ?? 0) + m[0].length)
        const postNegated = /\b(?:went away|gone|resolved|absent|cleared up|settled|disappeared|not there anymore)\b/.test(after) && !/\b(?:not|hasn't|haven't|didn't|isn't)\s+(?:gone|resolved|absent|cleared up|settled|disappeared)\b/.test(after)
        const historical = /\bused\s+to\s+(?:get|have|had)\s*$/.test(before) || /\bused\s+to\s+(?:happen|occur)\b/.test(after)
        if (thirdPartySymptom(before) || uncertainSymptom(clause)) continue
        if (NEGATION.test(before) || postNegated || historical) out.negated.push(tag)
        else pos.push(tag)
      }
      // "My breathing is fine"
      if (/\bbreath(ing)?\b[^.]*\b(fine|ok|okay|normal|good)\b/.test(clause)) {
        out.negated.push('breathless')
        const i = pos.indexOf('breathless')
        if (i >= 0) pos.splice(i, 1)
      }
      const affirmativeAnswer = /^(yes|yeah|yep|it does|sometimes)\b/.test(clause) && this.lastQuestionTags.length === 1
      if (affirmativeAnswer && !pos.includes(this.lastQuestionTags[0]) && !out.negated.includes(this.lastQuestionTags[0])) pos.push(this.lastQuestionTags[0])
      // A bare "No, ..." answers the doctor's last question.
      if (/^(no|nope|not really|never)\b/.test(clause) && this.lastQuestionTags.length) {
        for (const t of this.lastQuestionTags) if (!pos.includes(t)) out.negated.push(t)
        // "it stays in the middle of my chest" restates the symptom, not a new one
        const ci = pos.indexOf('chest_pain')
        if (ci >= 0 && !/\b(pain|tight)/.test(clause)) pos.splice(ci, 1)
      }
      // exertion words only count with a symptom nearby or "worse"/"when"
      if (pos.includes('exertional') && !/\b(worse|when|after|during|on the|climb)\b/.test(clause)) {
        pos.splice(pos.indexOf('exertional'), 1)
      }
      // radiation needs a pain word or "spread"/"go"
      if (pos.includes('radiation_arm_jaw') && !affirmativeAnswer && !/\b(pain|spread\w*|goes?|going|into|down|ache)\b/.test(clause)) {
        pos.splice(pos.indexOf('radiation_arm_jaw'), 1)
      }
      out.tags.push(...pos)
      out.bullets.push(...this.bulletsFor(clause, pos))
    }

    for (const d of out.drugs) {
      const took = /\b(took|taken|been taking|was taking|i take|i'm taking|i am taking|using|used|started)\b/.test(lower)
      if (!took) continue
      const when = lower.match(/\b(this week|today|yesterday|last night|this morning|every day|daily)\b/)
      const verb = /\bstarted\b/.test(lower) ? 'Started' : /\b(took|taken|used)\b/.test(lower) ? 'Took' : 'Takes'
      out.bullets.push(short(`${verb} ${d.label.toLowerCase()}${when ? ' ' + when[1] : ''}`))
    }
    for (const allergy of out.allergies) out.bullets.push(`${allergyLabel(allergy)} allergy`)
    for (const d of out.noncurrentDrugs) out.bullets.push(short(`Not taking ${d.label.toLowerCase()}`))
    for (const t of out.negated) {
      if (t === 'radiation_arm_jaw') out.bullets.push('No spread to arm or jaw')
      else if (t === 'breathless') out.bullets.push('Breathing fine')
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
    out.negated = [...new Set(out.negated)]
    out.tags = [...new Set(out.tags)]
    out.bullets = [...new Set(out.bullets)]
    this.lastQuestionTags = []
    this.lastQuestionDrugs = []
    this.lastQuestionAllergy = false
    this.lastQuestionPenicillinAllergy = false
    this.lastQuestionUnknownAllergy = undefined
    return out
  }

  private bulletsFor(clause: string, tags: string[]): string[] {
    const b: string[] = []
    if (tags.includes('chest_pain')) {
      const word = clause.match(/\b(tightness|tight|pain|pressure|heaviness|discomfort|ache)\b/)?.[1] ?? 'pain'
      const w = word === 'tight' ? 'tightness' : word
      const d = duration(clause) ?? timeContext(clause)
      b.push(short(`Chest ${w}${d ? ' · ' + d : ''}`))
    }
    if (tags.includes('exertional')) {
      if (/\bstairs\b/.test(clause)) b.push('Worse on stairs')
      else if (/\bwalk/.test(clause)) b.push('Worse when walking')
      else if (/\buphill\b/.test(clause)) b.push('Worse uphill')
      else b.push('Worse with exertion')
    }
    if (tags.includes('rest_relief')) b.push('Eases with rest')
    if (tags.includes('radiation_arm_jaw')) b.push('Spreads to arm or jaw')
    if (tags.includes('faint') && /\b(?:nearly|almost|close to|feel(?:s|ing)? like)\b/.test(clause)) b.push('Nearly fainted')
    if (tags.includes('headache') && tags.includes('sudden_severe')) b.push('Sudden, severe headache')
    for (const t of tags) {
      if (t === 'headache' && tags.includes('sudden_severe')) continue
      if (t === 'faint' && b.includes('Nearly fainted')) continue
      if (t === 'vomiting' && tags.includes('vomiting_blood')) continue
      if (t === 'cough' && tags.includes('coughing_blood')) continue
      const label = LABEL[t]
      if (!label) continue
      const d = duration(clause) ?? timeContext(clause)
      b.push(short(d ? `${label} · ${d}` : label))
    }
    return b
  }

  private doctor(lower: string, out: Extraction) {
    out.question = lower.includes('?') || /^(does|do|is|are|any|have|has|did|can|could|how|when|where|what)\b/.test(lower)
    if (out.question) {
      this.lastQuestionDrugs = out.drugs
      this.lastQuestionAllergy = /\ballerg/.test(lower)
      this.lastQuestionAllergyDrugs = this.lastQuestionAllergy ? [...out.drugs, ...classAllergyAgents.filter(d => mentionsDrug(lower, d))] : []
      this.lastQuestionPenicillinAllergy = this.lastQuestionAllergy && /\b(?:penicillins?|amoxicillin|amoxycillin|amoxil|augmentin|co[- ]amoxiclav|flucloxacillin)\b/.test(lower)
      this.lastQuestionUnknownAllergy = this.lastQuestionAllergy ? allergyTermMatches(lower)[0]?.term : undefined
      const q: string[] = []
      if (/\b(arm|jaw|spread|radiat)/.test(lower)) q.push('radiation_arm_jaw')
      if (/\bbreath/.test(lower)) q.push('breathless')
      if (/\bsweat/.test(lower)) q.push('sweating')
      if (/\bfever|temperature\b/.test(lower)) q.push('fever')
      if (/\b(?:blood|sputum|phlegm)\b/.test(lower)) q.push('coughing_blood')
      if (/\bweight\s*loss\b|\blost\s+weight\b/.test(lower)) q.push('weight_loss')
      this.lastQuestionTags = q
    }
    const testOrders: [RegExp, string][] = [
      [/\becg\b|\belectrocardiogram\b/, 'ECG'],
      [/\b(cbc|complete blood count)\b/, 'CBC'],
      [/\b(blood tests?|bloods)\b/, 'Blood tests'],
      [/\bx-?ray\b/, 'X-ray'],
    ]
    for (const [re, label] of testOrders) {
      if (orderedTest(lower, re)) out.orders.push(label)
      else if (cancelledTest(lower, re)) out.cancelledOrders.push(label)
    }
    const bpMentions = [...lower.matchAll(/\b(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})\b/g)]
    const bpContext = (m: RegExpMatchArray) => lower.slice(Math.max(0, (m.index ?? 0) - 32), (m.index ?? 0) + m[0].length + 32)
    const currentBp = bpMentions.filter(m => /\b(?:today|now|currently)\b/.test(bpContext(m)))
    const undatedBp = bpMentions.filter(m => !/\b(?:was|were|last|previous|previously|before|ago)\b/.test(bpContext(m)))
    const bp = currentBp.at(-1) ?? undatedBp.at(-1)
    if (bp && /\b(?:blood pressure|bp)\b/.test(lower)) out.obs.push(`BP ${bp[1]}/${bp[2]}`)

    const vitalValue = (mentions: RegExpMatchArray[]) => {
      const context = (m: RegExpMatchArray) => lower.slice(Math.max(0, (m.index ?? 0) - 32), (m.index ?? 0) + m[0].length + 32)
      const current = mentions.filter(m => /\b(?:today|now|currently)\b/.test(context(m)))
      const undated = mentions.filter(m => !/\b(?:was|were|last|previous|previously|before|ago)\b/.test(context(m)))
      return current.at(-1) ?? undated.at(-1)
    }
    const pulse = vitalValue([...lower.matchAll(/\b(?:pulse|heart rate)\s*(?:is|of|:)?\s*(\d{2,3})\s*(?:beats\s+per\s+minute|bpm)?\b/g)])
    if (pulse) out.obs.push(`Pulse ${pulse[1]}`)
    const temperature = vitalValue([...lower.matchAll(/\b(?:temperature|temp)\s*(?:is|of|:)?\s*(\d{2,3}(?:\.\d)?)\s*(degrees\s*)?(celsius|centigrade|fahrenheit|c|f)?\b/g)])
    if (temperature) {
      const unit = /^(celsius|centigrade|c)$/.test(temperature[3] ?? '') ? '°C' : /^(fahrenheit|f)$/.test(temperature[3] ?? '') ? '°F' : ''
      out.obs.push(`Temp ${temperature[1]}${unit}`)
    }
    const oxygen = vitalValue([...lower.matchAll(/\b(?:oxygen saturation|sats?|spo2)\s*(?:is|of|:)?\s*(\d{2,3})\s*(?:percent|%)?\b/g)])
    if (oxygen) out.obs.push(`SpO2 ${oxygen[1]}%`)
    const respiratory = vitalValue([...lower.matchAll(/\b(?:respiratory rate|breathing rate|resp rate)\s*(?:is|of|:)?\s*(\d{1,2})\s*(?:breaths\s+per\s+minute|per\s+minute)?\b/g)])
    if (respiratory) out.obs.push(`RR ${respiratory[1]}/min`)
    for (const d of out.drugs) {
      const name = d.names.find(n => lower.includes(n)) ?? d.id
      const negativeUse = new RegExp(`\\b(?:don't|do not)\\s+(?:take|use)\\b[^.;!?]*\\b${name}\\b`).test(lower)
      const avoided = new RegExp(`\\b(?:avoid|never)\\b[^.;!?]*\\b${name}\\b`).test(lower) || new RegExp(`\\b(?:don't|do not)\\s+(?:start|try)\\b[^.;!?]*\\b${name}\\b`).test(lower)
      const continued = new RegExp(`\\b(?:don't|do not|never)\\s+stop\\b[^.;!?]*\\b${name}\\b`).test(lower) || new RegExp(`\\b(?:continue|keep taking|keep on|stay on)\\b[^.;!?]*\\b${name}\\b`).test(lower)
      const stopInstruction = instructionApplies(lower, d, /\bstop\b/g)
      const startInstruction = instructionApplies(lower, d, /\b(?:take|use|start|try)\b/g)
      const increaseInstruction = instructionApplies(lower, d, /\b(?:increase|raise)\b/g)
      const decreaseInstruction = instructionApplies(lower, d, /\b(?:decrease|reduce|lower)\b/g)
      const dose = dosageAfter(lower, d)
      const targetDose = dosageAfter(lower, d, true)
      const medicine = `${d.label.toLowerCase()}${dose ? ` ${dose}` : ''}`
      if (continued) out.plans.push(`Continue ${medicine}`)
      else if (stopInstruction || negativeUse) out.plans.push(`Stop ${d.label.toLowerCase()}`)
      else if (avoided) out.plans.push(`Avoid ${d.label.toLowerCase()}`)
      else if (increaseInstruction) out.plans.push(`Increase ${d.label.toLowerCase()}${targetDose ? ` to ${targetDose}` : ''}`)
      else if (decreaseInstruction) out.plans.push(`Reduce ${d.label.toLowerCase()}${targetDose ? ` to ${targetDose}` : ''}`)
      else if (prescribedMention(lower, d) || startInstruction) {
        out.plans.push(/\bif (you need|needed|required)\b/.test(lower) ? `${d.label}${dose ? ` ${dose}` : ''} if needed` : `Start ${medicine}`)
      }
    }
    const back = lower.match(/\bcome back\b([^.]*)/) ?? lower.match(/\bsee you\b([^.]*)/)
    const cancelFollowup = followupCancellation(lower)
    if (back && (cancelFollowup === undefined || (back.index ?? 0) > cancelFollowup)) out.followup = parseFollowup(back[1])
    if (cancelFollowup !== undefined && (!back || cancelFollowup > (back.index ?? 0))) out.cancelledFollowup = true
    out.prescribing = [...lower.matchAll(/\b(?:prescrib\w*|i'll give you|start you on|put you on)\b/g)].some(m => !negatedPrescriptionPrefix(lower.slice(0, m.index ?? 0)))
    out.prescribedDrugs = out.prescribing ? out.drugs.filter(d => prescribedMention(lower, d)) : []
    out.cancelledDrugs = out.drugs.filter(d => negatedPrescribedMention(lower, d))
  }
}
