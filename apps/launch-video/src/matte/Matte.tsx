// The green matte film. A speck of light opens into a slowly turning galaxy of green; three questions
// state the problem; the product appears as light inside it (words, a holographic report, threads, the
// lens); the visit travels on comet trails to the apps it goes to; "+1 Doctor"; "Welcome to Even Consult".
// With `withDemo`, it hands straight over to the 2-minute demo instead of fading out.
import { loadFont as loadHanken } from '@remotion/google-fonts/HankenGrotesk'
import React from 'react'
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion'
import { siGooglecalendar, siNotion, siTelegram } from 'simple-icons'
import { C, glow, HUD, MONO } from '../brand'
import { DrawBox, EvenMark, lensFont } from '../film/kit'
import { clamp, EASE, EASE_IN, EASE_IO, FPS, H, hash, mix, ramp, W } from '../motion'
import cues from './cues.json'

// the light, tightly tracked type of the Even site (apps/site uses Hanken Grotesk for it)
const EVEN = loadHanken('normal', { weights: ['200', '300', '400'], subsets: ['latin'] }).fontFamily
export const INTRO_SECONDS = cues.seconds
type Line = { text: string; at: number; dur: number; words: number[] }
const LN = cues.lines as unknown as Record<string, Line>

// ---------------------------------------------------------------- the galaxy
type Key = { t: number; spread: number; light: number; glitter: number; cols: string[] }
const BRIGHT = ['#e9ffe4', '#9dffb0', '#c8f0ff', '#ffffff', '#7dff6e', '#b9ffd0', '#e0fff0', '#a8e8c8']
const DEEP = ['#0c2414', '#6fa86a', '#7fb3c6', '#123a22', '#7dff6e', '#0a1f16', '#b9dcc2', '#2f7a62']
const MID = ['#123a20', '#8fcf88', '#94c4d8', '#1f5a3a', '#9dffb0', '#0d2d22', '#cdebd2', '#4fa07f']
const TEAL = ['#0f3a34', '#4f9a7a', '#7fb6cc', '#1d5a48', '#7dff6e', '#0c2c2c', '#b0dccc', '#3a7a8a']
const NIGHT = ['#0b2412', '#1f5a2c', '#2a6b40', '#0a1f18', '#3a8a40', '#0f2a18', '#2b5f4a', '#16402a']
const PEAK = ['#2f7a40', '#b8ff9e', '#a8d8ea', '#6fe060', '#e9ffe4', '#1f5a3c', '#ffe4c0', '#7fd0a0']
const KEYS: Key[] = [
  { t: 0.0, spread: 0.035, light: 0.9, glitter: 0.0, cols: BRIGHT },
  { t: 0.6, spread: 0.06, light: 1.0, glitter: 0.25, cols: BRIGHT },
  { t: 1.4, spread: 0.42, light: 0.42, glitter: 0.55, cols: MID },
  { t: 3.4, spread: 1.0, light: 0.6, glitter: 0.75, cols: DEEP },
  { t: cues.listens.at, spread: 1.05, light: 0.64, glitter: 1.0, cols: MID },
  { t: cues.reads.at, spread: 1.0, light: 0.46, glitter: 0.8, cols: DEEP },
  { t: cues.connects.at, spread: 1.0, light: 0.44, glitter: 0.8, cols: NIGHT },
  { t: cues.connects.conclude, spread: 0.95, light: 0.42, glitter: 0.8, cols: NIGHT },
  { t: cues.connects.converge - 0.25, spread: 0.85, light: 0.4, glitter: 0.7, cols: TEAL },
  { t: cues.connects.converge + 0.1, spread: 0.04, light: 1.2, glitter: 0.2, cols: BRIGHT },
  { t: cues.lens.at + 0.6, spread: 0.6, light: 0.34, glitter: 0.4, cols: NIGHT },
  { t: cues.lens.out - 0.2, spread: 0.7, light: 0.38, glitter: 0.5, cols: NIGHT },
  { t: cues.writes.at + 0.6, spread: 1.0, light: 0.52, glitter: 0.85, cols: MID },
  { t: cues.az.at, spread: 1.0, light: 0.5, glitter: 0.85, cols: MID },
  { t: cues.az.at + 0.7, spread: 1.1, light: 0.46, glitter: 0.9, cols: DEEP },
  { t: cues.plus.hit - 0.4, spread: 1.1, light: 0.5, glitter: 0.9, cols: MID },
  { t: cues.plus.hit, spread: 1.15, light: 0.84, glitter: 1.0, cols: PEAK },
  { t: cues.welcome.at, spread: 1.0, light: 0.72, glitter: 0.6, cols: MID },
]

const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const lerpHex = (a: string, b: string, p: number) => {
  const x = hex(a)
  const y = hex(b)
  return `rgb(${x.map((v, i) => Math.round(mix(v, y[i], p))).join(',')})`
}

function keyAt(t: number) {
  let i = 0
  while (i < KEYS.length - 1 && KEYS[i + 1].t <= t) i++
  const a = KEYS[i]
  const b = KEYS[Math.min(i + 1, KEYS.length - 1)]
  const p = b === a ? 0 : EASE_IO(clamp((t - a.t) / (b.t - a.t)))
  return { spread: mix(a.spread, b.spread, p), light: mix(a.light, b.light, p), glitter: mix(a.glitter, b.glitter, p), cols: a.cols.map((c, k) => lerpHex(c, b.cols[k], p)) }
}

const BLOBS = Array.from({ length: 9 }, (_, i) => ({
  ox: (hash(i + 1) - 0.5) * 1.15,
  oy: (hash(i + 2) - 0.5) * 0.95,
  ax: 0.12 + 0.18 * hash(i + 3),
  ay: 0.1 + 0.14 * hash(i + 4),
  sp: 0.12 + 0.18 * hash(i + 5),
  ph: hash(i + 6) * 6.28,
  size: 0.45 + 0.65 * hash(i + 7),
}))

