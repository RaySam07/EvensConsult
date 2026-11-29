// What one tap writes. Drafted only from what was said; the doctor signs it off.
// The patient letter is written in their own language by DeepSeek when an OpenRouter key is set (llm/letter.ts);
// otherwise Claude rewrites the note and translates the letter when a key is set (see writer.ts).
import type { VisitOutputs } from '../../../packages/protocol/index'
import { caseForNote, reportSummary, usable } from './engine/reports'
import { sameSymptom } from './engine/live'
import { followupCalendar } from './engine/availability'

/** The follow-up with its real date and a one-click link that puts it in Google Calendar. */
function followupOut(title: string, when: string, tz = 'Asia/Dubai') {
  const cal = followupCalendar(when, title, new Date(), tz)
  return { title, when, label: cal.label, calendarUrl: cal.url }
}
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

/** The investigator's leads, for the doctor: possible causes to rule out, then medicine and safety points. Never in the patient's letter. */
function assessment(s: Session): string {
  const leads = s.insights().filter(i => !i.id.startsWith('id:') && i.verb !== 'Ask')
  if (!leads.length) return 'For the doctor to complete.'
  const line = (t: string) => t.replace(/ · /g, ': ')
  const consider = leads.filter(i => i.verb === 'Consider' || /^[A-Z][^·]*\? ·/.test(i.text))
  const rest = leads.filter(i => !consider.includes(i))
  const parts: string[] = []
  if (consider.length) parts.push(`To confirm or rule out (raised by Consult, not a diagnosis): ${consider.map(i => line(i.text)).join('; ')}.`)
  if (rest.length) parts.push(`Medicines and safety: ${rest.map(i => `${line(i.text)}${i.state === 'resolved' ? ' (addressed)' : ''}`).join('; ')}.`)
  return parts.join(' ')
}

/**
 * The plan of action, for the doctor to confirm before signing: what they agreed, the next steps for each
 * lead raised (the rule's source, this patient's version), what is still open, and the safety-net words.
 */
export function planOfAction(s: Session): string {
  const lower = (t: string) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t)
  const agreed = [...s.plans.map(lower), ...s.orders.map(o => `${o} today`), ...(s.followup ? [`review ${/^(In|Next|Tomorrow)\b/.test(s.followup) ? lower(s.followup) : s.followup}`] : [])]
  const leads = s.insights().filter(i => !i.id.startsWith('id:') && i.state !== 'handled')
  const head = (t: string) => t.split(' · ')[0].replace(/\?$/, '')
  const steps = leads.filter(i => i.plan && i.verb !== 'Ask').map(i => `${head(i.text)}: ${i.plan}${i.state === 'resolved' ? ' (acted on)' : ''}`)
  const open = leads.filter(i => i.state !== 'resolved').map(i => (i.verb === 'Ask' ? `not asked: ${i.text}` : i.plan ? undefined : `${i.text.replace(/ · /g, ', ')}`)).filter(Boolean)
  const safety = [...new Set(leads.map(i => i.safetynet).filter(Boolean))]
  const out: string[] = []
  out.push(agreed.length ? `Agreed: ${sentence(agreed)}` : 'Agreed: nothing recorded yet.')
  if (steps.length) out.push(`Next steps to confirm (NICE/BNF, raised by Consult): ${steps.join('. ')}.`)
  if (open.length) out.push(`Still open: ${open.join('; ')}.`)
  if (safety.length) out.push(`Safety-net to give: ${safety.join('; ')}.`)
  return out.join(' ')
}

/** What was taken from each document or photo, and how it was read, so the doctor checks it against the original. */
export function documentsLine(s: Session): string {
  const docs = s.documents.filter(d => d.status === 'read' || d.status === 'photo' || d.status === 'other-patient')
  if (!docs.length) return ''
  const one = (d: (typeof docs)[number]) =>
    d.status === 'photo' ? 'photo attached, not interpreted' : d.status === 'other-patient' ? `${d.label} names someone else, not used` : `${d.label}: ${d.lines.join('; ')}`
  const live = docs.find(d => d.by === 'live')
  const by = live ? `Read by ${live.model?.startsWith('deepseek') ? 'DeepSeek' : 'Claude'} (${live.model ?? 'model'}) from the document` : docs.some(d => d.by === 'mock') ? 'Recorded demo reading' : ''
  return `Documents: ${docs.map(one).join('. ')}.${by ? ` ${by}; check against the original.` : ''}`
}

