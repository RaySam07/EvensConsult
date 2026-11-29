// The patient's letter, written for them: in their language, to them by name, from what the visit actually
// decided. The model writes words only; every fact in it comes from the visit (what they told us, the plan,
// the tests, the follow-up, the safety-net advice), and a letter naming any other medicine is thrown away.
import { z } from 'zod'
import { findDrugs } from '../engine/extract'
import { callJson, hasOpenRouterKey, type FetchLike } from './openrouter'

export const LetterSchema = z.object({
  subject: z.string().describe('a short, kind subject line in the patient\'s language'),
  body: z.string().describe('the letter, plain text, paragraphs separated by blank lines'),
})
export type Letter = z.infer<typeof LetterSchema>

export interface LetterFacts {
  /** how to address them: their first name */
  name: string
  language: string
  /** what they told us, as it was on the lens */
  told: string[]
  plans: string[]
  tests: string[]
  followup?: string
  /** what to watch for and when to get help, from the visit's leads */
  safetynet: string[]
}

export const LETTER_SYSTEM = `You write the short letter a GP sends their patient after a visit, so the patient feels looked after and knows exactly what happens next.
Use ONLY the facts given. Do not add any diagnosis, medicine, dose, test, advice or reassurance that is not in the facts. If a fact is unclear, leave it out.
Address the patient warmly by the first name given. Write in the language given, in plain words a 10-year-old could follow, under 170 words.
Order: a warm opening line that thanks them for coming in; what they told us (briefly); what we agreed (each plan and test as its own short line); when we will see them; then "Please get help straight away if:" followed by the safety-net points exactly as given (translated).
Keep medicine names as written in the facts. Sign off simply as "Your doctor" (translated). No placeholders, no brackets, no markdown.`

/** Only patient-facing words: no lens bookkeeping ("· was", "read", greetings). */
export function letterFactsFrom(input: { name: string; language: string; bullets: string[]; plans: string[]; orders: string[]; followup?: string; safetynet: string[] }): LetterFacts {
  return {
    name: input.name,
    language: input.language || 'English',
    told: input.bullets.filter(b => !/ · was |^Welcome|^.+ read$|^No known allergies$/.test(b)).map(b => b.replace(/ · /g, ', ')),
    plans: input.plans,
    tests: input.orders,
    followup: input.followup,
    safetynet: [...new Set(input.safetynet)],
  }
}

/** A letter that names a medicine the visit never mentioned is not sent. */
export function groundedLetter(letter: Letter, facts: LetterFacts): boolean {
  const allowed = new Set(findDrugs([...facts.plans, ...facts.told].join(' ').toLowerCase()).map(d => d.id))
  return findDrugs(letter.body.toLowerCase()).every(d => allowed.has(d.id))
}

export type LetterResult = { ok: true; letter: Letter; usd: number; model: string } | { ok: false; error: string; usd?: number }

export async function writeLetter(facts: LetterFacts, opts: { fetch?: FetchLike } = {}): Promise<LetterResult> {
  if (!hasOpenRouterKey()) return { ok: false, error: 'No OpenRouter key.' }
  const r = await callJson(
    {
      system: LETTER_SYSTEM,
      content: [{ type: 'text', text: `Facts of today's visit (JSON):\n${JSON.stringify(facts, null, 2)}` }],
      schemaName: 'patient_letter',
      schema: LetterSchema,
      model: process.env.LETTER_MODEL,
      maxTokens: 1500,
    },
    { fetch: opts.fetch },
  )
  if (!r.ok) return r
  if (!groundedLetter(r.data, facts)) return { ok: false, error: 'The letter named a medicine the visit did not mention; the plain letter was used.', usd: r.usd }
  return { ok: true, letter: r.data, usd: r.usd, model: r.model }
}