const STARS = Array.from({ length: 420 }, (_, i) => ({
  r: Math.sqrt(hash(i * 3 + 1)) * 1.25,
  a: hash(i * 3 + 2) * Math.PI * 2,
  z: hash(i * 3 + 3),
}))

const GLITTER = Array.from({ length: 170 }, (_, i) => ({
  x: (hash(i * 7 + 1) - 0.5) * 2,
  y: (hash(i * 7 + 2) - 0.5) * 2,
  z: hash(i * 7 + 3),
  s: hash(i * 7 + 4),
  shard: hash(i * 7 + 5) < 0.32,
  rot: hash(i * 7 + 6) * 180,
  col: ['#ffffff', '#e4ffdc', '#c9f0ff', '#9dffb0', '#ffeacc'][Math.floor(hash(i * 7 + 7) * 5)],
}))

/** The whole sky turns slowly and the camera keeps drifting in: nothing is ever still. */
const Galaxy: React.FC<{ t: number }> = ({ t }) => {
  const k = keyAt(t)
  const cx = W / 2
  const cy = H / 2
  const turn = t * 1.6 // degrees
  const push = 1.18 + 0.05 * Math.sin(t * 0.21)
  return (
    <AbsoluteFill style={{ background: '#040705', overflow: 'hidden' }}>
      {/* stars: far, slow, turning with the sky */}
      <AbsoluteFill style={{ transform: `rotate(${turn * 0.6}deg) scale(${push})`, opacity: mix(0.25, 1, clamp(k.spread)) }}>
        {STARS.map((s, i) => {
          const a = s.a + t * (0.012 + 0.02 * s.z)
          const x = cx + Math.cos(a) * s.r * W * 0.62
          const y = cy + Math.sin(a) * s.r * H * 0.75
          const size = 0.6 + 1.8 * s.z * s.z
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + 1.7 * s.z) + i))
          return <div key={i} style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size, background: '#f2fff0', opacity: (0.25 + 0.6 * s.z) * tw, boxShadow: s.z > 0.8 ? `0 0 ${size * 4}px rgba(220,255,220,0.8)` : 'none' }} />
        })}
      </AbsoluteFill>
      {/* the nebula: our greens, breathing and turning */}
      <AbsoluteFill style={{ transform: `rotate(${turn}deg) scale(${push})` }}>
        {BLOBS.map((b, i) => {
          const x = cx + k.spread * W * (b.ox + b.ax * Math.sin(t * b.sp + b.ph))
          const y = cy + k.spread * H * (b.oy + b.ay * Math.cos(t * b.sp * 0.8 + b.ph))
          const size = Math.max(40, k.spread * W * b.size)
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: x - size / 2,
                top: y - size / 2,
                width: size,
                height: size,
                borderRadius: '50%',
                background: `radial-gradient(circle, ${k.cols[i % k.cols.length]} 0%, transparent 68%)`,
                filter: `blur(${mix(6, 60, clamp(k.spread))}px)`,
                mixBlendMode: 'screen',
                opacity: k.light * (0.5 + 0.4 * hash(i + 9)),
              }}
            />
          )
        })}
        {/* a dark dust lane gives the light depth */}
        <div style={{ position: 'absolute', left: -200, top: cy - 120, width: W + 400, height: 240, background: 'radial-gradient(50% 50% at 50% 50%, rgba(2,6,3,0.55), transparent)', transform: `rotate(${-18 + 4 * Math.sin(t * 0.1)}deg)`, filter: 'blur(30px)', opacity: clamp(k.spread) * 0.8 }} />
      </AbsoluteFill>
      {/* glitter: near, drifting toward us, in and out of focus */}
      {GLITTER.map((g, i) => {
        const z = (g.z + t * 0.035) % 1
        const s = 0.35 + 1.5 * z
        const spread = Math.max(0.05, k.spread)
        const x = cx + g.x * W * 0.55 * spread * s + Math.sin(t * 0.3 + i) * 8
        const y = cy + g.y * H * 0.55 * spread * s + Math.cos(t * 0.25 + i) * 6
        const size = (1.3 + 2.6 * g.s) * s
        const o = k.glitter * (0.45 + 0.55 * Math.abs(Math.sin(t * (0.8 + 2.2 * g.s) + i))) * Math.sin(Math.PI * z)
        if (o < 0.02) return null
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: g.shard ? size * 3.2 : size,
              height: size,
              borderRadius: g.shard ? '40%' : '50%',
              background: g.col,
              transform: `rotate(${g.rot + t * 6}deg)`,
              boxShadow: `0 0 ${size * 3}px ${g.col}`,
              filter: `blur(${Math.abs(z - 0.55) * 6}px)`,
              opacity: o,
            }}
          />
        )
      })}
    </AbsoluteFill>
  )
}

// ---------------------------------------------------------------- the apps the visit goes to, drifting in the sky
const SLACK = (
  <g>
    {[0, 90, 180, 270].map(r => (
      <g key={r} transform={`rotate(${r} 12 12)`}>
        <rect x={12.9} y={2.2} width={2.7} height={8.6} rx={1.35} />
        <rect x={16.3} y={8.1} width={2.7} height={2.7} rx={1.2} />
      </g>
    ))}
  </g>
)
type App = { id: string; name: string; path?: string; home: [number, number, number]; ring?: [number, number] }
const APPS: App[] = [
  { id: 'notion', name: 'Notion', path: siNotion.path, home: [0.12, 0.2, 0.9], ring: [560, 700] },
  { id: 'telegram', name: 'Telegram', path: siTelegram.path, home: [0.86, 0.26, 1.1], ring: [826, 770] },
  { id: 'calendar', name: 'Calendar', path: siGooglecalendar.path, home: [0.2, 0.8, 0.8], ring: [1094, 770] },
  { id: 'slack', name: 'Slack', home: [0.84, 0.78, 1.0], ring: [1360, 700] },
]

