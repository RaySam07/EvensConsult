// LaunchV2: the same story with real motion design.
// A matte green field with fine stars; a focus pull into the product; each "It ..." arrives big and the camera
// flies through it; the answer becomes a glass card that morphs into the lens; "+1 Doctor" flips in letter by
// letter; app marks appear only when the visit is sent. Every headline is spoken as it appears.
import { loadFont as loadHanken } from '@remotion/google-fonts/HankenGrotesk'
import React from 'react'
import { AbsoluteFill, Audio, Img, staticFile, useCurrentFrame } from 'remotion'
import { siGooglecalendar, siNotion, siTelegram } from 'simple-icons'
import { C, glow } from '../brand'
import { DrawBox, EvenMark, lensFont } from '../film/kit'
import { clamp, EASE, EASE_IN, EASE_IO, H, hash, mix, ramp, W } from '../motion'
import cues from './cues.json'

const EVEN = loadHanken('normal', { weights: ['200', '300', '400', '500'], subsets: ['latin'] }).fontFamily
type Line = { text: string; at: number; dur: number; words: number[] }
const LN = cues.lines as unknown as Record<string, Line>
const end = (id: string) => LN[id].at + LN[id].dur

// ================================================================ the galaxy: brighter, real stars, a warp

const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const lerpHex = (a: string, b: string, p: number) => `rgb(${hex(a).map((v, i) => Math.round(mix(v, hex(b)[i], p))).join(',')})`
const STARS = Array.from({ length: 360 }, (_, i) => ({ x: (hash(i * 5 + 1) - 0.5) * 2.4, y: (hash(i * 5 + 2) - 0.5) * 2.4, z: hash(i * 5 + 3), tw: hash(i * 5 + 4), hot: hash(i * 5 + 5) > 0.965 }))

/** A bright star: a soft core with thin diffraction spikes. */
const Spiked: React.FC<{ x: number; y: number; s: number; o: number }> = ({ x, y, s, o }) => (
  <div style={{ position: 'absolute', left: x, top: y, opacity: o }}>
    <div style={{ position: 'absolute', left: -s * 8, top: -0.5, width: s * 16, height: 1, background: 'linear-gradient(90deg, transparent, rgba(235,255,240,0.8), transparent)' }} />
    <div style={{ position: 'absolute', left: -0.5, top: -s * 8, width: 1, height: s * 16, background: 'linear-gradient(180deg, transparent, rgba(235,255,240,0.8), transparent)' }} />
    <div style={{ position: 'absolute', left: -s, top: -s, width: s * 2, height: s * 2, borderRadius: s * 2, background: '#f6fff4', boxShadow: `0 0 ${s * 5}px rgba(220,255,225,0.8)` }} />
  </div>
)

// the field: a matte banner of colour (deep forest → sage → sky), drifting, its tone set per scene
type FK = { t: number; a: string; b: string; c: string; dark: string; hi: string; light: number }
const FK0 = { a: '#103019', b: '#55804a', c: '#8fb7c8', dark: '#071a0c', hi: '#b3d3e0' }
const FKEYS: FK[] = [
  { t: 0, ...FK0, light: 0 },
  { t: 1.15, ...FK0, light: 1 },
  { t: cues.listens.at, a: '#0f2f1c', b: '#4f8452', c: '#94c0d4', dark: '#06180c', hi: '#bcdbe8', light: 1 },
  { t: cues.reads.at, a: '#16321a', b: '#6a8a48', c: '#a8bfa0', dark: '#0a1a0a', hi: '#cfdcc0', light: 1 },
  { t: cues.connects.at, a: '#0c2a26', b: '#447c6c', c: '#86b2c4', dark: '#04140f', hi: '#a9cfdc', light: 1 },
  { t: cues.connects.card, a: '#0e2c22', b: '#4f8466', c: '#8cbccc', dark: '#05150e', hi: '#b8dce6', light: 1 },
  { t: cues.lens.land, a: '#08200f', b: '#2c5434', c: '#5a8590', dark: '#030c06', hi: '#7fa8b2', light: 0.85 },
  { t: cues.writes.at + 0.4, ...FK0, light: 1 },
  { t: cues.az.at + 0.4, a: '#0c2614', b: '#46703f', c: '#7fa6b6', dark: '#05140a', hi: '#a3c4d2', light: 0.95 },
  { t: cues.plus.hit, a: '#174a26', b: '#78a862', c: '#b2d2e0', dark: '#0a240f', hi: '#e0f0f4', light: 1.08 },
  { t: cues.welcome.at, ...FK0, light: 1 },
]
function fieldAt(t: number) {
  let i = 0
  while (i < FKEYS.length - 1 && FKEYS[i + 1].t <= t) i++
  const a = FKEYS[i]
  const b = FKEYS[Math.min(i + 1, FKEYS.length - 1)]
  const p = b === a ? 0 : EASE_IO(clamp((t - a.t) / (b.t - a.t)))
  const c = (k: 'a' | 'b' | 'c' | 'dark' | 'hi') => lerpHex(a[k], b[k], p)
  return { a: c('a'), b: c('b'), c: c('c'), dark: c('dark'), hi: c('hi'), light: mix(a.light, b.light, p) }
}

