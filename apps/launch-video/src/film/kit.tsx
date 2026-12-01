import React from 'react'
import { AbsoluteFill, staticFile, useCurrentFrame } from 'remotion'
import { siGmail, siGooglecalendar, siGoogledocs, siNotion, siTelegram } from 'simple-icons'
import { C, glow, HUD, MONO, SANS } from '../brand'
import { EVEN_LOGO_PATHS } from '../evenLogo'
import { clamp, hash, mix, ramp, sp } from '../motion'

/** The Even Realities wordmark, as the Consult site draws it. */
export const EvenMark: React.FC<{ height: number; color?: string }> = ({ height, color = C.text }) => (
  <svg width={(149 / 15) * height} height={height} viewBox="0 0 149 15" fill="none" style={{ color, display: 'block' }} dangerouslySetInnerHTML={{ __html: EVEN_LOGO_PATHS }} />
)

/** The stage: near-black, a slow aurora in lens green, a dot grid that fades at the edges, grain. */
export const Stage: React.FC<{ t: number; heat: number }> = ({ t, heat }) => {
  const f = useCurrentFrame()
  const x1 = 30 + 12 * Math.sin(t * 0.21)
  const y1 = 22 + 8 * Math.cos(t * 0.17)
  const x2 = 78 + 10 * Math.cos(t * 0.19)
  const y2 = 80 + 6 * Math.sin(t * 0.23)
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 55% at ${x1}% ${y1}%, rgba(${C.lensRgb}, ${0.07 + 0.08 * heat}) 0%, transparent 70%),
                       radial-gradient(50% 50% at ${x2}% ${y2}%, rgba(64, 196, 170, ${0.06 + 0.05 * heat}) 0%, transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.075) 1.2px, transparent 1.3px)',
          backgroundSize: '32px 32px',
          backgroundPosition: `${(t * 6) % 32}px 0px`,
          WebkitMaskImage: 'radial-gradient(70% 70% at 50% 50%, #000 30%, transparent 100%)',
          maskImage: 'radial-gradient(70% 70% at 50% 50%, #000 30%, transparent 100%)',
        }}
      />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)' }} />
      <AbsoluteFill
        style={{
          backgroundImage: `url(${staticFile('grain.png')})`,
          backgroundPosition: `${Math.floor(hash(f) * 512)}px ${Math.floor(hash(f + 7) * 512)}px`,
          mixBlendMode: 'overlay',
          opacity: 0.06,
        }}
      />
    </AbsoluteFill>
  )
}

/** Glass card: the surface every piece of UI sits on. */
export const card = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  position: 'absolute',
  borderRadius: 22,
  background: 'linear-gradient(180deg, rgba(255,255,255,0.075), rgba(255,255,255,0.025))',
  border: `1px solid ${C.line}`,
  boxShadow: '0 30px 80px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.09)',
  ...extra,
})

/** Section label: "01 — READS", mono, with a live dot. */
export const Label: React.FC<{ t: number; at: number; n: string; text: string; x: number; y: number; out?: number }> = ({ t, at, n, text, x, y, out = 99 }) => {
  const p = sp(t, at)
  const o = Math.min(p, 1 - ramp(t, out - 0.25, out))
  return (
    <div style={{ position: 'absolute', left: x, top: y, display: 'flex', alignItems: 'center', gap: 14, opacity: o, transform: `translateX(${(1 - p) * -24}px)`, fontFamily: MONO, fontWeight: 500, fontSize: 17, letterSpacing: '0.14em', color: C.dim, textTransform: 'uppercase' }}>
      <span style={{ width: 8, height: 8, borderRadius: 8, background: C.lens, boxShadow: glow(1) }} />
      <span style={{ color: C.lens }}>{n}</span>
      <span style={{ width: 28, height: 1, background: C.faint }} />
      <span>{text}</span>
    </div>
  )
}