const Apps: React.FC<{ t: number }> = ({ t }) => {
  const Wr = cues.writes
  const come = ramp(t, Wr.at - 0.2, Wr.at + 0.9, EASE_IO) * (1 - ramp(t, Wr.out - 0.3, Wr.out + 0.3, EASE_IO))
  const base = mix(0.04, 0.12, ramp(t, cues.listens.at, cues.listens.at + 1)) * (1 - ramp(t, cues.connects.conclude, cues.connects.conclude + 0.4)) + 0.12 * ramp(t, Wr.at - 0.1, Wr.at + 0.5) * (1 - ramp(t, cues.welcome.at - 0.4, cues.welcome.at + 0.1))
  return (
    <AbsoluteFill>
      {APPS.map((a, i) => {
        const drift = t * 0.05 + i
        const hx = a.home[0] * W + Math.sin(drift) * 40
        const hy = a.home[1] * H + Math.cos(drift * 0.8) * 26
        const ring = a.ring && come > 0
        const x = ring ? mix(hx, a.ring![0], come) : hx
        const y = ring ? mix(hy, a.ring![1], come) : hy
        const k = OUTS.findIndex(o => o.app === a.id)
        const hit = k >= 0 && t >= Wr.sent[k] ? Math.exp(-(t - Wr.sent[k]) * 1.8) : 0
        const done = k >= 0 ? ramp(t, Wr.sent[k], Wr.sent[k] + 0.4) * (1 - ramp(t, Wr.out - 0.3, Wr.out)) : 0
        const size = (ring ? mix(64 * a.home[2], 96, come) : 64 * a.home[2]) * (1 + 0.15 * hit)
        const o = Math.max(base, ring ? mix(base, 0.55 + 0.4 * done, come) : base) + 0.4 * hit
        if (o < 0.01) return null
        return (
          <div key={a.id} style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity: Math.min(1, o), filter: `drop-shadow(0 0 ${8 + 30 * hit}px rgba(220,255,220,${0.4 + 0.5 * hit}))` }}>
            <svg width={size} height={size} viewBox="0 0 24 24" fill="#ffffff">
              {a.path ? <path d={a.path} /> : SLACK}
            </svg>
            {ring && (
              <div style={{ position: 'absolute', top: size + 16, left: -70, width: size + 140, textAlign: 'center', fontFamily: EVEN, fontWeight: 400, fontSize: 25, color: '#fff', opacity: come * 0.95, textShadow: '0 0 2px rgba(0,0,0,0.5)' }}>
                {a.name}
                <span style={{ color: '#fff', opacity: done, marginLeft: 8 }}>✓</span>
              </div>
            )}
          </div>
        )
      })}
    </AbsoluteFill>
  )
}