const Galaxy: React.FC<{ t: number }> = ({ t }) => {
  const f = fieldAt(t)
  const cx = W / 2
  const cy = H / 2
  const [w0, w1] = cues.warp
  const pull = t > w0 && t < w1 + 0.5 ? Math.sin(Math.PI * clamp((t - w0) / (w1 + 0.5 - w0))) ** 1.2 : 0 // the focus pull between the question and the product
  const bloom = t > w0 ? Math.exp(-Math.abs(t - w1) * 3.2) : 0
  const dx = Math.sin(t * 0.16) * 6
  const dy = Math.cos(t * 0.13) * 5
  const speck = ramp(t, 0.1, 0.45) * (1 - ramp(t, 0.55, 0.88)) // a point of light that blooms into the colour, gone before the first word
  const hiX = 80 + Math.sin(t * 0.11) * 8
  return (
    <AbsoluteFill style={{ background: '#030805', overflow: 'hidden' }}>
      {/* the colour, matte and flowing; in the focus pull it swells and softens */}
      <AbsoluteFill
        style={{
          opacity: f.light,
          transform: `scale(${1 + 0.16 * pull})`,
          filter: `blur(${pull * 22}px) brightness(${1 + 0.18 * pull})`,
          background: `radial-gradient(70% 95% at ${8 + dx}% ${92 + dy}%, ${f.dark} 0%, transparent 70%),
                       radial-gradient(48% 62% at ${hiX}% ${18 - dy}%, ${f.hi} 0%, transparent 70%),
                       radial-gradient(55% 75% at ${38 - dx}% ${58 + dy}%, ${f.b} 0%, transparent 72%),
                       radial-gradient(40% 55% at ${64 + dx}% ${74 - dy}%, ${f.a} 0%, transparent 75%),
                       linear-gradient(${110 + Math.sin(t * 0.07) * 6}deg, ${f.a} 0%, ${f.b} 48%, ${f.c} 100%)`,
        }}
      />
      {/* the first speck of light, before the colour arrives */}
      <AbsoluteFill style={{ background: `radial-gradient(circle ${14 + 420 * ramp(t, 0.3, 0.88, EASE_IN)}px at 50% 50%, rgba(235,255,238,${0.95 * speck}) 0%, rgba(235,255,238,${0.35 * speck}) 40%, transparent 100%)` }} />
      {/* sparse, fine stars drifting toward us; they fall out of focus in the pull */}
      {STARS.map((s, i) => {
        if (i % 2) return null
        const z = (s.z + t * 0.028) % 1
        const depth = 0.25 + 1.6 * z * z
        const x = cx + s.x * W * 0.5 * depth
        const y = cy + s.y * H * 0.5 * depth
        if (x < -40 || x > W + 40 || y < -40 || y > H + 40) return null
        const size = 0.5 + 1.8 * z * z
        const o = (0.18 + 0.5 * z) * (0.55 + 0.45 * Math.sin(t * (0.7 + 1.8 * s.tw) + i)) * Math.min(1, z * 4) * ramp(t, 1.4, 2.6) * (1 - pull)
        if (s.hot && z > 0.55) return <Spiked key={i} x={x} y={y} s={size * 0.8} o={o} />
        return <div key={i} style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size, background: '#f2fff2', opacity: o }} />
      })}
      <AbsoluteFill style={{ background: `radial-gradient(45% 40% at 50% 50%, rgba(240,255,242,${0.42 * bloom}) 0%, rgba(240,255,242,${0.12 * bloom}) 45%, transparent 100%)` }} />
    </AbsoluteFill>
  )
}

/** The banner's curved lines, faint, through the whole film. */
const Lines: React.FC<{ t: number; o: number }> = ({ t, o }) => {
  if (o <= 0.005) return null
  const kk = 0.32 + 0.04 * Math.sin(t * 0.35)
  const map = (u: number, v: number): [number, number] => [W / 2 + (u * (1 + kk * v * v) * W) / 2, H / 2 + (v * (1 + kk * 0.6 * u * u) * H) / 2]
  const lines: string[] = []
  for (const u of [0.46, 0.6, 0.74, 0.88, 1.02]) for (const sgn of [-1, 1]) {
    const pts: string[] = []
    for (let v = -1.25; v <= 1.25; v += 0.05) pts.push(map(sgn * u, v).map(n => n.toFixed(1)).join(','))
    lines.push(pts.join(' '))
  }
  return (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: o }}>
      {lines.map((p, i) => <polyline key={i} points={p} fill="none" stroke="#fff" strokeWidth={1.1} />)}
    </svg>
  )
}

const Grain: React.FC = () => {
  const f = Math.floor(useCurrentFrame() / 2)
  const pos = (n: number) => `${Math.floor(hash(f + n) * 384)}px ${Math.floor(hash(f + n + 50) * 384)}px`
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile('grain-fine.png')})`, backgroundPosition: pos(1), backgroundSize: '384px 384px', mixBlendMode: 'soft-light', opacity: 0.62 }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile('grain-fine.png')})`, backgroundPosition: pos(9), backgroundSize: '384px 384px', mixBlendMode: 'overlay', opacity: 0.16 }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 62%, rgba(0,0,0,0.22) 100%)' }} />
    </AbsoluteFill>
  )
}

