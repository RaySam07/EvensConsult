// What one tap writes. Drafted only from what was said; the doctor signs it off.
// Claude rewrites the note and translates the letter when a key is set (see writer.ts).
import type { VisitOutputs } from '../../../packages/protocol/index'
import type { Session } from './session'

function sentence(parts: string[]) {
  if (!parts.length) return ''
  // lower-case joined parts, but keep acronyms like "ECG" and "BP"
  const s = parts.map((p, i) => (i > 0 && /^[A-Z][a-z]/.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p)).join('; ')
  return s.replace(/ · /g, ', ') + '.'
}

export function letterLanguage() {
  return 'English'
}

export function buildOutputs(s: Session): VisitOutputs {
  const p = s.patient
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const plan = [...s.plans, ...s.orders.map(o => `${o} today`), ...(s.followup ? [`Review ${s.followup}`] : [])]
  const subjective = sentence(s.bullets.map(b => b.text))

  const letterLines = [
    `Dear ${p.name},`,
    '',
    "Here is a summary of today's visit:",
    ...s.bullets.map(b => `• ${b.text.replace(/ · /g, ', ')}`),
    ...s.plans.map(x => `• ${x}`),
    ...s.orders.map(o => `• ${o} today`),
    ...(s.followup ? [`• Next visit: ${s.followup}`] : []),
  ]

  return {
    writer: 'deterministic',
    note: {
      title: `Visit · ${p.name} · ${today}`,
      soap: {
        s: subjective || 'Not recorded.',
        o: s.obs.length ? sentence(s.obs) : 'Not recorded.',
        a: s.closeAssessment ?? 'For the doctor to complete.',
        p: plan.length ? sentence(plan) : 'Not recorded.',
      },
      codes: s.coded.map(c => `${c.system} ${c.code} · ${c.name}`),
    },
    followup: s.followup && s.closeWanted('followup') ? { title: `Follow-up · ${p.name}`, when: s.followup } : undefined,
    letter: s.closeWanted('letter') ? { language: letterLanguage(), to: p.email, subject: "Summary of today's visit", body: letterLines.join('\n') } : undefined,
    orders: s.closeWanted('orders') ? s.orders.map(o => `${o} for ${p.name}`) : [],
    ...(s.consentRecord ? { consent: { ...s.consentRecord } } : {}),
  }
}