// ---------------------------------------------------------------- the end card: matte banner
const Banner: React.FC<{ t: number; o: number }> = ({ t, o }) => {
  if (o <= 0.005) return null
  const dx = Math.sin(t * 0.2) * 4
  const k = 0.32 + 0.04 * Math.sin(t * 0.35)
  const map = (u: number, v: number): [number, number] => [W / 2 + (u * (1 + k * v * v) * W) / 2, H / 2 + (v * (1 + k * 0.6 * u * u) * H) / 2]
  const lines: string[] = []
  for (const u of [0.46, 0.6, 0.74, 0.88, 1.02]) {
    for (const sgn of [-1, 1]) {
      const pts: string[] = []
      for (let v = -1.25; v <= 1.25; v += 0.05) pts.push(map(sgn * u, v).map(n => n.toFixed(1)).join(','))
      lines.push(pts.join(' '))
    }
  }
  return (
    <AbsoluteFill style={{ opacity: o }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(65% 90% at ${8 + dx}% 92%, #0f2a14 0%, transparent 70%),
                       radial-gradient(55% 75% at ${38 - dx}% 58%, #6f9a5a 0%, transparent 72%),
                       radial-gradient(60% 80% at ${82 + dx}% 22%, #9ec3d6 0%, transparent 70%),
                       radial-gradient(40% 50% at 64% 70%, #4f8a6a 0%, transparent 75%),
                       linear-gradient(110deg, #1b3a1f 0%, #4f7a48 45%, #8fb4c4 100%)`,
        }}
      />
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: 0.3 }}>
        {lines.map((p, i) => (
          <polyline key={i} points={p} fill="none" stroke="#ffffff" strokeWidth={1.2} />
        ))}
      </svg>
    </AbsoluteFill>
  )
}

/** Matte grain: fine, refreshed every other frame (it reads the same and the file stays sane). */
const Grain: React.FC<{ amount: number }> = ({ amount }) => {
  const f = Math.floor(useCurrentFrame() / 2)
  const pos = (n: number) => `${Math.floor(hash(f + n) * 384)}px ${Math.floor(hash(f + n + 50) * 384)}px`
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile('grain-fine.png')})`, backgroundPosition: pos(1), backgroundSize: '576px 576px', mixBlendMode: 'soft-light', opacity: amount }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 50%, rgba(0,0,0,0.5) 100%)' }} />
    </AbsoluteFill>
  )
}

// ---------------------------------------------------------------- type
const Say: React.FC<{ t: number; at: number; out?: number; text: string; size: number; weight?: number; color?: string; stagger?: number; words?: number[]; style?: React.CSSProperties }> = ({
  t,
  at,
  out = 99,
  words,
  text,
  size,
  weight = 300,
  color = '#ffffff',
  stagger = 0.075,
  style,
}) => {
  const gone = ramp(t, out - 0.45, out, EASE_IN)
  return (
    <div style={{ fontFamily: EVEN, fontWeight: weight, fontSize: size, letterSpacing: '-0.03em', lineHeight: 1.12, color, opacity: 1 - gone, filter: `blur(${gone * 12}px)`, transform: `translateY(${-gone * 10}px)`, textShadow: '0 0 2px rgba(0,0,0,0.45), 0 2px 24px rgba(0,0,0,0.5)', ...style }}>
      {text.split(' ').map((w, i) => {
        const w0 = words && words.length === text.split(' ').length ? words[i] - 0.06 : at + i * stagger
        const p = ramp(t, w0, w0 + (words ? 0.5 : 0.9))
        return (
          <React.Fragment key={i}>
            <span style={{ display: 'inline-block', opacity: p, filter: `blur(${(1 - p) * 14}px)`, transform: `translateY(${(1 - p) * 0.25}em)` }}>{w}</span>{' '}
          </React.Fragment>
        )
      })}
    </div>
  )
}

const Head: React.FC<{ t: number; id: string; out: number }> = ({ t, id, out }) => (
  <div style={{ position: 'absolute', top: 150, width: '100%', textAlign: 'center' }}>
    <Say t={t} at={LN[id].at} words={LN[id].words} out={out} text={LN[id].text} size={66} />
  </div>
)

const lumi = (k = 1): React.CSSProperties => ({ color: '#fff', textShadow: `0 0 2px rgba(0,0,0,0.45), 0 0 ${18 * k}px rgba(255,255,255,${0.35 * k}), 0 0 ${46 * k}px rgba(255,255,255,${0.12 * k})` })

// ---------------------------------------------------------------- the product, as light
const Listens: React.FC<{ t: number }> = ({ t }) => {
  const L = cues.listens
  if (t < L.at - 0.1 || t > L.out + 0.1) return null
  const out = ramp(t, L.out - 0.4, L.out, EASE_IN)
  const spots = [
    { x: 560, y: 520, z: 0.9 },
    { x: 990, y: 640, z: 1.1 },
    { x: 1390, y: 500, z: 0.95 },
  ]
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <Head t={t} id="listens" out={L.out} />
      {/* the voice, as dust rising from the middle of the room */}
      {Array.from({ length: 70 }).map((_, i) => {
        const life = ((t - L.at) * 0.6 + hash(i + 300)) % 1
        const x = 960 + (hash(i + 301) - 0.5) * 1100
        const y = 860 - life * 420
        const o = Math.sin(Math.PI * life) * ramp(t, L.at, L.at + 0.6) * 0.8
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: 2.5, height: 2.5, borderRadius: 3, background: '#eaffe5', opacity: o, boxShadow: '0 0 8px rgba(200,255,200,0.9)' }} />
      })}
      {L.words.map((w, i) => {
        const p = ramp(t, w.at, w.at + 1.0)
        const s = spots[i]
        return (
          <div key={w.w} style={{ position: 'absolute', left: s.x, top: s.y - (t - w.at) * 10, transform: `translate(-50%,-50%) scale(${s.z * mix(0.9, 1, p)})`, opacity: p, filter: `blur(${(1 - p) * 12}px)`, textAlign: 'center' }}>
            <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 74, letterSpacing: '-0.03em', ...lumi(1) }}>{w.w}</div>
          </div>
        )
      })}
    </AbsoluteFill>
  )
}

// the lens's own type: Oxanium in lens green, with a crisp edge and a soft glow
const hud = (size: number, k = 1): React.CSSProperties => ({ fontFamily: HUD, fontWeight: 300, fontSize: size, color: C.lens, whiteSpace: 'nowrap', textShadow: `0 0 2px rgba(0,0,0,0.55), ${glow(k)}` })
const ink = (size: number, w = 300): React.CSSProperties => ({ fontFamily: EVEN, fontWeight: w, fontSize: size, color: '#fff', whiteSpace: 'nowrap', letterSpacing: '-0.02em', textShadow: '0 0 2px rgba(0,0,0,0.5), 0 2px 20px rgba(0,0,0,0.45)' })
const hudTag = (size = 17, a = 0.72): React.CSSProperties => ({ fontFamily: EVEN, fontWeight: 300, fontSize: size + 7, letterSpacing: '-0.01em', color: `rgba(255,255,255,${Math.min(1, a + 0.15)})`, whiteSpace: 'nowrap', textShadow: '0 0 2px rgba(0,0,0,0.5)' })

const LAB = [
  { name: 'INR', value: '5.4', flag: 'H', range: '2.0–3.0' },
  { name: 'Haemoglobin', value: '128', flag: 'L', range: '130–170' },
  { name: 'Platelets', value: '210', flag: '', range: '150–400' },
]

/** It reads: the page glows faintly in green while a scan runs down it, and the results type out in lens type. */
const Reads: React.FC<{ t: number }> = ({ t }) => {
  const R = cues.reads
  if (t < R.at - 0.1 || t > R.out + 0.1) return null
  const out = ramp(t, R.out - 0.4, R.out, EASE_IN)
  const doc = ramp(t, R.at, R.at + 1.1)
  const sweep = ramp(t, R.sweep[0], R.sweep[1], v => v)
  const hot = ramp(t, R.value, R.value + 0.5)
  const pulse = t >= R.value ? Math.exp(-(t - R.value) * 2.5) : 0
  const scale = 0.58
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <Head t={t} id="reads" out={R.out} />
      {/* the page, as green light */}
      <div style={{ position: 'absolute', inset: 0, perspective: 1600 }}>
        <div
          style={{
            position: 'absolute',
            left: 180,
            top: 300,
            width: 1000 * scale,
            height: 440,
            transform: `rotateY(${mix(30, 20, doc) + Math.sin(t * 0.5) * 1.5}deg) rotateX(5deg)`,
            opacity: doc * 0.75,
            filter: `blur(${(1 - doc) * 14}px)`,
            WebkitMaskImage: 'radial-gradient(80% 75% at 45% 40%, #000 55%, transparent 100%)',
            maskImage: 'radial-gradient(80% 75% at 45% 40%, #000 55%, transparent 100%)',
          }}
        >
          <Img src={staticFile('docs/menon-inr-holo.png')} style={{ width: 1000 * scale, display: 'block', opacity: 0.7, filter: 'drop-shadow(0 0 5px rgba(255,255,255,0.5))' }} />
          {t >= R.sweep[0] - 0.05 && t <= R.sweep[1] + 0.3 && (
            <div style={{ position: 'absolute', left: 0, top: sweep * 440 - 2, width: 1000 * scale, height: 3, background: '#ffffff', boxShadow: '0 0 14px rgba(255,255,255,0.9), 0 0 40px rgba(255,255,255,0.5)', opacity: 1 - ramp(t, R.sweep[1], R.sweep[1] + 0.3) }} />
          )}
        </div>
      </div>
      {/* what was read, in lens type */}
      <div style={{ position: 'absolute', left: 930, top: 330, width: 760 }}>
        <div style={{ ...hudTag(17, 0.8), opacity: ramp(t, R.at + 0.5, R.at + 1.0) }}>Riverside Pathology · 27 Nov</div>
        {LAB.map((r, i) => {
          const at = R.rows[i]
          const p = ramp(t, at, at + 0.45)
          const lit = i === 0 ? hot : 0
          return (
            <div key={r.name} style={{ position: 'relative', height: 78, marginTop: i ? 0 : 26, clipPath: `inset(-30% ${(1 - p) * 100}% -30% -60px)`, transform: `scale(${1 + 0.05 * pulse})`, transformOrigin: '0 50%' }}>
              <span style={{ ...ink(46, i === 0 ? mix(300, 400, lit) : 300), position: 'absolute', left: 0, top: 8, opacity: i === 0 ? 1 : mix(1, 0.5, hot) }}>{r.name}</span>
              <span style={{ ...ink(46, i === 0 ? mix(300, 400, lit) : 300), position: 'absolute', left: 330, top: 8, width: 110, textAlign: 'right', opacity: i === 0 ? 1 : mix(1, 0.5, hot) }}>{r.value}</span>
              {r.flag && (
                <span style={{ ...ink(24, 400), position: 'absolute', left: 462, top: 18, padding: '1px 9px', borderRadius: 7, border: `1.5px solid rgba(255,255,255,${i === 0 ? 0.45 + 0.5 * lit : 0.35})`, opacity: i === 0 ? 1 : mix(1, 0.5, hot) }}>{r.flag}</span>
              )}
              <span style={{ ...hudTag(17, 0.55), position: 'absolute', left: 530, top: 22, opacity: i === 0 ? 1 : mix(1, 0.55, hot) }}>{r.range}</span>
              {i === 0 && <span style={{ position: 'absolute', left: -34, top: 30, width: 12, height: 12, borderRadius: 12, background: '#fff', boxShadow: '0 0 14px rgba(255,255,255,0.9)', opacity: lit }} />}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

/** It thinks: the reasoning builds as one line of large, quiet type, then resolves into the lens-green answer. */
const Thinks: React.FC<{ t: number }> = ({ t }) => {
  const K = cues.connects
  if (t < K.at - 0.1 || t > K.out + 0.1) return null
  const tokens = LN.reason.text.split(' ')
  const settle = ramp(t, K.conclude - 0.1, K.conclude + 0.5) // the reasoning steps back for the answer
  const conv = ramp(t, K.converge - 0.3, K.converge, EASE_IN) // the answer becomes a point of light
  const flash = t >= K.converge ? Math.exp(-(t - K.converge) * 5) : 0
  const word = (text: string, at: number, extra: React.CSSProperties = {}) => {
    const p = ramp(t, at, at + 0.7)
    return <span style={{ display: 'inline-block', opacity: p, filter: `blur(${(1 - p) * 14}px)`, transform: `translateY(${(1 - p) * 0.2}em)`, ...extra }}>{text}</span>
  }
  const op = (text: string, at: number) => word(text, at, { color: 'rgba(255,255,255,0.45)', margin: '0 0.35em' })
  return (
    <AbsoluteFill>
      <div style={{ opacity: 1 - conv }}>
        <Head t={t} id="thinks" out={K.converge - 0.1} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: mix(430, 360, settle),
          width: '100%',
          textAlign: 'center',
          fontFamily: EVEN,
          fontWeight: 300,
          fontSize: 76,
          letterSpacing: '-0.03em',
          color: '#fff',
          opacity: mix(1, 0.42, settle) * (1 - conv),
          transform: `scale(${mix(1, 0.86, settle)})`,
          filter: `blur(${conv * 10}px)`,
          textShadow: '0 0 2px rgba(0,0,0,0.45), 0 2px 24px rgba(0,0,0,0.5)',
          whiteSpace: 'nowrap',
        }}
      >
        {tokens.map((tok, i) => <React.Fragment key={i}>{tok === '+' ? op('+', LN.reason.words[i] ?? K.at) : word(tok, LN.reason.words[i] ?? K.at)}</React.Fragment>)}
      </div>
      <div
        style={{
          position: 'absolute',
          top: mix(560, 500, conv),
          width: '100%',
          textAlign: 'center',
          opacity: 1 - conv,
          filter: `blur(${conv * 8}px)`,
          transform: `scale(${mix(1.06, 1, ramp(t, K.conclude, K.conclude + 0.9)) * mix(1, 0.1, conv)})`,
        }}
      >
        <Say t={t} at={K.conclude} words={LN.answer.words} text={LN.answer.text} size={84} weight={400} style={{ letterSpacing: '-0.035em', textShadow: '0 0 2px rgba(0,0,0,0.6), 0 0 30px rgba(0,8,4,0.7), 0 0 24px rgba(255,255,255,0.25)' }} />
      </div>
      <div style={{ position: 'absolute', left: W / 2 - 14, top: 560 - 14, width: 28, height: 28, borderRadius: 28, background: '#f2fff0', opacity: ramp(t, K.converge - 0.1, K.converge) * (1 - ramp(t, K.out - 0.25, K.out)), transform: `scale(${1 + 6 * flash})`, boxShadow: `0 0 40px ${C.lens}, 0 0 120px rgba(${C.lensRgb},0.8)` }} />
    </AbsoluteFill>
  )
}

const LENS = { w: 576, h: 288, s: 1.7 }

/** What G2 shows: green light in the air, nothing behind it. */
const Lens: React.FC<{ t: number }> = ({ t }) => {
  const Ln = cues.lens
  if (t < Ln.at - 0.1 || t > Ln.out + 0.1) return null
  const p = ramp(t, Ln.at, Ln.at + 0.9)
  const out = ramp(t, Ln.out - 0.45, Ln.out, EASE_IN)
  const box = ramp(t, Ln.land, Ln.land + 0.5)
  const flash = t >= Ln.land ? Math.exp(-(t - Ln.land) * 3) : 0
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 12}px)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(40% 34% at 50% 42%, rgba(${C.lensRgb},${0.06 + 0.16 * flash}), transparent)` }} />
      <div style={{ position: 'absolute', inset: 0, perspective: 2200 }}>
        <div
          style={{
            position: 'absolute',
            left: (W - LENS.w * LENS.s) / 2,
            top: 220,
            width: LENS.w * LENS.s,
            height: LENS.h * LENS.s,
            transform: `rotateX(${mix(18, 6, p) + Math.sin(t * 0.7) * 1.2}deg) rotateY(${Math.sin(t * 0.5) * 2}deg) scale(${mix(0.6, 1, EASE(p))})`,
            opacity: p,
            filter: `blur(${(1 - p) * 16}px)`,
          }}
        >
          <div style={{ position: 'absolute', left: 0, top: 0, width: LENS.w, height: LENS.h, transform: `scale(${LENS.s})`, transformOrigin: '0 0', textShadow: glow(1.1) }}>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 14, height: 14, borderRadius: 14, background: C.lens, boxShadow: glow(1) }} />
              Listening · R. Menon
            </div>
            <div style={{ ...lensFont, position: 'absolute', right: 30, top: 12 }}>00:12</div>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 58 }}>Nosebleeds</div>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 97 }}>Bleeding gums</div>
            {t >= Ln.land - 0.05 && <DrawBox x={14} y={196} w={548} h={78} p={box} />}
            <div style={{ position: 'absolute', left: 27, top: 205, opacity: ramp(t, Ln.land + 0.3, Ln.land + 0.6), textShadow: glow(1 + flash) }}>
              <div style={{ ...lensFont, display: 'flex', gap: 8 }}>
                <span style={{ opacity: t < Ln.land + 1.1 && Math.floor((t - Ln.land) * 6) % 2 ? 0.3 : 1 }}>▲</span> Note
              </div>
              <div style={{ ...lensFont, marginTop: 6 }}>INR 5.4 + bleeding · stop, vitamin K</div>
            </div>
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', top: 790, width: '100%', textAlign: 'center' }}>
        <Say t={t} at={LN.lens.at} words={LN.lens.words} out={Ln.out} text={LN.lens.text} size={56} />
      </div>
    </AbsoluteFill>
  )
}

