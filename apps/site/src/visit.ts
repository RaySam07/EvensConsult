// The sample consultation (invented patient). The lens events below are exactly what the
// Consult engine produces for this script (see apps/server/test/engine.test.ts).
export interface Line {
  who: 'Doctor' | 'Patient'
  text: string
  at: number // seconds into the visit
  bullets?: string[]
  note?: { verb: 'Ask' | 'Check' | 'Note'; text: string; why?: string } | null
}

export const VISIT: Line[] = [
  { at: 2, who: 'Doctor', text: 'Good morning, Mr Menon. What brings you in today?' },
  { at: 6, who: 'Patient', text: "I've had this tightness in my chest for about three days.", bullets: ['Chest tightness · 3 days'] },
  { at: 12, who: 'Doctor', text: 'When do you notice it most?' },
  { at: 15, who: 'Patient', text: 'Mostly when I climb the stairs. It gets worse on the stairs.', bullets: ['Worse on stairs'], note: { verb: 'Check', text: 'ECG', why: 'chest symptoms on exertion' } },
  { at: 21, who: 'Patient', text: 'If I sit down and rest, it eases after a few minutes.', bullets: ['Eases with rest'] },
  { at: 27, who: 'Doctor', text: 'Does the pain go into your arm or your jaw? Any shortness of breath?' },
  { at: 31, who: 'Patient', text: 'No, it stays in the middle of my chest. My breathing is fine.', bullets: ['No spread to arm or jaw', 'Breathing fine'] },
  { at: 36, who: 'Doctor', text: 'Are you taking anything for it?' },
  { at: 40, who: 'Patient', text: 'I took ibuprofen a few times this week for the pain.', bullets: ['Took ibuprofen this week'], note: { verb: 'Note', text: 'INR 3.8 · on warfarin · bleeding risk', why: 'bleeding risk · warfarin label' } },
  { at: 49, who: 'Doctor', text: "Because you're on warfarin, please stop the ibuprofen. Take paracetamol instead if you need something.", note: { verb: 'Check', text: 'ECG', why: 'chest symptoms on exertion' } },
  { at: 57, who: 'Doctor', text: "Your blood pressure is 138 over 86. I'd like an ECG today.", note: null },
  { at: 63, who: 'Doctor', text: "Come back on Tuesday morning and we'll go through the results." },
  { at: 68, who: 'Patient', text: 'Thank you, doctor.' },
]

export function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