/** Leads raised and not yet acted on (the close screen shows the count). */
export function openLeads(s: Session): number {
  return s.insights().filter(i => !i.id.startsWith('id:') && (i.state === 'showing' || i.state === 'waiting') && i.verb !== 'Ask').length
}

export function buildOutputs(s: Session): VisitOutputs {
  const p = s.patient
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const subjective = sentence(s.bullets.filter(b => b.id !== 'b0' && !/^Welcome/.test(b.text)).map(b => b.text))
  // The reports the patient sent go into Objective; DeepSeek's reading, tied to its evidence, into Assessment.
  const reports = s.reports ? usable(s.reports.files).map(reportSummary) : []
  const objective = [...(s.obs.length ? [sentence(s.obs)] : []), ...reports.map(r => `${r}.`)].join(' ')
  const reading = caseForNote(s.reports?.case)
  // What the patient said that the reports made important, word for word, so Subjective and Assessment agree.
  const spoken = [...new Set((s.reports?.case?.cues ?? []).filter(c => c.state !== 'waiting' && c.quote).map(c => c.quote!.trim().replace(/[.?!]+$/, '')))]
  // DeepSeek's dissection of what the patient said, in clinical words; their own words only when there is none.
  const history = s.findings.filter(f => !s.bullets.some(b => sameSymptom(f.finding, b.text)))
  const reported = history.length
    ? `${history.map(f => (f.detail ? `${f.finding} (${f.detail})` : f.finding)).join('; ')}.`
    : spoken.length ? `Patient said: ${spoken.map(q => `“${q}”`).join('; ')}.` : ''

  // the plain letter, used when no personal letter was written (no key, or it was not grounded).
  // When Claude translates it, it is main's summary format, which the writer validates line by line;
  // when it goes as written, it also carries the safety-net words.
  const safety = s.claudeTranslatesLetter() ? [] : [...new Set(s.insights().flatMap(i => (i.safetynet && i.state !== 'handled' ? [i.safetynet] : [])))]
  const letterLines = [
    // a walk-in's name is the first name they gave us ("Dear Rayan,")
    `Dear ${p.name},`,
    '',
    "Here is a summary of today's visit:",
    // lens-only lines (the greeting, "Lab report read") are not news to the patient
    ...s.bullets.filter(b => !/^Welcome|^.+ read$/.test(b.text)).map(b => `• ${b.text.replace(/ · /g, ', ')}`),
    ...s.plans.map(x => `• ${x}`),
    ...s.orders.map(o => `• ${o} today`),
    ...(s.followup ? [`• Next visit: ${s.followup}`] : []),
    ...(safety.length ? ['', 'Please get help straight away if:', ...safety.map(x => `• ${x.charAt(0).toUpperCase()}${x.slice(1)}`)] : []),
  ]
  const own = s.personalLetter

  return {
    writer: 'deterministic',
    note: {
      points: (({ when: _when, ...points }) => points)(s.noteData(new Date())),
      title: `Visit · ${p.name} · ${today}`,
      soap: {
        s: [subjective, reported].filter(Boolean).join(' ') || 'Not recorded.',
        o: [objective, documentsLine(s)].filter(Boolean).join(' ') || 'Not recorded.',
        // the doctor's own dictated assessment wins; otherwise DeepSeek's reading of the reports and the leads
        // Consult raised, for the doctor to confirm
        a: s.closeAssessment ?? ([reading?.assessment, assessment(s)].filter(x => x && x !== 'For the doctor to complete.').join(' ') || 'For the doctor to complete.'),
        p: planOfAction(s),
      },
      codes: s.coded.map(c => `${c.system} ${c.code} · ${c.name}`),
      ...(reading ? { trail: reading.trail } : {}),
    },
    followup: s.followup && s.closeWanted('followup') ? followupOut(`Follow-up · ${p.name}`, s.followup, s.clinicTz()) : undefined,
    letter: !s.closeWanted('letter')
      ? undefined
      : own
        ? { language: own.language, to: p.email, subject: own.subject, body: own.body }
        : { language: letterLanguage(), to: p.email, subject: "Summary of today's visit", body: letterLines.join('\n') },
    orders: s.closeWanted('orders') ? s.orders.map(o => `${o} for ${p.name}`) : [],
    ...(s.consentRecord ? { consent: { ...s.consentRecord } } : {}),
  }
}
