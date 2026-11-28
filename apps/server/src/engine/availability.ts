// Follow-up availability while the doctor is still facing the patient. Isomorphic: the zero-key
// demo checker reads an invented fixture, and the session helpers show and confirm a slot. The real
// Google Calendar freeBusy check lives in integrations/google.ts (Node only).
import busyJson from '../../../../packages/fixtures/calendar-busy.json'
import type { AvailabilityResult } from '../services'
import { findDrugs, parseFollowup } from './extract'

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }

/** Later starts tried after the requested one: three, 30 minutes apart, same day only. */
export const AVAILABILITY_STEP_MINUTES = 30
export const AVAILABILITY_LATER_STARTS = 3

export interface BusyFixture {
  durationMinutes?: number
  /** Weekday ("tuesday") to busy [start, end) pairs in clinic local time ("09:00"). */
  busy: Record<string, string[][]>
}

const pad = (n: number) => String(n).padStart(2, '0')

export function clockLabel(minutes: number) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

export function dayLabel(weekday: number) {
  const day = WEEKDAYS[((weekday % 7) + 7) % 7]
  return day.charAt(0).toUpperCase() + day.slice(1, 3)
}

function minutesOf(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** The requested start, then up to three later starts in 30-minute steps that stay on the same day. */
export function candidateStarts(first: number) {
  return Array.from({ length: AVAILABILITY_LATER_STARTS + 1 }, (_, k) => first + k * AVAILABILITY_STEP_MINUTES).filter(m => m < 24 * 60)
}

/** The lens result for a set of candidate starts: is the requested one free, and if not, the first free later one. */
export function slotResult(weekday: number, starts: number[], isFree: (start: number) => boolean, source: AvailabilityResult['source']): AvailabilityResult {
  const free = isFree(starts[0])
  const next = free ? undefined : starts.slice(1).find(isFree)
  return { requested: `${dayLabel(weekday)} ${clockLabel(starts[0])}`, free, ...(next === undefined ? {} : { suggestion: clockLabel(next) }), source }
}

/**
 * Weekday and start minute of a spoken follow-up, resolved the way integrations/google.ts
 * resolveFollowup does (clinic timezone; morning 09:00, afternoon 14:00, evening 18:00) without
 * pulling that Node-only module into the browser.
 */
export function followupSlot(when: string, now = new Date(), tz = 'Asia/Dubai') {
  const lower = when.toLowerCase()
  const today = WEEKDAYS.indexOf(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(now).toLowerCase())
  let offset = 0
  if (lower.includes('tomorrow')) offset = 1
  else if (lower.includes('next week')) offset = 7
  else {
    const inN = lower.match(/\bin\s+(\d+|one|two|three|four|five|six|seven)\s+(days?|weeks?)\b/)
    if (inN) offset = (Number(inN[1]) || NUMBER_WORDS[inN[1]] || 0) * (inN[2].startsWith('week') ? 7 : 1)
    else {
      const day = WEEKDAYS.findIndex(d => lower.includes(d))
      if (day >= 0) offset = (day - today + 7) % 7 || 7
    }
  }
  const exact12 = lower.match(/\b(\d{1,2}):([0-5]\d)\s*(am|pm)\b/)
  const exact24 = exact12 ? undefined : lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)
  let hour = lower.includes('afternoon') ? 14 : lower.includes('evening') ? 18 : 9
  let minute = 0
  if (exact12) {
    hour = (Number(exact12[1]) % 12) + (exact12[3] === 'pm' ? 12 : 0)
    minute = Number(exact12[2])
  } else if (exact24) {
    hour = Number(exact24[1])
    minute = Number(exact24[2])
  }
  return { weekday: (today + offset) % 7, minutes: hour * 60 + minute }
}

/** Zero-key demo checker: busy blocks come from packages/fixtures/calendar-busy.json and the result says Demo. */
export function demoAvailability(opts: { tz?: string; now?: () => Date; busy?: BusyFixture } = {}) {
  const fixture: BusyFixture = opts.busy ?? busyJson
  const duration = fixture.durationMinutes ?? 60
  return async (when: string): Promise<AvailabilityResult | undefined> => {
    const slot = followupSlot(when, opts.now?.() ?? new Date(), opts.tz || 'Asia/Dubai')
    const blocks = (fixture.busy[WEEKDAYS[slot.weekday]] ?? []).map(([a, b]) => [minutesOf(a), minutesOf(b)] as const)
    const isFree = (start: number) => !blocks.some(([a, b]) => start < b && start + duration > a)
    return slotResult(slot.weekday, candidateStarts(slot.minutes), isFree, 'Demo')
  }
}

/** What the lens says, without its "● " prefix: "Tue 09:00 busy · 09:30 free". */
export function availabilityText(r: AvailabilityResult) {
  if (r.free) return `${r.requested} free`
  return r.suggestion ? `${r.requested} busy · ${r.suggestion} free` : `${r.requested} busy`
}

/** "Tuesday morning" → "Tuesday", "Next week 10:00 am" → "Next week": the day a confirmed time attaches to. */
export function followupDay(when: string) {
  return when.replace(/\s+(?:morning|afternoon|evening|\d{1,2}:\d{2}(?:\s*[ap]m)?)$/i, '')
}

const EXPLICIT_CLOCK = /\b\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)\b|\b\d{1,2}:[0-5]\d\b/
const OTHER_DAY = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|tonight|next week)\b/
// "Take it at 8 pm" is a dosing time, not the appointment.
const DOSING = /\b(take|takes|taking|tablets?|pills?|capsules?|doses?|mg|milligrams?|daily|nightly|twice)\b/

/**
 * A doctor's "9:30 then" or "let's do 9:30" while a slot is on the lens: the follow-up day plus that
 * clock time, read with parseFollowup. Undefined unless the line holds an explicit clock time for
 * that same day and the parsed follow-up carries it.
 */
export function confirmedFollowup(day: string, line: string) {
  let lower = line.toLowerCase().replace(/\b([ap])\.\s?m\.?/g, '$1m')
  if (!EXPLICIT_CLOCK.test(lower) || DOSING.test(lower) || findDrugs(lower).length) return undefined
  const named = lower.match(OTHER_DAY)?.[1]
  if (named && !day.toLowerCase().includes(named)) return undefined
  // A bare clock time reads as the clinic-day hour, the same rule the extractor uses for "at 2".
  lower = lower.replace(/\b(\d{1,2}):([0-5]\d)\b(?!\s*(?:am|pm)\b)/, (_, h: string, m: string) => {
    const hour = Number(h)
    if (hour >= 1 && hour <= 12) return `${hour}:${m} ${hour >= 8 && hour <= 11 ? 'am' : 'pm'}`
    return `at ${hour}:${m}`
  })
  const when = parseFollowup(`${day} ${lower}`)
  return when && /\d/.test(when) ? when : undefined
}
