// LensState → the exact containers G2 draws (576 × 288, brightness 0–4).
// Every screen stays within the SDK's limit of 8 text containers, with exactly one taking input.
import type { LensState } from '../../../../packages/protocol/index'

export interface TextSpec {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  content: string
  color: number // textColor 0–4
  border?: { width: number; color: number; radius: number }
  capture?: boolean
}

export interface MenuSpec {
  name: string
  id: number
}

export interface PageSpec {
  key: string
  texts: TextSpec[]
  menu?: MenuSpec[]
}

export const MENU_IDS = { why: 1, pause: 2, end: 3, start: 4, strike: 5, verbalConsent: 6 } as const

const EMPTY = ' '

function t(id: number, name: string, x: number, y: number, w: number, h: number, content: string, color: number, extra: Partial<TextSpec> = {}): TextSpec {
  return { id, name, x, y, w, h, content: content || EMPTY, color, ...extra }
}

function fit(s: string, max: number) {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…'
}

function header(s: LensState): TextSpec[] {
  return [t(1, 'status', 16, 8, 400, 32, s.status, 2), t(2, 'clock', 480, 8, 80, 32, s.clock, 1)]
}

function bullets(s: LensState, dim = false): TextSpec[] {
  const shown = s.bullets.slice(-3)
  const colors = dim ? [1, 1, 1] : shown.length === 3 ? [2, 3, 4] : shown.length === 2 ? [3, 4] : [4]
  return [0, 1, 2].map(i => t(3 + i, `bullet${i + 1}`, 16, 52 + i * 40, 544, 40, shown[i] ? fit(shown[i].text, 36) : '', colors[i] ?? 1))
}

/** Lens-only wording for a close row. The session's CloseItem.label stays exactly as sent. */
function closeLabel(s: LensState, item: NonNullable<LensState['close']>[number]) {
  if (item.id === 'note' && s.assessment) return 'Visit note + assessment'
  // "Follow-up Tuesday 9:30 am" outgrows the 24-character column: shorten the weekday, not the time.
  if (item.id === 'followup' && item.label.length > 24) return item.label.replace(/^Follow-up (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/, (_, day: string) => `Follow-up ${day.slice(0, 3)}`)
  return item.label
}

export function layout(s: LensState): PageSpec {
  switch (s.screen) {
    case 'brief': {
      const b = s.brief
      return {
        key: 'brief',
        texts: [
          ...header(s),
          t(3, 'name', 16, 50, 544, 44, b?.name ?? '', 4),
          t(4, 'labels', 16, 104, 120, 112, (b?.rows ?? []).map(r => r[0]).join('\n'), 1),
          t(5, 'values', 136, 104, 424, 112, (b?.rows ?? []).map(r => fit(r[1], 30)).join('\n'), 3),
          t(6, 'hint', 16, 244, 544, 32, 'Tap to start the visit', 1, { capture: true }),
        ],
        // Verbal consent only while consent is still needed: a phone "no" is the patient's to reverse.
        menu: [{ name: 'Start visit', id: MENU_IDS.start }, ...(s.consent === 'needed' ? [{ name: 'Patient agreed · start', id: MENU_IDS.verbalConsent }] : [])],
      }
    }
    case 'listen': {
      const g = s.suggestion
      const menu = [
        ...(g ? [{ name: g.verb === 'Note' ? 'Why this note' : g.verb === 'Check' ? 'Why this check' : g.verb === 'Consider' ? 'Why consider this' : 'Why this question', id: MENU_IDS.why }] : []),
        ...(s.bullets.length ? [{ name: 'Strike last line', id: MENU_IDS.strike }] : []),
        { name: 'Pause listening', id: MENU_IDS.pause },
        { name: 'End visit', id: MENU_IDS.end },
      ]
      if (!g) {
        const texts = [...header(s), ...bullets(s)]
        texts[0].capture = true
        return { key: 'listen', texts, menu }
      }
      const note = g.verb === 'Note'
      return {
        key: note ? 'listen-note' : 'listen-suggest',
        texts: [
          ...header(s),
          ...bullets(s),
          t(6, 'box', 12, 196, 552, 80, '', 0, { border: { width: note ? 2 : 1, color: note ? 15 : 9, radius: 6 }, capture: true }),
          t(7, 'verb', 26, 202, 300, 28, note ? '▲ Note' : g.verb, note ? 3 : 2),
          t(8, 'text', 26, 230, 524, 40, fit(g.text, 40), note ? 4 : 3),
        ],
        menu,
      }
    }
    case 'paused': {
      const texts = [...header(s), ...bullets(s, true)]
      texts[0].capture = true
      return { key: 'paused', texts, menu: [{ name: 'Resume listening', id: MENU_IDS.pause }, { name: 'End visit', id: MENU_IDS.end }] }
    }
    case 'basis': {
      const b = s.suggestion?.basis ?? {}
      const rows: [string, string][] = []
      if (b.heard) rows.push([`Heard ${b.at ?? ''}`.trim(), b.heard])
      if (b.record) rows.push(['Record', b.record])
      if (b.risk) rows.push(['Why', b.risk])
      if (b.source) rows.push(['Source', b.source])
      return {
        key: 'basis',
        texts: [
          ...header(s),
          t(3, 'labels', 16, 50, 136, 176, rows.map(r => r[0]).join('\n'), 1),
          t(4, 'values', 152, 50, 408, 176, rows.map(r => fit(r[1], 30)).join('\n'), 3),
          t(5, 'hint', 16, 244, 544, 32, 'Tap: handled · Double tap: back', 1, { capture: true }),
        ],
      }
    }
    case 'close': {
      const items = s.close ?? []
      return {
        key: 'close',
        texts: [
          ...header(s),
          t(3, 'items', 16, 50, 334, 170, items.map(i => `▶ ${fit(closeLabel(s, i), 24)}`).join('\n'), 4),
          t(4, 'apps', 354, 50, 206, 170, items.map(i => i.app).join('\n'), 2),
          t(5, 'box', 12, 230, 552, 48, 'Tap: send all · Double: back · say edits', 3, { border: { width: 1, color: 9, radius: 6 }, capture: true }),
        ],
      }
    }
    case 'sent': {
      const lines = (s.sent ?? []).slice(0, 4).map(line => fit(line, 36))
      const failed = s.sentTitle?.includes('failed')
      return {
        key: 'sent',
        texts: [
          ...header(s),
          t(3, 'big', 16, 56, 544, 44, s.sentTitle ?? 'Sending…', 4),
          t(4, 'lines', 16, 106, 544, 132, lines.join('\n'), 3),
          t(5, 'hint', 16, 244, 544, 32, failed ? 'Tap next · swipe up to retry' : 'Tap for next patient', 1, { capture: true }),
        ],
      }
    }
    default:
      return {
        key: 'idle',
        texts: [t(1, 'status', 16, 8, 400, 32, 'Consult', 2), t(2, 'msg', 16, 112, 544, 44, s.status || 'Connecting…', 3, { capture: true })],
      }
  }
}

/** Two specs share a structure when only text and brightness differ. */
export function sameStructure(a: PageSpec, b: PageSpec) {
  if (a.key !== b.key || a.texts.length !== b.texts.length) return false
  if (JSON.stringify(a.menu ?? []) !== JSON.stringify(b.menu ?? [])) return false
  return a.texts.every((x, i) => {
    const y = b.texts[i]
    return x.id === y.id && x.x === y.x && x.y === y.y && x.w === y.w && x.h === y.h && !!x.capture === !!y.capture && JSON.stringify(x.border) === JSON.stringify(y.border)
  })
}