/** Words that rise out of a mask, one after another: the launch-film headline. */
export const Rise: React.FC<{ t: number; at: number; text: string; size: number; weight?: number; color?: string; stagger?: number; out?: number; style?: React.CSSProperties; track?: string }> = ({
  t,
  at,
  text,
  size,
  weight = 600,
  color = C.text,
  stagger = 0.045,
  out = 99,
  style,
  track = '-0.045em',
}) => {
  const gone = ramp(t, out - 0.3, out)
  return (
    <div style={{ fontFamily: SANS, fontWeight: weight, fontSize: size, letterSpacing: track, lineHeight: 1.04, color, opacity: 1 - gone, filter: `blur(${gone * 10}px)`, ...style }}>
      {text.split(' ').map((w, i) => {
        const p = sp(t, at + i * stagger, { damping: 20, stiffness: 210 })
        return (
          <React.Fragment key={i}>
            <span style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '0.08em', marginBottom: '-0.08em' }}>
              <span style={{ display: 'inline-block', transform: `translateY(${(1 - p) * 110}%)`, opacity: clamp(p * 1.6) }}>{w}</span>
            </span>{' '}
          </React.Fragment>
        )
      })}
    </div>
  )
}

/** Brand marks for where the visit goes (Simple Icons; Slack is drawn as its channel mark, its logo is not in the set). */
const ICON: Record<string, { path?: string; hex: string; name: string }> = {
  notion: { path: siNotion.path, hex: '#ffffff', name: 'Notion' },
  telegram: { path: siTelegram.path, hex: `#${siTelegram.hex}`, name: 'Telegram' },
  calendar: { path: siGooglecalendar.path, hex: `#${siGooglecalendar.hex}`, name: 'Calendar' },
  slack: { hex: '#e01e5a', name: 'Slack' },
  gmail: { path: siGmail.path, hex: `#${siGmail.hex}`, name: 'Gmail' },
  docs: { path: siGoogledocs.path, hex: `#${siGoogledocs.hex}`, name: 'Docs' },
}

export const AppTile: React.FC<{ id: keyof typeof ICON | string; x: number; y: number; size: number; lit: number; appear: number; sent: number }> = ({ id, x, y, size, lit, appear, sent }) => {
  const ic = ICON[id]
  const s = mix(0.6, 1, appear) * (1 + 0.12 * Math.sin(Math.PI * clamp(lit)) * (lit < 1 ? 1 : 0))
  return (
    <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity: appear, transform: `scale(${s})` }}>
      <div
        style={{
          ...card({ inset: 0, borderRadius: size * 0.26 }),
          border: `1px solid ${lit > 0 ? ic.hex : C.line}`,
          boxShadow: `0 20px 50px rgba(0,0,0,0.5), 0 0 ${40 * clamp(lit)}px ${ic.hex}55, inset 0 1px 0 rgba(255,255,255,0.09)`,
        }}
      />
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        {ic.path ? (
          <svg width={size * 0.44} height={size * 0.44} viewBox="0 0 24 24">
            <path d={ic.path} fill={lit > 0 ? (id === 'notion' ? '#fff' : ic.hex) : 'rgba(255,255,255,0.86)'} />
          </svg>
        ) : (
          <span style={{ fontFamily: SANS, fontWeight: 600, fontSize: size * 0.48, lineHeight: 1, color: lit > 0 ? ic.hex : 'rgba(255,255,255,0.86)' }}>#</span>
        )}
      </div>
      <div style={{ position: 'absolute', top: size + 14, width: '100%', textAlign: 'center', fontFamily: SANS, fontWeight: 500, fontSize: 18, color: C.dim }}>{ic.name}</div>
      {sent > 0 && (
        <div style={{ position: 'absolute', right: -10, top: -10, width: 34, height: 34, borderRadius: 34, background: C.lens, display: 'grid', placeItems: 'center', transform: `scale(${sent})`, boxShadow: glow(1.2), fontFamily: SANS, fontWeight: 700, fontSize: 20, color: '#06210a' }}>✓</div>
      )}
    </div>
  )
}

export const lensFont: React.CSSProperties = { fontFamily: HUD, fontWeight: 300, color: C.lens, fontSize: 19, whiteSpace: 'nowrap' }

/** A rounded box drawn edge by edge, the way the lens draws one. */
export const DrawBox: React.FC<{ x: number; y: number; w: number; h: number; p: number; r?: number; stroke?: string; width?: number }> = ({ x, y, w, h, p, r = 8, stroke = C.lens, width = 1.5 }) => {
  const per = 2 * (w + h) - (8 - 2 * Math.PI) * r
  return (
    <svg style={{ position: 'absolute', left: x - 4, top: y - 4, overflow: 'visible' }} width={w + 8} height={h + 8}>
      <rect x={4} y={4} width={w} height={h} rx={r} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={per} strokeDashoffset={per * (1 - clamp(p))} style={{ filter: `drop-shadow(0 0 5px rgba(${C.lensRgb},0.6))` }} />
    </svg>
  )
}