const Banner: React.FC<{ t: number; o: number }> = ({ t, o }) => {
  if (o <= 0.005) return null
  const dx = Math.sin(t * 0.2) * 4
  const kk = 0.32 + 0.04 * Math.sin(t * 0.35)
  const map = (u: number, v: number): [number, number] => [W / 2 + (u * (1 + kk * v * v) * W) / 2, H / 2 + (v * (1 + kk * 0.6 * u * u) * H) / 2]
  const lines: string[] = []
  for (const u of [0.46, 0.6, 0.74, 0.88, 1.02]) for (const sgn of [-1, 1]) {
    const pts: string[] = []
    for (let v = -1.25; v <= 1.25; v += 0.05) pts.push(map(sgn * u, v).map(n => n.toFixed(1)).join(','))
    lines.push(pts.join(' '))
  }
  return (
    <AbsoluteFill style={{ opacity: o }}>
      <AbsoluteFill style={{ background: `radial-gradient(65% 90% at ${8 + dx}% 92%, #13361a 0%, transparent 70%), radial-gradient(55% 75% at ${38 - dx}% 58%, #7aa864 0%, transparent 72%), radial-gradient(60% 80% at ${82 + dx}% 22%, #a6cbdc 0%, transparent 70%), linear-gradient(110deg, #21452a 0%, #5a8a52 45%, #98bccb 100%)` }} />
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: 0.26 }}>
        {lines.map((p, i) => <polyline key={i} points={p} fill="none" stroke="#fff" strokeWidth={1.2} />)}
      </svg>
    </AbsoluteFill>
  )
}

// ================================================================ type
const SHADOW = '0 0 2px rgba(0,0,0,0.4), 0 2px 26px rgba(0,0,0,0.45)'

/** Words that arrive as they are spoken, kept to a comfortable measure and balanced across lines. */
const Say: React.FC<{ t: number; text: string; at: number; words?: number[]; size: number; out?: number; weight?: number; color?: string; max?: number; style?: React.CSSProperties }> = ({ t, text, at, words, size, out = 99, weight = 300, color = '#fff', max = 1320, style }) => {
  const gone = ramp(t, out - 0.45, out, EASE_IN)
  const ws = text.split(' ')
  return (
    <div style={{ maxWidth: max, margin: '0 auto', fontFamily: EVEN, fontWeight: weight, fontSize: size, letterSpacing: '-0.03em', lineHeight: 1.14, color, textAlign: 'center', textShadow: SHADOW, opacity: 1 - gone, filter: `blur(${gone * 12}px)`, transform: `translateY(${-gone * 10}px)`, ...({ textWrap: 'balance' } as React.CSSProperties), ...style }}>
      {ws.map((w, i) => {
        const w0 = words && words.length === ws.length ? words[i] - 0.06 : at + i * 0.07
        const p = ramp(t, w0, w0 + 0.5)
        return (
          <React.Fragment key={i}>
            <span style={{ display: 'inline-block', opacity: p, filter: `blur(${(1 - p) * 14}px)`, transform: `translateY(${(1 - p) * 0.25}em)` }}>{w}</span>{' '}
          </React.Fragment>
        )
      })}
    </div>
  )
}

/** "It listens." arrives big in the middle as it is said; then the camera flies through it into the scene,
 *  and it settles small at the top. Returns how far into the scene we are (0 → 1). */
function useThrough(t: number, id: string) {
  const big = end(id) + 0.25
  return { fly: ramp(t, big, big + 0.5, EASE_IN), enter: ramp(t, big + 0.35, big + 0.85), big }
}
const Through: React.FC<{ t: number; id: string; out: number }> = ({ t, id, out }) => {
  const { fly, big } = useThrough(t, id)
  const small = ramp(t, big + 0.45, big + 0.95)
  const gone = ramp(t, out - 0.45, out, EASE_IN)
  return (
    <>
      {fly < 1 && (
        <div style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, display: 'grid', placeItems: 'center', transform: `scale(${1 + fly * fly * 7})`, opacity: 1 - fly, filter: `blur(${fly * 6}px)` }}>
          <Say t={t} text={LN[id].text} at={LN[id].at} words={LN[id].words} size={132} weight={300} max={1780} />
        </div>
      )}
      <div style={{ position: 'absolute', top: 128, width: '100%', textAlign: 'center', opacity: small * (1 - gone), transform: `translateY(${(1 - small) * 14}px)`, filter: `blur(${(1 - small) * 8 + gone * 10}px)` }}>
        <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 52, letterSpacing: '-0.025em', color: 'rgba(255,255,255,0.92)', textShadow: SHADOW }}>{LN[id].text}</div>
      </div>
    </>
  )
}

const lumi: React.CSSProperties = { color: '#fff', textShadow: '0 0 2px rgba(0,0,0,0.45), 0 0 18px rgba(255,255,255,0.35), 0 0 46px rgba(255,255,255,0.12)' }