const OUTS = [
  { text: 'Visit note', app: 'notion' },
  { text: 'Letter to Mr Menon', app: 'telegram' },
  { text: 'Follow-up · Mon 30 Nov', app: 'calendar' },
  { text: 'INR order · nurse', app: 'slack' },
]

/** Each part of the visit leaves as a line of light on a comet's trail and lands in its app. */
const Writes: React.FC<{ t: number }> = ({ t }) => {
  const Wr = cues.writes
  if (t < Wr.at - 0.1 || t > Wr.out + 0.1) return null
  const out = ramp(t, Wr.out - 0.4, Wr.out, EASE_IN)
  const origin: [number, number] = [W / 2, 430]
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <Head t={t} id="writes" out={Wr.out} />
      {OUTS.map((o, i) => {
        const app = APPS.find(a => a.id === o.app)!
        const start = Wr.cards[i]
        const arrive = Wr.sent[i]
        const target = app.ring!
        // out from the middle, a pause to be read, then a curve down into the app
        const show = ramp(t, start, start + 0.6)
        const fly = ramp(t, arrive - 0.4, arrive, EASE_IN)
        const hover: [number, number] = [origin[0], 470]
        const curve = (u: number): [number, number] => {
          const c: [number, number] = [hover[0] + (target[0] - hover[0]) * 0.2, target[1] - 260]
          const v = 1 - u
          return [v * v * hover[0] + 2 * v * u * c[0] + u * u * target[0], v * v * hover[1] + 2 * v * u * c[1] + u * u * target[1]]
        }
        const [x, y] = fly > 0 ? curve(fly) : [hover[0], mix(hover[1] + 30, hover[1], show)]
        const gone = t >= arrive
        return (
          <React.Fragment key={i}>
            {fly > 0 &&
              !gone &&
              Array.from({ length: 18 }).map((_, k) => {
                const u = Math.max(0, fly - (k + 1) * 0.035)
                const [tx, ty] = curve(u)
                return <div key={k} style={{ position: 'absolute', left: tx, top: ty, width: 3.5 - k * 0.15, height: 3.5 - k * 0.15, borderRadius: 4, background: '#ffffff', opacity: (1 - k / 18) * 0.85, boxShadow: '0 0 10px rgba(255,255,255,0.8)' }} />
              })}
            {!gone && (
              <div style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) scale(${mix(1, 0.3, fly)})`, opacity: show * clamp(1 - fly * 1.6), filter: `blur(${(1 - show) * 12}px)`, whiteSpace: 'nowrap', fontFamily: EVEN, fontWeight: 300, fontSize: 58, letterSpacing: '-0.02em', ...lumi(0.9) }}>
                {o.text}
              </div>
            )}
          </React.Fragment>
        )
      })}
    </AbsoluteFill>
  )
}

/** A to Z: one quiet slide. */
const AZ: React.FC<{ t: number }> = ({ t }) => {
  const Z = cues.az
  if (t < Z.at - 0.1 || t > Z.out + 0.1) return null
  return (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <Say t={t} at={LN.az1.at} words={LN.az1.words} out={Z.out} text={LN.az1.text} size={104} />
      <div style={{ height: 34 }} />
      <Say t={t} at={LN.az2.at} words={LN.az2.words} out={Z.out} text={LN.az2.text} size={46} color="rgba(255,255,255,0.86)" />
      <div style={{ height: 56 }} />
      <div style={{ display: 'flex', gap: 26, alignItems: 'center', fontFamily: EVEN, fontWeight: 300, fontSize: 22, color: 'rgba(255,255,255,0.72)', letterSpacing: '0.01em', opacity: ramp(t, Z.note, Z.note + 0.6) * (1 - ramp(t, Z.out - 0.45, Z.out)), filter: `blur(${(1 - ramp(t, Z.note, Z.note + 0.6)) * 8}px)` }}>
        {['Speech stays on this computer', 'No audio kept', 'Every line cites its source', 'The doctor decides'].map((n, i) => (
          <React.Fragment key={n}>
            {i > 0 && <span style={{ width: 4, height: 4, borderRadius: 4, background: 'rgba(255,255,255,0.5)' }} />}
            <span>{n}</span>
          </React.Fragment>
        ))}
      </div>
    </AbsoluteFill>
  )
}

const Plus: React.FC<{ t: number }> = ({ t }) => {
  const P = cues.plus
  if (t < P.at - 0.1 || t > P.out + 0.1) return null
  const p = ramp(t, P.hit - 0.15, P.hit + 0.9)
  const out = ramp(t, P.out - 0.5, P.out, EASE_IN)
  const bloom = t >= P.hit ? Math.exp(-(t - P.hit) * 1.6) : 0
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 14}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <AbsoluteFill style={{ background: `radial-gradient(40% 35% at 50% 48%, rgba(230,255,225,${0.22 * bloom}), transparent)` }} />
      <div style={{ fontFamily: EVEN, fontWeight: 200, fontSize: 236, letterSpacing: '-0.055em', lineHeight: 1, opacity: p, filter: `blur(${(1 - p) * 24}px)`, transform: `scale(${mix(1.12, 1, EASE(p))})`, color: '#fff', textShadow: '0 0 40px rgba(0,30,10,0.55), 0 0 18px rgba(220,255,220,0.5)' }}>+1 Doctor.</div>
      <div style={{ height: 28 }} />
      <Say t={t} at={LN.plus2.at} words={LN.plus2.words} out={P.out} text={LN.plus2.text} size={48} />
    </AbsoluteFill>
  )
}

const Welcome: React.FC<{ t: number; withDemo: boolean }> = ({ t, withDemo }) => {
  const Wl = cues.welcome
  if (t < Wl.at - 0.1) return null
  const lock = ramp(t, Wl.lockup, Wl.lockup + 1.1)
  // with the demo after it, the card settles upward to make room for "a real visit"
  const settle = withDemo ? ramp(t, cues.demo.bridge, cues.demo.bridge + 0.9, EASE_IO) : 0
  return (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `translateY(${-settle * 60}px)` }}>
      <Say t={t} at={Wl.line1} words={LN.welcome.words.slice(0, 2)} text="Welcome to" size={44} color="rgba(255,255,255,0.88)" />
      <div style={{ height: 26 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 34, opacity: lock, filter: `blur(${(1 - lock) * 16}px)`, transform: `scale(${mix(1.06, 1, EASE(lock))})` }}>
        <EvenMark height={52} color="#ffffff" />
        <div style={{ width: 1.5, height: 76, background: 'rgba(255,255,255,0.5)' }} />
        <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 112, letterSpacing: `${mix(0.08, -0.035, lock)}em`, color: '#fff', lineHeight: 1, marginTop: -8 }}>Consult</div>
      </div>
      <div style={{ height: 34 }} />
      <Say t={t} at={LN.tagline.at} words={LN.tagline.words} text={LN.tagline.text} size={36} color="rgba(255,255,255,0.88)" />
      {withDemo && (
        <div style={{ marginTop: 40 }}>
          <Say t={t} at={cues.demo.bridge + 0.3} text="Now, a real visit." size={26} weight={400} color="rgba(255,255,255,0.7)" style={{ letterSpacing: '0.2em', textTransform: 'uppercase' }} />
        </div>
      )}
      <div style={{ position: 'absolute', bottom: 54, fontFamily: EVEN, fontWeight: 400, fontSize: 17, letterSpacing: '0.04em', color: 'rgba(255,255,255,0.7)', opacity: ramp(t, Wl.fine, Wl.fine + 0.8) * (1 - settle) }}>
        A concept for Even G2 · Heads Up hackathon · Not an official Even Realities product
      </div>
    </AbsoluteFill>
  )
}

// ---------------------------------------------------------------- cinema: letterbox, light leaks, a shake on the big hits, a burst of light
const BOOMS = [cues.connects.converge, cues.plus.hit, cues.welcome.lockup]
const shakeAt = (t: number): [number, number] => {
  let x = 0
  let y = 0
  for (const b of BOOMS) {
    if (t < b || t > b + 0.7) continue
    const e = Math.exp(-(t - b) * 7) * 7
    x += Math.sin((t - b) * 61) * e
    y += Math.cos((t - b) * 47) * e * 0.7
  }
  return [x, y]
}

const LEAKS = [cues.questions[1].at - 0.25, cues.listens.at, cues.reads.at, cues.connects.at, cues.lens.at, cues.writes.at, cues.az.at, cues.plus.hit - 0.1, cues.welcome.at]
const TINTS = ['255,242,224', '226,255,234', '232,244,255']

/** Soft light leaks drifting across the frame at every change of scene. */
const Leaks: React.FC<{ t: number }> = ({ t }) => (
  <>
    {LEAKS.map((at, i) => {
      const p = (t - at + 0.35) / 1.4
      if (p < 0 || p > 1) return null
      const x = i % 2 ? mix(-0.35, 1.35, p) : mix(1.35, -0.35, p)
      const o = Math.sin(Math.PI * p) * 0.3
      const tint = TINTS[i % 3]
      return <div key={i} style={{ position: 'absolute', left: x * W - 700, top: -260 + (i % 3) * 140, width: 1400, height: 1400, borderRadius: '50%', background: `radial-gradient(circle, rgba(${tint},${o}) 0%, rgba(${tint},0) 60%)`, mixBlendMode: 'screen', filter: 'blur(30px)' }} />
    })}
  </>
)

/** "+1 Doctor": a burst of light from the middle of the frame. */
const Burst: React.FC<{ t: number }> = ({ t }) => {
  const h = cues.plus.hit
  if (t < h || t > h + 1.9) return null
  const u = t - h
  return (
    <>
      {Array.from({ length: 90 }).map((_, i) => {
        const a = hash(i + 700) * Math.PI * 2
        const v = 300 + 900 * hash(i + 701)
        const d = (v * (1 - Math.exp(-u * 2.2))) / 2.2
        const s = 2 + 3 * hash(i + 703)
        return <div key={i} style={{ position: 'absolute', left: W / 2 + Math.cos(a) * d, top: 520 + Math.sin(a) * d * 0.6, width: s, height: s, borderRadius: s, background: '#f4fff2', boxShadow: '0 0 10px rgba(240,255,235,0.9)', opacity: Math.exp(-u * 1.8) * (0.5 + 0.5 * hash(i + 702)) }} />
      })}
    </>
  )
}

/** Letterbox: opens from a slit around the first speck of light, lets go for the welcome card. */
const Letterbox: React.FC<{ t: number }> = ({ t }) => {
  const open = ramp(t, 0.15, 1.4, EASE_IO)
  const release = ramp(t, cues.welcome.at + 0.2, cues.welcome.at + 1.3, EASE_IO)
  const h = mix(H / 2 - 40, 96, open) * (1 - release)
  if (h < 0.5) return null
  return (
    <>
      <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: h, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, bottom: 0, width: W, height: h, background: '#000' }} />
    </>
  )
}

// ---------------------------------------------------------------- the film
export const Matte: React.FC<{ withDemo?: boolean }> = ({ withDemo = false }) => {
  const t = useCurrentFrame() / cues.fps
  const Wl = cues.welcome
  const banner = ramp(t, Wl.at, Wl.at + 1.2, EASE_IO)
  const fade = withDemo ? 0 : ramp(t, Wl.fade[0], Wl.fade[1], EASE_IO)
  const [sx, sy] = shakeAt(t)
  return (
    <AbsoluteFill style={{ background: '#040705' }}>
      <Audio src={staticFile('score-matte.wav')} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(1.012)` }}>
      <AbsoluteFill style={{ opacity: 1 - banner }}>
        <Galaxy t={t} />
      </AbsoluteFill>
      <Banner t={t} o={banner} />
      <Apps t={t} />
      <Grain amount={0.5} />
      {cues.questions.map((q, i) => (
        <div key={i} style={{ position: 'absolute', top: 470, width: '100%', textAlign: 'center' }}>
          {t > q.at - 0.1 && t < q.out + 0.1 && <Say t={t} at={q.at} out={q.out} words={LN[q.id].words} text={LN[q.id].text} size={i === 1 ? 82 : 74} />}
        </div>
      ))}
      <Listens t={t} />
      <Reads t={t} />
      <Thinks t={t} />
      <Lens t={t} />
      <Writes t={t} />
      <AZ t={t} />
      <Plus t={t} />
      <Welcome t={t} withDemo={withDemo} />
      <Burst t={t} />
      <Leaks t={t} />
      </AbsoluteFill>
      <Letterbox t={t} />
      <AbsoluteFill style={{ background: '#000', opacity: fade }} />
    </AbsoluteFill>
  )
}

/** The demo slot: the recording when it exists (public/<demo.file>), a slate until then. */
const Demo: React.FC = () => {
  const f = useCurrentFrame()
  const t = f / FPS
  if (cues.demo.file) return <OffthreadVideo src={staticFile(cues.demo.file)} />
  return (
    <AbsoluteFill>
      <Banner t={INTRO_SECONDS + t} o={1} />
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: ramp(t, 0, 0.6) }}>
        <div style={{ fontFamily: MONO, fontSize: 18, letterSpacing: '0.3em', color: 'rgba(255,255,255,0.75)' }}>THE DEMO · {Math.floor(cues.demo.seconds / 60)}:{String(cues.demo.seconds % 60).padStart(2, '0')}</div>
        <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 30, color: 'rgba(255,255,255,0.85)', marginTop: 18 }}>Drop the recording in public/ and set demo.file in src/matte/cues.json</div>
      </AbsoluteFill>
      <Grain amount={0.5} />
    </AbsoluteFill>
  )
}

/** The launch film, then straight into the demo. */
export const LaunchAndDemo: React.FC = () => (
  <AbsoluteFill style={{ background: '#040705' }}>
    <Sequence durationInFrames={Math.round(INTRO_SECONDS * FPS)}>
      <Matte withDemo />
    </Sequence>
    <Sequence from={Math.round(INTRO_SECONDS * FPS)}>
      <Demo />
    </Sequence>
  </AbsoluteFill>
)
