// Who said it, when one microphone hears both. Each sentence is scored on how doctors and patients talk:
// the doctor addresses the patient ("your blood pressure is…", "Mr Okafor", "I'll prescribe…", "let's…"),
// the patient tells their story ("I've had…", "my chest…") and asks permission ("Can I take…?").
// The turn before counts too: after a doctor's question, the next line is usually the answer.
import type { Speaker } from './extract'

export interface Turn {
  speaker: Speaker
  question: boolean
}

const PATIENT_QUESTION = /^(oh( no)?,? )?(can i|could i|should i|shall i|do i|am i|will i|is it (serious|bad|normal|okay|ok)|what should i|how long (will|does|should)|is that (bad|serious|normal)|what (is it|does (that|this|it) mean)|will (it|this|that|these|they|the \w+|\w+) (give me|make me|hurt me|harm|affect|cause|stop)|is (it|this|that) (cancer|dementia|serious|contagious|catching|dangerous|something bad))\b/
/** a short "Is it X?" about a diagnosis is the patient's worry, not the doctor's history-taking */
const SHORT_WORRY = /^(is it|could it be|might it be|is this|is that) (a |an )?\w+\??$/
const EXAM = /^(pop|hop|lie|sit|stand|breathe|open|cough|look|follow|squeeze|push|relax|roll|bend|turn|take a deep|be aware|be careful|make sure|remember to|don't forget)\b/
/** history-taking questions a doctor asks without a pronoun: "Any fever?", "How long has it been there?" */
const HISTORY_Q = /^(any|anything else|how long (has|have|did|was)|when did|when was|where (is|does)|which|does (it|the|anything)|is (it|the \w+|there) (worse|better|any|still|always|there)|has (it|the|anything)|have there|what (makes|brings|happened)|what's (been )?(going on|happened|happening|wrong|the (problem|matter|trouble))|what's up|how (often|many|much|bad|far)|is that (all|everything))\b/
const OPENERS_DOCTOR = /^(so|okay|ok|right|alright|good|great|fine|now|let's|let me|i'd like|i would like|i want to|i'll|i will|we'll|we will|we need|you should|please|take|stop|keep|hold|skip|use|avoid|try|rest|come back|have you|do you|does it|did you|are you|is it|is there|any|how|when|where|what|which|can you|could you|tell me|because you|that sounds|this sounds|it sounds|these sound|that looks|it looks|this looks|that could|that's|this is|i'm going to|i think (this|that|it's|you)|congratulations|thank you for|thanks for|before we|hello|hi|good morning|good afternoon|morning|afternoon|sorry, you|actually, you|actually you|if your|if you)\b/
const ACTIONS = /\b(prescrib\w*|i'll give you|give you|start you on|put you on|switch you|send you|refer you|sending you|referring you|examine|listen to your|ecg|x-?ray|blood test|bloods|blood count|results|scan|referral|the dose|your dose|follow-up|questionnaire|phq)\b/
const VITAL = /\byour (blood pressure|bp|pulse|heart rate|temperature|oxygen|sats|inr|potassium|blood sugar|sugar|glucose|egfr|results?)\b[^.]{0,30}\b(is|are|was|came back)\b/
const STORY = /\b(i've had|i've been|i have had|i have been|i keep|i get|i got|i feel|i felt|i was|i had|i took|i take|i'm taking|i stopped|i can't|i don't|i couldn't|it hurts|it started|it gets|it's been|my \w+ (hurts?|aches?|is|are|was|were|has|have|feels?|went|looks?|bleeds?))\b/

export interface Context {
  /** seconds of quiet between the end of the previous sentence and the start of this one */
  gap?: number
  /** the patient's names: the doctor addresses the patient by name; the patient rarely says their own */
  names?: string[]
}

export function speakerScore(text: string, prev?: Turn, ctx: Context = {}): number {
  // "And any shortness of breath?": a leading connective says nothing about who speaks
  const t = text.trim().toLowerCase().replace(/[’']/g, "'").replace(/^((and|so|also|plus|but|okay|ok|right|now|then|well),?\s+)+(?=\w)/, '')
  if (!t) return 0
  let s = 0
  const sameTurn = prev !== undefined && ctx.gap !== undefined && ctx.gap < 1.0
  const isQuestion = /\?\s*$/.test(t)
  // One turn, split at a pause: a short quiet after a statement (or a question after a question) is the same person going on.
  if (sameTurn && (!prev!.question || isQuestion)) s += prev!.speaker === 'doctor' ? 1.5 : -1.5
  const names = (ctx.names ?? []).map(n => n.toLowerCase()).filter(n => n.length > 2)
  const hits = names.filter(n => new RegExp(`\\b${n}\\b`).test(t))
  // "Thanks Layla" is the doctor; "Layla Haddad" (the full name) or "my name is…" is the patient saying who they are
  const selfId = /\bmy name\b/.test(t) || (names.length >= 2 && hits.length >= 2)
  if (hits.length && !selfId && !(prev?.speaker === 'doctor' && prev.question)) s += 3
  const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean)
  const last = sentences.at(-1) ?? t
  const isQ = /\?\s*$/.test(t)
  const worry = (PATIENT_QUESTION.test(last) || (SHORT_WORRY.test(last) && !/\b(worse|better|painful|sore|there|constant|sharp|dull|tender|new|swollen|itchy)\b/.test(last))) && !/\byou(r)?\b/.test(last)
  // Questions: the doctor asks about "you", the patient asks about "I/me"; with neither, the turn decides.
  const lastYou = /\byou(r|'re|'ve|'ll|rself)?\b/.test(last)
  const lastMe = /\b(i|my|me|i'm|i've|i'd|i'll|mine)\b/.test(last)
  if (isQ) {
    if (worry) s -= 3
    else if (lastYou && !lastMe) s += 3
    else if (lastMe && !lastYou) s -= 3
    else if (lastYou && lastMe) s += /\byou (just )?(give|prescribe|refer|sign|write|put|send|tell) me\b|\bcan't you\b|\bwould you (recommend|suggest)\b/.test(last) ? -2.5 : 2
    else {
      if (HISTORY_Q.test(last)) s += 2
      // a new turn: a question after the patient is the doctor's, after the doctor the patient's
      if (prev && !sameTurn) s += prev.speaker === 'patient' ? 1.5 : -1.5
    }
    // "Hello Layla, how have things been?": the doctor opening the visit
    if (/^(hello|hi|hey|good (morning|afternoon|evening)|morning|afternoon)\b/.test(t)) s += 2
  } else if (OPENERS_DOCTOR.test(t)) s += 2
  // a statement with no "I" and no "you" after the patient spoke: the doctor explaining or examining
  if (!isQ && prev?.speaker === 'patient' && !/\b(you|your|i|my|me|i'm|i've)\b/.test(t) && !STORY.test(t)) s += 1.2
  // "I'd cut out the coffee": the doctor's advice
  if (/^(so,? )?i'd (cut|stop|try|avoid|keep|go|start|suggest|recommend|say|take|leave|use)\b/.test(t)) s += 2.5
  if (EXAM.test(t)) s += 2
  if (/^thanks?( you)? (so much|again|for (sorting|seeing|fitting|your|all|everything|helping))|^cheers\b/.test(t)) s -= 2.5
  if (/\b(would|should|will|might) (really )?(help|make a (big )?difference)\b/.test(t) && !STORY.test(t)) s += 1.5
  if (sentences.slice(1).some(x => OPENERS_DOCTOR.test(x) && !PATIENT_QUESTION.test(x))) s += 1
  if (/\b(mr|mrs|ms|miss|mister)\.? [a-z]/.test(t)) s += 3
  if (/(^|,\s*)doctor\b|\bdoctor[.!?]?\s*$|\bthank you,? doctor\b/.test(t)) s -= 3
  const you = (t.match(/\b(you|your|you're|you've|you'll|yourself)\b/g) ?? []).length
  const me = (t.match(/\b(i|my|me|i'm|i've|i'd|mine|myself)\b/g) ?? []).length
  s += Math.min(3, you * 1.2) - Math.min(3, me * 0.8)
  if (ACTIONS.test(t)) s += 1.5
  if (VITAL.test(t)) s += 3
  if (/\b(we'll|we will|let's|we need|we can|we could|we should)\b/.test(t)) s += 1.5
  if (STORY.test(t)) s -= 2
  if (/^(yes|yeah|yep|no|nope|not really|sometimes|a bit|a little|never|definitely|maybe|i think so|i don't think so|not great|really well|fine)\b/.test(t)) s -= 1.5
  if (prev) {
    if (prev.speaker === 'doctor' && prev.question) s -= 2
    if (prev.speaker === 'patient' && prev.question) s += 2
  }
  return s
}

export function guessSpeaker(text: string, prev?: Turn, ctx?: Context): Speaker {
  return speakerScore(text, prev, ctx) > 0 ? 'doctor' : 'patient'
}