// ================================================================ scenes
const Questions: React.FC<{ t: number }> = ({ t }) => (
  <>
    {cues.questions.map((q, i) => {
      if (t < q.at - 0.1 || t > q.out + 0.1) return null
      const lead = i === 1 ? ramp(t, cues.warp[0], cues.warp[1], EASE_IN) : 0 // the camera pushes through the second question
      return (
        <div key={q.id} style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, display: 'grid', placeItems: 'center', transform: `scale(${1 + lead * 1.6})`, opacity: 1 - lead, filter: `blur(${lead * 8}px)` }}>
          {/* the glasses, drawn in light behind the question that asks about them */}
          {i === 1 && (
            <Img
              src={staticFile('glasses-outline.png')}
              style={{
                position: 'absolute',
                left: W / 2 - 620,
                top: H / 2 - 300,
                width: 1240,
                opacity: 0.2 * ramp(t, q.at - 0.3, q.at + 0.9),
                transform: `scale(${mix(0.94, 1.04, ramp(t, q.at - 0.3, cues.warp[0] + 0.3, v => v))}) rotate(${mix(-2, 0, ramp(t, q.at - 0.3, cues.warp[0]))}deg)`,
                filter: `blur(${(1 - ramp(t, q.at - 0.3, q.at + 0.9)) * 10}px) drop-shadow(0 0 12px rgba(255,255,255,0.35))`,
              }}
            />
          )}
          <Say t={t} text={LN[q.id].text} at={q.at} words={LN[q.id].words} out={i === 0 ? q.out : 99} size={i === 1 ? 88 : 80} max={i === 1 ? 1300 : 1200} style={{ position: 'relative' }} />
        </div>
      )
    })}
  </>
)

