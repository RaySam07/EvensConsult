// What one tap writes. Drafted only from what was said; the doctor signs it off.
// Claude rewrites the note and translates the letter when a key is set (see writer.ts).
import type { VisitOutputs } from '../../../packages/protocol/index'
import { caseForNote, reportSummary, usable } from './engine/reports'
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
  // The reports the patient sent go into Objective; DeepSeek's reading, tied to its evidence, into Assessment.
  const reports = s.reports ? usable(s.reports.files).map(reportSummary) : []
  const objective = [...(s.obs.length ? [sentence(s.obs)] : []), ...reports.map(r => `${r}.`)].join(' ')
  const reading = caseForNote(s.reports?.case)
  // What the patient said that the reports made important, word for word, so Subjective and Assessment agree.
  const spoken = [...new Set((s.reports?.case?.cues ?? []).filter(c => c.state !== 'waiting' && c.quote).map(c => c.quote!.trim().replace(/[.?!]+$/, '')))]
  // DeepSeek's dissection of what the patient said, in clinical words; their own words only when there is none.
  const history = s.findings.filter(f => !s.bullets.some(b => b.text.toLowerCase().startsWith(f.finding.toLowerCase())))
  const reported = history.length
    ? `${history.map(f => (f.detail ? `${f.finding} (${f.detail})` : f.finding)).join('; ')}.`
    : spoken.length ? `Patient said: ${spoken.map(q => `“${q}”`).join('; ')}.` : ''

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
        s: [subjective, reported].filter(Boolean).join(' ') || 'Not recorded.',
        o: objective || 'Not recorded.',
        // the doctor's own dictated assessment wins; DeepSeek's reading fills in when there is none
        a: s.closeAssessment ?? reading?.assessment ?? 'For the doctor to complete.',
        p: plan.length ? sentence(plan) : 'Not recorded.',
      },
      codes: s.coded.map(c => `${c.system} ${c.code} · ${c.name}`),
      ...(reading ? { trail: reading.trail } : {}),
    },
    followup: s.followup && s.closeWanted('followup') ? { title: `Follow-up · ${p.name}`, when: s.followup } : undefined,
    letter: s.closeWanted('letter') ? { language: letterLanguage(), to: p.email, subject: "Summary of today's visit", body: letterLines.join('\n') } : undefined,
    orders: s.closeWanted('orders') ? s.orders.map(o => `${o} for ${p.name}`) : [],
    ...(s.consentRecord ? { consent: { ...s.consentRecord } } : {}),
  }
}
