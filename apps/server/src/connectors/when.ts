// "Tuesday morning", "Next week", "In 2 weeks" → the follow-up's start time, in the clinic's local time.
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const HOURS: Record<string, number> = { morning: 9, afternoon: 14, evening: 17 }

export function followupDate(said: string, from = new Date()): Date | undefined {
  const s = said.toLowerCase()
  const hour = HOURS[s.match(/\b(morning|afternoon|evening)\b/)?.[1] ?? 'morning']
  const at = (d: Date) => {
    const x = new Date(d)
    x.setHours(hour, 0, 0, 0)
    return x
  }
  const day = DAYS.findIndex(d => s.includes(d))
  if (day >= 0) {
    const x = new Date(from)
    const ahead = (day - x.getDay() + 7) % 7 || 7 // "Tuesday" said on a Tuesday means next week's
    x.setDate(x.getDate() + ahead)
    return at(x)
  }
  if (/\bnext week\b/.test(s)) {
    const x = new Date(from)
    x.setDate(x.getDate() + 7)
    return at(x)
  }
  const n = s.match(/\bin (\d+) (day|days|week|weeks)\b/)
  if (n) {
    const x = new Date(from)
    x.setDate(x.getDate() + Number(n[1]) * (n[2].startsWith('week') ? 7 : 1))
    return at(x)
  }
  if (/\btomorrow\b/.test(s)) {
    const x = new Date(from)
    x.setDate(x.getDate() + 1)
    return at(x)
  }
}