const Listens: React.FC<{ t: number }> = ({ t }) => {
  const L = cues.listens
  if (t < L.at - 0.1 || t > L.out + 0.1) return null
  const { enter } = useThrough(t, 'listens')
  const out = ramp(t, L.out - 0.45, L.out, EASE_IN)
  const spots = [{ x: 600, y: 520, z: 0.92 }, { x: 990, y: 650, z: 1.1 }, { x: 1360, y: 500, z: 0.96 }]
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <Through t={t} id="listens" out={L.out} />
      <AbsoluteFill style={{ opacity: enter, transform: `scale(${mix(1.08, 1, enter)})` }}>
        {/* the voice in the room: a soft line of light that breathes with it */}
        <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
          {[0, 1, 2].map(k => (
            <polyline
              key={k}
              points={Array.from({ length: 121 }, (_, i) => {
                const x = 300 + i * 11
                const e = Math.sin((Math.PI * i) / 120) ** 1.6
                const y = 830 + e * (16 - k * 4) * Math.sin(i * (0.21 + k * 0.05) + t * (5 + k)) * (0.6 + 0.4 * Math.sin(t * 3 + k))
                return `${x},${y.toFixed(1)}`
              }).join(' ')}
              fill="none"
              stroke={`rgba(240,255,240,${0.5 - k * 0.13})`}
              strokeWidth={1.6 - k * 0.4}
            />
          ))}
        </svg>
        {L.words.map((w, i) => {
          const p = ramp(t, w.at, w.at + 0.8)
          const s = spots[i]
          return (
            <div key={w.w} style={{ position: 'absolute', left: s.x, top: s.y - (t - w.at) * 9, transform: `translate(-50%,-50%) scale(${s.z * mix(0.9, 1, p)})`, opacity: p, filter: `blur(${(1 - p) * 12}px)` }}>
              <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 76, letterSpacing: '-0.03em', whiteSpace: 'nowrap', ...lumi }}>{w.w}</div>
            </div>
          )
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

const LAB = [
  { name: 'INR', value: '5.4', flag: 'H', range: '2.0–3.0' },
  { name: 'Haemoglobin', value: '128', flag: 'L', range: '130–170' },
  { name: 'Platelets', value: '210', flag: '', range: '150–400' },
]
const ink = (size: number, w = 300): React.CSSProperties => ({ fontFamily: EVEN, fontWeight: w, fontSize: size, color: '#fff', whiteSpace: 'nowrap', letterSpacing: '-0.02em', textShadow: SHADOW })

const Reads: React.FC<{ t: number }> = ({ t }) => {
  const R = cues.reads
  if (t < R.at - 0.1 || t > R.out + 0.1) return null
  const { enter } = useThrough(t, 'reads')
  const out = ramp(t, R.out - 0.45, R.out, EASE_IN)
  const sweep = ramp(t, R.sweep[0], R.sweep[1], v => v)
  const hot = ramp(t, R.value, R.value + 0.5)
  const scale = 0.6
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <Through t={t} id="reads" out={R.out} />
      <AbsoluteFill style={{ opacity: enter, transform: `scale(${mix(1.08, 1, enter)})` }}>
        <div style={{ position: 'absolute', inset: 0, perspective: 1600 }}>
          <div style={{ position: 'absolute', left: 230, top: 300, width: 1000 * scale, height: 460, transform: `rotateY(${22 + Math.sin(t * 0.5) * 1.5}deg) rotateX(5deg)`, WebkitMaskImage: 'radial-gradient(80% 75% at 45% 40%, #000 55%, transparent 100%)', maskImage: 'radial-gradient(80% 75% at 45% 40%, #000 55%, transparent 100%)' }}>
            <Img src={staticFile('docs/menon-inr-holo.png')} style={{ width: 1000 * scale, display: 'block', opacity: 0.78, filter: 'drop-shadow(0 0 5px rgba(255,255,255,0.5))' }} />
            {t >= R.sweep[0] - 0.05 && t <= R.sweep[1] + 0.3 && <div style={{ position: 'absolute', left: 0, top: sweep * 460 - 2, width: 1000 * scale, height: 3, background: '#fff', boxShadow: '0 0 14px rgba(255,255,255,0.9), 0 0 40px rgba(255,255,255,0.5)', opacity: 1 - ramp(t, R.sweep[1], R.sweep[1] + 0.3) }} />}
          </div>
        </div>
        <div style={{ position: 'absolute', left: 980, top: 350, width: 760 }}>
          <div style={{ ...ink(26, 300), color: 'rgba(255,255,255,0.8)' }}>Riverside Pathology · 27 Nov</div>
          {LAB.map((r, i) => {
            const p = ramp(t, R.rows[i], R.rows[i] + 0.45)
            const lit = i === 0 ? hot : 0
            const dim = i === 0 ? 1 : mix(1, 0.5, hot)
            return (
              <div key={r.name} style={{ position: 'relative', height: 82, marginTop: i ? 0 : 26, clipPath: `inset(-30% ${(1 - p) * 100}% -30% -60px)` }}>
                <span style={{ ...ink(48, i === 0 ? mix(300, 400, lit) : 300), position: 'absolute', left: 0, top: 8, opacity: dim }}>{r.name}</span>
                <span style={{ ...ink(48, i === 0 ? mix(300, 400, lit) : 300), position: 'absolute', left: 330, top: 8, width: 110, textAlign: 'right', opacity: dim }}>{r.value}</span>
                {r.flag && <span style={{ ...ink(24, 400), position: 'absolute', left: 462, top: 19, padding: '1px 9px', borderRadius: 7, border: `1.5px solid rgba(255,255,255,${i === 0 ? 0.45 + 0.5 * lit : 0.35})`, opacity: dim }}>{r.flag}</span>}
                <span style={{ ...ink(24, 300), position: 'absolute', left: 530, top: 22, color: 'rgba(255,255,255,0.6)', opacity: dim }}>{r.range}</span>
              </div>
            )
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

// the glass card and, after the morph, the lens: one object
const CARD = { x: (W - 1080) / 2, y: 420, w: 1080, h: 300, r: 34 }
const LENS = { w: 576, h: 288, s: 1.7 }
const LBOX = { x: (W - LENS.w * LENS.s) / 2, y: 210, w: LENS.w * LENS.s, h: LENS.h * LENS.s, r: 26 }

const Thinks: React.FC<{ t: number }> = ({ t }) => {
  const K = cues.connects
  if (t < K.at - 0.1 || t > K.out + 0.05) return null
  const { enter } = useThrough(t, 'thinks')
  const card = ramp(t, K.card, K.card + 0.7)
  const m = ramp(t, K.morph[0], K.morph[1], EASE_IO)
  const shine = ramp(t, K.card + 0.35, K.card + 1.25, v => v)
  const box = { x: mix(CARD.x, LBOX.x, m), y: mix(CARD.y, LBOX.y, m), w: mix(CARD.w, LBOX.w, m), h: mix(CARD.h, LBOX.h, m), r: mix(CARD.r, LBOX.r, m) }
  const contentOut = ramp(t, K.morph[0], K.morph[0] + 0.3)
  return (
    <AbsoluteFill>
      <div style={{ opacity: 1 - m }}>
        <Through t={t} id="thinks" out={K.morph[0] + 0.3} />
      </div>
      {/* the reasoning, shown, not said */}
      <div style={{ position: 'absolute', top: 280, width: '100%', textAlign: 'center', opacity: enter * mix(1, 0.55, card) * (1 - ramp(t, K.morph[0] - 0.1, K.morph[0] + 0.2)), transform: `translateY(${mix(0, -10, card)}px)`, fontFamily: EVEN, fontWeight: 300, fontSize: 60, letterSpacing: '-0.03em', color: '#fff', textShadow: SHADOW, whiteSpace: 'nowrap' }}>
        {K.reason.map((tok, i) => {
          const p = ramp(t, K.items[i], K.items[i] + 0.55)
          return <span key={i} style={{ display: 'inline-block', margin: tok === '+' ? '0 0.4em' : 0, color: tok === '+' ? 'rgba(255,255,255,0.45)' : '#fff', opacity: p, filter: `blur(${(1 - p) * 12}px)`, transform: `translateY(${(1 - p) * 0.25}em)` }}>{tok}</span>
        })}
      </div>
      {/* the answer, on glass; then the glass becomes the lens */}
      {t >= K.card - 0.05 && (
        <div style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: box.r, opacity: card, transform: `translateY(${(1 - card) * 26}px) scale(${mix(0.94, 1, EASE(card))})`, overflow: 'hidden', backdropFilter: `blur(${mix(26, 14, m)}px) saturate(1.4)`, WebkitBackdropFilter: `blur(${mix(26, 14, m)}px) saturate(1.4)`, background: `linear-gradient(140deg, rgba(255,255,255,${mix(0.2, 0.02, m)}) 0%, rgba(255,255,255,${mix(0.06, 0.0, m)}) 55%, rgba(${C.lensRgb},${mix(0.06, 0.0, m)}) 100%), rgba(4,12,7,${mix(0.12, 0.8, m)})`, border: `1.2px solid ${m > 0.5 ? `rgba(${C.lensRgb},${mix(0.25, 0.75, m)})` : `rgba(255,255,255,${mix(0.32, 0.2, m)})`}`, boxShadow: `inset 0 1px 0 rgba(255,255,255,${0.35 * (1 - m)}), 0 40px 120px rgba(0,0,0,0.35), 0 0 ${80 + 40 * m}px rgba(${C.lensRgb},${0.1 + 0.1 * m})` }}>
          {/* a light sweeping across the glass */}
          <div style={{ position: 'absolute', top: -60, left: mix(-500, box.w + 200, shine), width: 260, height: box.h + 120, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent)', transform: 'rotate(18deg)', opacity: shine > 0 && shine < 1 ? 1 : 0 }} />
          <div style={{ position: 'absolute', inset: 0, padding: '38px 54px', boxSizing: 'border-box', opacity: 1 - contentOut }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, ...ink(26, 400), color: 'rgba(255,255,255,0.88)' }}>
                <span style={{ width: 12, height: 12, borderRadius: 12, background: C.lens, boxShadow: glow(0.9) }} />
                Note
              </div>
              <div style={{ ...ink(24, 300), color: 'rgba(255,255,255,0.72)' }}>INR 5.4 · bleeding on warfarin</div>
            </div>
            <div style={{ ...ink(76, 400), letterSpacing: '-0.035em', marginTop: 34 }}>Stop warfarin. Give vitamin K.</div>
            <div style={{ ...ink(24, 300), color: 'rgba(255,255,255,0.68)', marginTop: 22 }}>Why: clarithromycin raised his INR · Source: BNF, warfarin</div>
          </div>
        </div>
      )}
    </AbsoluteFill>
  )
}

/** The lens: the glass card has become G2's display. */
const Lens: React.FC<{ t: number }> = ({ t }) => {
  const Ln = cues.lens
  if (t < cues.connects.morph[1] - 0.02 || t > Ln.out + 0.1) return null
  const out = ramp(t, Ln.out - 0.45, Ln.out, EASE_IN)
  const inn = ramp(t, cues.connects.morph[1] - 0.1, cues.connects.morph[1] + 0.35)
  const box = ramp(t, Ln.land, Ln.land + 0.5)
  const flash = t >= Ln.land ? Math.exp(-(t - Ln.land) * 3) : 0
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 12}px)` }}>
      <div style={{ position: 'absolute', left: LBOX.x, top: LBOX.y, width: LBOX.w, height: LBOX.h, borderRadius: LBOX.r, background: 'rgba(4,12,7,0.8)', border: `1.2px solid rgba(${C.lensRgb},0.75)`, boxShadow: `0 40px 120px rgba(0,0,0,0.35), 0 0 ${120 + 120 * flash}px rgba(${C.lensRgb},${0.2 + 0.25 * flash})`, backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: LENS.w, height: LENS.h, transform: `scale(${LENS.s})`, transformOrigin: '0 0', textShadow: glow(1.1), opacity: inn }}>
          <div style={{ ...lensFont, position: 'absolute', left: 16, top: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 14, height: 14, borderRadius: 14, background: C.lens, boxShadow: glow(1) }} />
            Listening · R. Menon
          </div>
          <div style={{ ...lensFont, position: 'absolute', right: 30, top: 12 }}>00:12</div>
          <div style={{ ...lensFont, position: 'absolute', left: 16, top: 58 }}>Nosebleeds</div>
          <div style={{ ...lensFont, position: 'absolute', left: 16, top: 97 }}>Bleeding gums</div>
          {t >= Ln.land - 0.05 && <DrawBox x={14} y={196} w={548} h={78} p={box} />}
          <div style={{ position: 'absolute', left: 27, top: 205, opacity: ramp(t, Ln.land + 0.3, Ln.land + 0.6), textShadow: glow(1 + flash) }}>
            <div style={{ ...lensFont }}>▲ Note</div>
            <div style={{ ...lensFont, marginTop: 6 }}>INR 5.4 + bleeding · stop, vitamin K</div>
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', top: 780, width: '100%' }}>
        <Say t={t} text={LN.lens.text} at={LN.lens.at} words={LN.lens.words} out={Ln.out} size={54} />
      </div>
    </AbsoluteFill>
  )
}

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
const OUTS = [
  { text: 'Visit note', name: 'Notion', path: siNotion.path, x: 560, y: 720 },
  { text: 'Letter to Mr Menon', name: 'Telegram', path: siTelegram.path, x: 826, y: 790 },
  { text: 'Follow-up · Mon 30 Nov', name: 'Calendar', path: siGooglecalendar.path, x: 1094, y: 790 },
  { text: 'INR order · nurse', name: 'Slack', path: '', x: 1360, y: 720 },
]

/** The visit leaves in four lines of light; the apps appear only to receive them. */
const Writes: React.FC<{ t: number }> = ({ t }) => {
  const Wr = cues.writes
  if (t < Wr.at - 0.1 || t > Wr.out + 0.1) return null
  const out = ramp(t, Wr.out - 0.45, Wr.out, EASE_IN)
  const headIn = ramp(t, LN.writes.at - 0.05, LN.writes.at + 0.4)
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 10}px)` }}>
      <div style={{ position: 'absolute', top: 128, width: '100%', opacity: headIn }}>
        <Say t={t} text={LN.writes.text} at={LN.writes.at} words={LN.writes.words} size={52} />
      </div>
      {OUTS.map((o, i) => {
        const start = Wr.cards[i]
        const arrive = Wr.sent[i]
        const show = ramp(t, start, start + 0.5)
        const fly = ramp(t, arrive - 0.4, arrive, EASE_IN)
        const hover: [number, number] = [W / 2, 470]
        const curve = (u: number): [number, number] => {
          const c: [number, number] = [hover[0] + (o.x - hover[0]) * 0.2, o.y - 260]
          const v = 1 - u
          return [v * v * hover[0] + 2 * v * u * c[0] + u * u * o.x, v * v * hover[1] + 2 * v * u * c[1] + u * u * o.y]
        }
        const [x, y] = fly > 0 ? curve(fly) : [hover[0], mix(hover[1] + 30, hover[1], show)]
        const appIn = ramp(t, arrive - 0.35, arrive + 0.1)
        const hit = t >= arrive ? Math.exp(-(t - arrive) * 3) : 0
        return (
          <React.Fragment key={i}>
            {fly > 0 && t < arrive && Array.from({ length: 18 }).map((_, k) => {
              const [tx, ty] = curve(Math.max(0, fly - (k + 1) * 0.035))
              return <div key={k} style={{ position: 'absolute', left: tx, top: ty, width: 3.5 - k * 0.15, height: 3.5 - k * 0.15, borderRadius: 4, background: '#fff', opacity: (1 - k / 18) * 0.85, boxShadow: '0 0 10px rgba(255,255,255,0.8)' }} />
            })}
            {t < arrive && <div style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) scale(${mix(1, 0.3, fly)})`, opacity: show * clamp(1 - fly * 1.6), filter: `blur(${(1 - show) * 12}px)`, whiteSpace: 'nowrap', fontFamily: EVEN, fontWeight: 300, fontSize: 60, letterSpacing: '-0.02em', ...lumi }}>{o.text}</div>}
            <div style={{ position: 'absolute', left: o.x - 44, top: o.y - 44, width: 88, height: 88, opacity: appIn, transform: `scale(${mix(0.6, 1, appIn) * (1 + 0.18 * hit)})`, filter: `drop-shadow(0 0 ${10 + 30 * hit}px rgba(255,255,255,${0.35 + 0.5 * hit}))` }}>
              <svg width={88} height={88} viewBox="0 0 24 24" fill="#fff">{o.path ? <path d={o.path} /> : SLACK}</svg>
              <div style={{ position: 'absolute', top: 104, left: -60, width: 208, textAlign: 'center', ...ink(24, 400) }}>{o.name} <span style={{ opacity: ramp(t, arrive, arrive + 0.3) }}>✓</span></div>
            </div>
          </React.Fragment>
        )
      })}
    </AbsoluteFill>
  )
}

const AZ: React.FC<{ t: number }> = ({ t }) => {
  const Z = cues.az
  if (t < Z.at - 0.1 || t > Z.out + 0.1) return null
  const note = ramp(t, Z.note, Z.note + 0.6) * (1 - ramp(t, Z.out - 0.45, Z.out))
  return (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <Say t={t} text={LN.az1.text} at={LN.az1.at} words={LN.az1.words} out={Z.out} size={112} />
      <div style={{ height: 30 }} />
      <Say t={t} text={LN.az2.text} at={LN.az2.at} words={LN.az2.words} out={Z.out} size={48} color="rgba(255,255,255,0.88)" />
      <div style={{ height: 64 }} />
      <div style={{ display: 'flex', gap: 24, alignItems: 'center', ...ink(24, 300), color: 'rgba(255,255,255,0.78)', opacity: note, filter: `blur(${(1 - note) * 8}px)` }}>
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

/** +1 Doctor: an iris of light opens, the letters flip in, a light runs across them. */
const Plus: React.FC<{ t: number }> = ({ t }) => {
  const P = cues.plus
  if (t < P.at - 0.1 || t > P.out + 0.1) return null
  const iris = ramp(t, P.at, P.hit + 0.2, EASE_IO)
  const out = ramp(t, P.out - 0.5, P.out, EASE_IN)
  const shine = ramp(t, P.hit + 0.5, P.hit + 1.4, v => v)
  const text = '+1 Doctor.'
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 14}px)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 48%, rgba(235,255,238,${0.22 * (1 - ramp(t, P.hit, P.hit + 1.2))}) 0%, transparent ${iris * 60}%)` }} />
      <div style={{ position: 'absolute', left: W / 2 - iris * 900, top: 520 - iris * 900, width: iris * 1800, height: iris * 1800, borderRadius: '50%', border: `2px solid rgba(240,255,240,${0.6 * (1 - iris)})`, boxShadow: `0 0 40px rgba(${C.lensRgb},${0.4 * (1 - iris)})` }} />
      {/* a burst of stars */}
      {t >= P.hit && Array.from({ length: 80 }).map((_, i) => {
        const u = t - P.hit
        const a = hash(i + 700) * Math.PI * 2
        const d = ((300 + 900 * hash(i + 701)) * (1 - Math.exp(-u * 2.2))) / 2.2
        const s = 2 + 3 * hash(i + 703)
        return <div key={i} style={{ position: 'absolute', left: W / 2 + Math.cos(a) * d, top: 520 + Math.sin(a) * d * 0.6, width: s, height: s, borderRadius: s, background: '#f4fff2', boxShadow: '0 0 10px rgba(240,255,235,0.9)', opacity: Math.exp(-u * 1.8) * (0.5 + 0.5 * hash(i + 702)) }} />
      })}
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ perspective: 1200, display: 'flex', fontFamily: EVEN, fontWeight: 200, fontSize: 240, letterSpacing: '-0.05em', lineHeight: 1 }}>
          {text.split('').map((ch, i) => {
            const p = ramp(t, P.hit - 0.1 + i * 0.045, P.hit + 0.5 + i * 0.045)
            return (
              <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', transform: `rotateX(${(1 - p) * 85}deg) translateY(${(1 - p) * 30}px)`, transformOrigin: '50% 100%', opacity: p, color: 'transparent', backgroundImage: `linear-gradient(100deg, #fff 0%, #fff ${shine * 140 - 30}%, #eaffe6 ${shine * 140 - 15}%, #fff ${shine * 140}%, #fff 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', filter: `drop-shadow(0 0 18px rgba(255,255,255,0.35)) drop-shadow(0 0 2px rgba(0,0,0,0.4))` }}>{ch}</span>
            )
          })}
        </div>
        <div style={{ height: 30 }} />
        <Say t={t} text={LN.plus2.text} at={LN.plus2.at} words={LN.plus2.words} out={P.out} size={50} />
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

const Welcome: React.FC<{ t: number; withDemo: boolean }> = ({ t, withDemo }) => {
  const Wl = cues.welcome
  if (t < Wl.at - 0.1) return null
  const lock = ramp(t, Wl.lockup, Wl.lockup + 1.1)
  const shine = ramp(t, Wl.lockup + 0.8, Wl.lockup + 1.8, v => v)
  const settle = withDemo ? ramp(t, cues.demo.bridge, cues.demo.bridge + 0.9, EASE_IO) : 0
  return (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `translateY(${-settle * 60}px)` }}>
      <Say t={t} text="Welcome to" at={Wl.line1} words={LN.welcome.words.slice(0, 2)} size={46} color="rgba(255,255,255,0.9)" />
      <div style={{ height: 26 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 36, opacity: lock, filter: `blur(${(1 - lock) * 16}px)`, transform: `scale(${mix(1.06, 1, EASE(lock))})` }}>
        <EvenMark height={56} color="#ffffff" />
        <div style={{ width: 1.5, height: 80, background: 'rgba(255,255,255,0.5)' }} />
        <div style={{ fontFamily: EVEN, fontWeight: 300, fontSize: 120, letterSpacing: `${mix(0.08, -0.035, lock)}em`, lineHeight: 1, marginTop: -8, color: 'transparent', backgroundImage: `linear-gradient(100deg, #fff 0%, #fff ${shine * 140 - 30}%, #e9ffe6 ${shine * 140 - 15}%, #fff ${shine * 140}%, #fff 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', filter: 'drop-shadow(0 2px 20px rgba(0,0,0,0.3))' }}>Consult</div>
      </div>
      <div style={{ height: 34 }} />
      <Say t={t} text={LN.tagline.text} at={LN.tagline.at} words={LN.tagline.words} size={38} color="rgba(255,255,255,0.9)" />
      {withDemo && (
        <div style={{ marginTop: 40 }}>
          <Say t={t} text="Now, a real visit." at={cues.demo.bridge + 0.3} size={26} weight={400} color="rgba(255,255,255,0.75)" style={{ letterSpacing: '0.2em', textTransform: 'uppercase' }} />
        </div>
      )}
      <div style={{ position: 'absolute', bottom: 54, ...ink(18, 400), color: 'rgba(255,255,255,0.72)', opacity: ramp(t, Wl.fine, Wl.fine + 0.8) * (1 - settle) }}>A concept for Even G2 · Heads Up hackathon · Not an official Even Realities product</div>
    </AbsoluteFill>
  )
}

export const V2: React.FC<{ withDemo?: boolean }> = ({ withDemo = false }) => {
  const t = useCurrentFrame() / cues.fps
  const Wl = cues.welcome
  const banner = ramp(t, Wl.at, Wl.at + 1.2, EASE_IO)
  const fade = withDemo ? 0 : ramp(t, Wl.fade[0], Wl.fade[1], EASE_IO)
  return (
    <AbsoluteFill style={{ background: '#06100a' }}>
      <Audio src={staticFile('score-v2.wav')} />
      <AbsoluteFill style={{ opacity: 1 - banner }}>
        <Galaxy t={t} />
      </AbsoluteFill>
      <Banner t={t} o={banner} />
      <Lines t={t} o={mix(0.1 * ramp(t, 2.0, 3.4), 0.0, banner)} />
      <Grain />
      <Questions t={t} />
      <Listens t={t} />
      <Reads t={t} />
      <Thinks t={t} />
      <Lens t={t} />
      <Writes t={t} />
      <AZ t={t} />
      <Plus t={t} />
      <Welcome t={t} withDemo={withDemo} />
      <AbsoluteFill style={{ background: '#000', opacity: fade }} />
    </AbsoluteFill>
  )
}
