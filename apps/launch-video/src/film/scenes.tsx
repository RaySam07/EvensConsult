import React from 'react'
import { AbsoluteFill, Img, staticFile } from 'remotion'
import { C, glow, MONO, SANS } from '../brand'
import { clamp, EASE_IN, EASE_IO, H, hash, mix, ramp, sp, W } from '../motion'
import cues from './cues.json'
import { AppTile, card, DrawBox, EvenMark, Label, lensFont, Rise } from './kit'

const S = cues.sections
const G = cues.graph

/** Leave fast: scale through, blur, gone (the whip between sections). */
const exitStyle = (t: number, at: number, dur = 0.25, dir = 1): React.CSSProperties => {
  const e = ramp(t, at, at + dur, EASE_IN)
  return { opacity: 1 - e, transform: `translateX(${-dir * e * 120}px) scale(${1 + e * 0.06})`, filter: `blur(${e * 14}px)` }
}

// ======================================================================== 0-3 a wall of screens
const CHAOS = [
  'Labs.pdf', 'Medication list', 'Allergies', 'Free-text notes', 'Referral form', 'Discharge letter', 'Coding', 'BP 152/94',
  'INR history', 'Templates', 'Inbox · 37', 'Prescribing', 'Results', 'Letters', 'Tasks', 'Problem list', 'Recalls',
  'Alerts · 12', 'Scanned docs', 'Consent', 'Clinic list', 'Audit',
]

export const Open: React.FC<{ t: number }> = ({ t }) => {
  const [i0, i1] = cues.implode
  const e = ramp(t, i0, i1 - 0.05, EASE_IN)
  const dot = ramp(t, i0 + 0.25, i1)
  const pulse = t > i1 ? 1 + 0.35 * Math.sin((t - i1) * 30) * Math.exp(-(t - i1) * 8) : 1
  return (
    <AbsoluteFill>
      {CHAOS.map((label, i) => {
        const at = cues.chaos[i]
        const p = sp(t, at, { damping: 14, stiffness: 260 })
        const w = 230 + 160 * hash(i + 1)
        const h = 96 + 80 * hash(i + 11)
        const x = 60 + (W - 120 - w) * hash(i + 21)
        const y = 60 + (H - 120 - h) * hash(i + 31)
        const cx = mix(x, W / 2 - w / 2, e)
        const cy = mix(y, H / 2 - h / 2, e)
        return (
          <div
            key={i}
            style={{
              ...card({ left: cx, top: cy, width: w, height: h, borderRadius: 16, padding: '16px 18px', boxSizing: 'border-box' }),
              opacity: p * (1 - e) * 0.92,
              transform: `scale(${mix(0.7, 1, p) * (1 - e * 0.9)}) rotate(${(hash(i + 41) - 0.5) * 6}deg)`,
              filter: `blur(${e * 8}px)`,
            }}
          >
            <div style={{ fontFamily: MONO, fontSize: 15, letterSpacing: '0.06em', color: C.dim, textTransform: 'uppercase' }}>{label}</div>
            {[0, 1, 2].slice(0, h > 140 ? 3 : 2).map(k => (
              <div key={k} style={{ height: 8, borderRadius: 4, marginTop: 14, width: `${40 + 55 * hash(i * 3 + k)}%`, background: 'rgba(255,255,255,0.09)' }} />
            ))}
          </div>
        )
      })}
      <AbsoluteFill style={{ background: `radial-gradient(42% 30% at 50% 50%, rgba(7,8,10,${0.85 * (1 - e)}) 0%, transparent 100%)` }} />
      <div style={{ position: 'absolute', top: 400, width: '100%', textAlign: 'center', transform: `scale(${1 - e * 0.9})`, opacity: 1 - e, filter: `blur(${e * 10}px)` }}>
        <Rise t={t} at={0.4} text="Every consultation." size={112} />
        <Rise t={t} at={1.25} text="A wall of screens." size={112} color={C.dim} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: W / 2 - 9,
          top: H / 2 - 9,
          width: 18,
          height: 18,
          borderRadius: 18,
          background: '#eaffe5',
          opacity: dot,
          transform: `scale(${dot * pulse})`,
          boxShadow: `0 0 24px ${C.lens}, 0 0 70px rgba(${C.lensRgb},0.7)`,
        }}
      />
    </AbsoluteFill>
  )
}

// ======================================================================== 3-6 the drop: Even Consult
const VERBS = ['Reads.', 'Listens.', 'Thinks.', 'Writes.']

const Lockup: React.FC<{ t: number; at: number; scale?: number }> = ({ t, at, scale = 1 }) => {
  const p = ramp(t, at, at + 0.55)
  const s = sp(t, at, { damping: 22, stiffness: 160 })
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 34 * scale, clipPath: `inset(-20% ${50 * (1 - p)}% -20% ${50 * (1 - p)}%)`, transform: `scale(${mix(1.12, 1, s)})` }}>
      <EvenMark height={50 * scale} />
      <div style={{ width: 2, height: 78 * scale, background: 'rgba(255,255,255,0.3)' }} />
      <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 118 * scale, letterSpacing: '-0.05em', color: C.text, lineHeight: 1, marginTop: -10 * scale }}>Consult</div>
    </div>
  )
}

export const Title: React.FC<{ t: number }> = ({ t }) => {
  const d = cues.drop
  const flash = t >= d ? Math.exp(-(t - d) * 5) : 0
  const line = ramp(t, d, d + 0.35)
  const up = sp(t, 4.25, { damping: 24, stiffness: 150 })
  const out = ramp(t, 5.78, 6.02, EASE_IN)
  return (
    <AbsoluteFill style={{ opacity: 1 - out, transform: `scale(${1 + out * 0.35})`, filter: `blur(${out * 16}px)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(40% 40% at 50% 50%, rgba(${C.lensRgb},${0.35 * flash}) 0%, transparent 100%)` }} />
      <AbsoluteFill style={{ background: '#fff', opacity: t >= d && t < d + 0.07 ? 0.5 : 0 }} />
      <div
        style={{
          position: 'absolute',
          left: W / 2 - 700 * line,
          top: H / 2 - 1,
          width: 1400 * line,
          height: 2,
          background: `linear-gradient(90deg, transparent, ${C.lens} 20%, #fff 50%, ${C.lens} 80%, transparent)`,
          boxShadow: `0 0 18px ${C.lens}`,
          opacity: 1 - ramp(t, d + 0.3, d + 0.7),
        }}
      />
      <div style={{ position: 'absolute', top: mix(H / 2 - 62, 330, up), width: '100%' }}>
        <Lockup t={t} at={d + 0.04} />
      </div>
      <div style={{ position: 'absolute', top: mix(H / 2 + 92, 478, up), width: '100%', textAlign: 'center' }}>
        <Rise t={t} at={d + 0.55} text="Clinical intelligence for Even G2." size={38} weight={400} color={C.dim} track="-0.02em" />
      </div>
      <div style={{ position: 'absolute', top: 620, width: '100%', display: 'flex', justifyContent: 'center', gap: 54 }}>
        {VERBS.map((v, i) => {
          const at = cues.verbs[i]
          const p = sp(t, at, { damping: 15, stiffness: 300 })
          const hot = t >= at && t < (cues.verbs[i + 1] ?? 5.95)
          return (
            <div
              key={v}
              style={{
                fontFamily: SANS,
                fontWeight: 600,
                fontSize: 76,
                letterSpacing: '-0.045em',
                color: hot ? C.lens : C.text,
                textShadow: hot ? glow(1.2) : 'none',
                opacity: clamp(p * 1.4),
                transform: `scale(${mix(1.5, 1, p)})`,
                filter: `blur(${(1 - clamp(p)) * 12}px)`,
              }}
            >
              {v}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

// ======================================================================== the facts: one layer from reads to thinks
type Fact = { id: string; kind: 'LAB' | 'SAID' | 'RECORD'; label: string; flag?: string; source: string; at: number; slot: number; from: [number, number]; graph?: [number, number] }
const KIND: Record<Fact['kind'], string> = { LAB: C.amber, SAID: C.lens, RECORD: '#8ab4ff' }
const DOC = { x: 160, y: 382, s: 0.76 }
const rowY = (y: number) => DOC.y + y * DOC.s
const STACK = { x: 1180, y: 262, w: 560, h: 86, gap: 102 }
const GX = 140
const GRAPH_W = 430

const FACTS: Fact[] = [
  { id: 'inr', kind: 'LAB', label: 'INR 5.4', flag: 'H · 2.0–3.0', source: 'Riverside Pathology · 27 Nov', at: cues.chips[0], slot: 0, from: [190, rowY(378)], graph: [GX, 560] },
  { id: 'hb', kind: 'LAB', label: 'Haemoglobin 128', flag: 'L · 130–170', source: 'Riverside Pathology · 27 Nov', at: cues.chips[1], slot: 1, from: [190, rowY(414)] },
  { id: 'plt', kind: 'LAB', label: 'Platelets 210', flag: 'normal', source: 'Riverside Pathology · 27 Nov', at: cues.chips[2], slot: 2, from: [190, rowY(450)] },
  { id: 'nose', kind: 'SAID', label: 'Nosebleeds', source: 'Patient · 00:06', at: cues.heard[0].fact, slot: 3, from: [560, 560], graph: [GX, 710] },
  { id: 'gums', kind: 'SAID', label: 'Bleeding gums', source: 'Patient · 00:07', at: cues.heard[1].fact, slot: 4, from: [700, 560], graph: [GX, 830] },
  { id: 'clari', kind: 'SAID', label: 'Clarithromycin · last week', source: 'Patient · 00:11', at: cues.heard[2].fact, slot: 5, from: [690, 680], graph: [GX, 410] },
]
const WARFARIN: Fact = { id: 'warf', kind: 'RECORD', label: 'Warfarin', source: 'His record · current medicine', at: 14.3, slot: -1, from: [GX, 290], graph: [GX, 290] }

const FactChip: React.FC<{ f: Fact; w: number; h: number; dim?: number }> = ({ f, w, h, dim = 0 }) => (
  <div style={{ ...card({ inset: 0, borderRadius: 18 }), display: 'flex', alignItems: 'center', gap: 18, padding: '0 22px', boxSizing: 'border-box', width: w, height: h }}>
    <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 13, letterSpacing: '0.12em', color: KIND[f.kind], border: `1px solid ${KIND[f.kind]}55`, background: `${KIND[f.kind]}14`, borderRadius: 8, padding: '6px 9px' }}>{f.kind}</div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 27, letterSpacing: '-0.02em', color: C.text, whiteSpace: 'nowrap', textDecoration: dim > 0.3 ? 'line-through' : 'none', textDecorationColor: C.faint }}>{f.label}</div>
      <div style={{ fontFamily: MONO, fontSize: 13, color: C.faint, marginTop: 4, whiteSpace: 'nowrap' }}>{f.source}</div>
    </div>
    {f.flag && <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 15, color: f.flag === 'normal' ? C.faint : C.amber, whiteSpace: 'nowrap' }}>{f.flag}</div>}
  </div>
)

/** The facts as they are found (a stack on the right), then gathered into the doctor's reasoning. */
export const Facts: React.FC<{ t: number }> = ({ t }) => {
  if (t < 7.5 || t > 19.25) return null
  const [g0] = G.gather
  const header = Math.min(sp(t, 7.55), 1 - ramp(t, g0, g0 + 0.25))
  const leave = ramp(t, 18.85, 19.15, EASE_IN)
  return (
    <AbsoluteFill style={{ opacity: 1 - leave, filter: `blur(${leave * 10}px)` }}>
      <div style={{ position: 'absolute', left: STACK.x, top: STACK.y - 52, fontFamily: MONO, fontWeight: 500, fontSize: 15, letterSpacing: '0.14em', color: C.dim, opacity: header }}>FACTS · EACH WITH ITS SOURCE</div>
      {[...FACTS, WARFARIN].map((f, i) => {
        if (t < f.at - 0.02) return null
        const arrive = sp(t, f.at, { damping: 19, stiffness: 170 })
        const gather = f.graph ? sp(t, g0 + i * 0.06, { damping: 22, stiffness: 150 }) : 0
        const drop = f.graph ? 0 : ramp(t, g0 - 0.1, g0 + 0.35)
        const sx = STACK.x
        const sy = STACK.y + f.slot * STACK.gap
        let x = f.slot >= 0 ? mix(f.from[0], sx, arrive) : f.from[0]
        let y = f.slot >= 0 ? mix(f.from[1] - STACK.h / 2, sy, arrive) : f.from[1] - STACK.h / 2
        let w = STACK.w
        if (f.graph) {
          x = mix(x, f.graph[0], gather)
          y = mix(y, f.graph[1] - 39, gather)
          w = mix(w, GRAPH_W, gather)
        }
        const scale = f.slot >= 0 ? mix(0.55, 1, arrive) : mix(0.6, 1, arrive)
        const lit = t >= f.at ? Math.exp(-(t - f.at) * 3) : 0
        return (
          <div key={f.id} style={{ position: 'absolute', left: x + drop * 80, top: y, width: w, height: mix(STACK.h, 78, gather), opacity: clamp(arrive * 1.5) * (1 - drop), transform: `scale(${scale})`, transformOrigin: '0 50%', filter: `drop-shadow(0 0 ${22 * lit}px rgba(${C.lensRgb},${0.5 * lit}))` }}>
            <FactChip f={f} w={w} h={mix(STACK.h, 78, gather)} dim={drop} />
          </div>
        )
      })}
    </AbsoluteFill>
  )
}

// ======================================================================== 6-10 reads
export const Reads: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = S.reads
  if (t < a - 0.05 || t > b + 0.05) return null
  const zone = sp(t, a + 0.02)
  const land = sp(t, a + 0.08, { damping: 15, stiffness: 140 })
  const landed = t >= cues.docLand
  const bump = landed ? Math.exp(-(t - cues.docLand) * 6) : 0
  const [s0, s1] = cues.scan
  const beam = ramp(t, s0, s1, (v) => v)
  const scanning = t >= s0 && t <= s1 + 0.15
  const shrink = sp(t, cues.flick[0], { damping: 22, stiffness: 160 })
  const docW = 760
  const docH = 456
  const beamY = DOC.y + beam * docH
  return (
    <AbsoluteFill style={exitStyle(t, b - 0.25)}>
      <Label t={t} at={a + 0.02} n="01" text="Reads" x={140} y={104} />
      <div style={{ position: 'absolute', left: 140, top: 148 }}>
        <Rise t={t} at={a + 0.08} text="Drop in the blood report." size={78} />
      </div>
      <div style={{ position: 'absolute', left: 140, top: 330, width: 800, height: 560, borderRadius: 28, border: `1.5px dashed ${landed ? `rgba(${C.lensRgb},${0.35 + 0.6 * bump})` : 'rgba(255,255,255,0.18)'}`, background: `rgba(${C.lensRgb},${0.03 + 0.08 * bump})`, opacity: zone * (1 - shrink), transform: `scale(${mix(0.94, 1, zone)})` }}>
        <div style={{ position: 'absolute', bottom: 26, width: '100%', textAlign: 'center', fontFamily: MONO, fontSize: 15, letterSpacing: '0.14em', color: C.faint }}>DROP A REPORT, LETTER OR MEDICINE BOX</div>
      </div>
      {/* the other documents it reads, flicked in beside the report */}
      {[
        { src: 'docs/lindqvist-fbc.png', at: cues.flick[0], x: 560, y: 360, r: 5 },
        { src: 'letter', at: cues.flick[1], x: 400, y: 470, r: -3 },
      ].map((d, i) => {
        const p = sp(t, d.at, { damping: 18, stiffness: 170 })
        return (
          <div key={i} style={{ ...card({ left: mix(1200, d.x, p), top: d.y, width: 330, height: 400, borderRadius: 14, overflow: 'hidden', background: '#fafaf7' }), opacity: clamp(p * 1.4), transform: `rotate(${mix(18, d.r, p)}deg)` }}>
            {d.src === 'letter' ? (
              <div style={{ padding: 26, fontFamily: SANS, color: '#222' }}>
                <div style={{ fontWeight: 600, fontSize: 19, color: '#16325c' }}>St Mary's Hospital</div>
                <div style={{ fontSize: 14, color: '#555', marginTop: 4 }}>Discharge letter</div>
                {[90, 70, 84, 60, 78, 66, 88].map((w, k) => (
                  <div key={k} style={{ height: 7, borderRadius: 4, background: '#e3e3df', width: `${w}%`, marginTop: k ? 12 : 26 }} />
                ))}
              </div>
            ) : (
              <Img src={staticFile(d.src)} style={{ width: 330 }} />
            )}
          </div>
        )
      })}
      <div style={{ position: 'absolute', left: 150, top: 902, fontFamily: MONO, fontSize: 16, letterSpacing: '0.14em', color: C.dim, opacity: sp(t, cues.flick[1] + 0.1) }}>LAB REPORTS · LETTERS · MEDICINE BOXES</div>
      {/* the report itself */}
      <div
        style={{
          position: 'absolute',
          left: mix(DOC.x + 640, DOC.x, land),
          top: mix(DOC.y - 820, DOC.y, land),
          width: docW,
          height: docH,
          borderRadius: 14,
          overflow: 'hidden',
          transform: `rotate(${mix(14, 0, land)}deg) scale(${(1 - 0.018 * bump) * mix(1, 0.62, shrink)})`,
          transformOrigin: '0 0',
          boxShadow: `0 ${mix(80, 30, land)}px ${mix(120, 70, land)}px rgba(0,0,0,0.6)`,
        }}
      >
        <Img src={staticFile('docs/menon-inr-lab.png')} style={{ width: docW, display: 'block' }} />
        {scanning && (
          <>
            <div style={{ position: 'absolute', left: 0, top: beam * docH - 70, width: docW, height: 70, background: `linear-gradient(180deg, transparent, rgba(${C.lensRgb},0.22))` }} />
            <div style={{ position: 'absolute', left: 0, top: beam * docH - 1, width: docW, height: 2, background: C.lens, boxShadow: `0 0 16px ${C.lens}, 0 0 40px ${C.lens}` }} />
          </>
        )}
        {[378, 414, 450].map((ry, i) => {
          const passed = beamY >= rowY(ry)
          const hi = passed ? ramp(t, s0 + (ry * DOC.s / docH) * (s1 - s0), s0 + (ry * DOC.s / docH) * (s1 - s0) + 0.15) : 0
          return <div key={ry} style={{ position: 'absolute', left: 22, top: ry * DOC.s - 15, width: 590, height: 30, borderRadius: 6, border: `1.5px solid ${i === 2 ? 'rgba(255,255,255,0)' : C.amber}`, background: i === 2 ? `rgba(${C.lensRgb},0.12)` : 'rgba(255,181,71,0.14)', opacity: hi * (1 - shrink) }} />
        })}
      </div>
    </AbsoluteFill>
  )
}

// ======================================================================== 10-14 listens
const isHeard = (w: string) => {
  const k = w.toLowerCase().replace(/[^a-z]/g, '')
  if (k === 'nosebleeds') return cues.heard[0].at
  if (k === 'gums' || k === 'bleed') return cues.heard[1].at
  if (k === 'clarithromycin') return cues.heard[2].at
  return 0
}

export const Listens: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = S.listens
  if (t < a - 0.05 || t > b + 0.05) return null
  const talking = cues.speech.some(s => t >= s.at && t <= s.end)
  const level = cues.speech.reduce((m, s) => Math.max(m, ramp(t, s.at - 0.1, s.at + 0.1) * (1 - ramp(t, s.end, s.end + 0.2))), 0)
  return (
    <AbsoluteFill style={exitStyle(t, b - 0.25)}>
      <Label t={t} at={a + 0.02} n="02" text="Listens" x={140} y={104} />
      <div style={{ position: 'absolute', left: 140, top: 148 }}>
        <Rise t={t} at={a + 0.08} text="It hears the room." size={78} />
      </div>
      <div style={{ position: 'absolute', left: 142, top: 262, display: 'flex', gap: 10, alignItems: 'center', fontFamily: MONO, fontSize: 15, letterSpacing: '0.14em', color: C.dim, opacity: sp(t, a + 0.3) }}>
        <span style={{ width: 8, height: 8, borderRadius: 8, background: talking ? C.lens : C.faint, boxShadow: talking ? glow(1) : 'none' }} />
        SPEECH-TO-TEXT ON THIS COMPUTER · NO AUDIO KEPT
      </div>
      {/* the waveform */}
      <div style={{ position: 'absolute', left: 140, top: 330, width: 900, height: 150, display: 'flex', alignItems: 'center', gap: 7, opacity: sp(t, a + 0.15) }}>
        {Array.from({ length: 60 }).map((_, i) => {
          const n = Math.abs(Math.sin(i * 1.7 + t * 13) * Math.sin(i * 0.37 + t * 5.3)) * 0.75 + 0.25 * hash(i + Math.floor(t * 30))
          const env = Math.sin(Math.PI * (i + 0.5) / 60) ** 0.6
          const hgt = 6 + 140 * n * env * (0.08 + 0.92 * level)
          return <div key={i} style={{ width: 8, height: hgt, borderRadius: 6, background: level > 0.2 ? C.lens : 'rgba(255,255,255,0.35)', boxShadow: level > 0.2 ? glow(0.6) : 'none', opacity: 0.55 + 0.45 * env }} />
        })}
      </div>
      {/* the transcript, word by word, with what matters lit */}
      {cues.speech.map((s, li) => {
        const words = s.text.split(' ')
        return (
          <div key={li} style={{ position: 'absolute', left: 140, top: 530 + li * 128, width: 940, opacity: ramp(t, s.at - 0.15, s.at + 0.1) }}>
            <div style={{ fontFamily: MONO, fontSize: 14, letterSpacing: '0.14em', color: C.faint, marginBottom: 10 }}>{s.who.toUpperCase()} · 00:0{6 + li * 5}</div>
            <div style={{ fontFamily: SANS, fontWeight: 400, fontSize: 38, letterSpacing: '-0.02em', lineHeight: 1.25, color: C.text }}>
              {words.map((w, i) => {
                const when = s.at + ((s.end - s.at) * i) / words.length
                const p = ramp(t, when, when + 0.15)
                const h = isHeard(w)
                const lit = h && t >= h ? ramp(t, h, h + 0.15) : 0
                return (
                  <React.Fragment key={i}>
                    <span style={{ opacity: p, filter: `blur(${(1 - p) * 5}px)`, color: lit ? C.lens : C.text, background: `rgba(${C.lensRgb},${0.16 * lit})`, borderRadius: 8, padding: lit ? '0 6px' : 0, textShadow: lit ? glow(0.6) : 'none' }}>{w}</span>{' '}
                  </React.Fragment>
                )
              })}
            </div>
          </div>
        )
      })}
    </AbsoluteFill>
  )
}

// ======================================================================== 14-19 thinks
const NODE = {
  warf: [GX + GRAPH_W, 290], clari: [GX + GRAPH_W, 410], inr: [GX + GRAPH_W, 560], nose: [GX + GRAPH_W, 710], gums: [GX + GRAPH_W, 830],
  i1: [760, 350], i2: [760, 700], i1o: [1230, 350], i2o: [1230, 700], lead: [1340, 525],
} as Record<string, [number, number]>
const EDGES: [string, string][] = [
  ['warf', 'i1'], ['clari', 'i1'], ['inr', 'i2'], ['nose', 'i2'], ['gums', 'i2'], ['warf', 'i2'], ['i1o', 'lead'], ['i2o', 'lead'],
]
const bez = (p0: [number, number], p1: [number, number], u: number): [number, number] => {
  const c0: [number, number] = [p0[0] + (p1[0] - p0[0]) * 0.5, p0[1]]
  const c1: [number, number] = [p0[0] + (p1[0] - p0[0]) * 0.5, p1[1]]
  const v = 1 - u
  return [
    v * v * v * p0[0] + 3 * v * v * u * c0[0] + 3 * v * u * u * c1[0] + u * u * u * p1[0],
    v * v * v * p0[1] + 3 * v * v * u * c0[1] + 3 * v * u * u * c1[1] + u * u * u * p1[1],
  ]
}

const Inference: React.FC<{ t: number; at: number; y: number; title: string; source: string }> = ({ t, at, y, title, source }) => {
  const p = sp(t, at, { damping: 17, stiffness: 200 })
  return (
    <div style={{ ...card({ left: 760, top: y - 52, width: 470, height: 104, borderRadius: 20, border: `1px solid rgba(${C.lensRgb},0.35)`, padding: '18px 22px', boxSizing: 'border-box' }), opacity: clamp(p * 1.5), transform: `scale(${mix(0.8, 1, p)})` }}>
      <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 27, letterSpacing: '-0.02em', color: C.text }}>{title}</div>
      <div style={{ fontFamily: MONO, fontSize: 14, color: C.lens, marginTop: 8, opacity: 0.85 }}>{source}</div>
    </div>
  )
}

export const Thinks: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = S.thinks
  if (t < a - 0.05 || t > b + 0.3) return null
  const lead = sp(t, G.lead, { damping: 14, stiffness: 220 })
  const hitFlash = t >= G.lead ? Math.exp(-(t - G.lead) * 4) : 0
  const leave = ramp(t, b - 0.15, b + 0.15, EASE_IN)
  return (
    <AbsoluteFill style={{ opacity: 1 - leave, filter: `blur(${leave * 12}px)` }}>
      <Label t={t} at={a + 0.02} n="03" text="Thinks" x={140} y={84} />
      <div style={{ position: 'absolute', left: 140, top: 126 }}>
        <Rise t={t} at={a + 0.08} text="Then it thinks like a doctor." size={64} />
      </div>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        {EDGES.map(([f, to], i) => {
          const at = G.edges[i]
          const p = ramp(t, at, at + 0.35)
          if (p <= 0) return null
          const p0 = NODE[f]
          const p1 = NODE[to]
          const pts: string[] = []
          for (let k = 0; k <= 40 * p; k++) {
            const [x, y] = bez(p0, p1, k / 40)
            pts.push(`${x.toFixed(1)},${y.toFixed(1)}`)
          }
          const flow = ((t - at) * 0.9) % 1
          const [dx, dy] = bez(p0, p1, flow)
          return (
            <g key={i}>
              <polyline points={pts.join(' ')} fill="none" stroke={`rgba(${C.lensRgb},0.55)`} strokeWidth={2} style={{ filter: `drop-shadow(0 0 6px rgba(${C.lensRgb},0.6))` }} />
              {p >= 1 && <circle cx={dx} cy={dy} r={4} fill="#eaffe5" style={{ filter: `drop-shadow(0 0 8px ${C.lens})` }} />}
              <circle cx={p0[0]} cy={p0[1]} r={4} fill={C.lens} />
            </g>
          )
        })}
      </svg>
      <Inference t={t} at={G.infer[0]} y={350} title="Clarithromycin boosts warfarin" source="Warfarin label · interactions" />
      <Inference t={t} at={G.infer[1]} y={700} title="INR 5.4 while bleeding" source="BNF warfarin · high INR" />
      {/* the conclusion: a Note, with its reason */}
      <div
        style={{
          ...card({ left: 1340, top: 525 - 118, width: 480, height: 236, borderRadius: 24, border: `1.5px solid ${C.lens}`, background: 'linear-gradient(180deg, rgba(20,40,18,0.85), rgba(8,14,8,0.9))', padding: '26px 30px', boxSizing: 'border-box' }),
          opacity: clamp(lead * 1.5),
          transform: `scale(${mix(1.25, 1, lead)})`,
          boxShadow: `0 0 ${60 + 120 * hitFlash}px rgba(${C.lensRgb},${0.25 + 0.4 * hitFlash}), 0 40px 90px rgba(0,0,0,0.6)`,
        }}
      >
        <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 16, letterSpacing: '0.16em', color: C.lens, textShadow: glow(0.8) }}>▲ NOTE</div>
        <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 36, letterSpacing: '-0.035em', lineHeight: 1.12, color: C.text, marginTop: 14 }}>INR 5.4 + bleeding · stop, vitamin K</div>
        <div style={{ fontFamily: SANS, fontSize: 20, color: C.dim, marginTop: 14 }}>Why: clarithromycin pushed his INR up.</div>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 950 }}>
        <Rise t={t} at={G.lead + 0.35} text="Every line has a reason. Every reason has a source." size={36} weight={400} color={C.dim} track="-0.02em" stagger={0.03} />
      </div>
    </AbsoluteFill>
  )
}

// ======================================================================== 19-22 on the lens
const LENS = { w: 576, h: 288, s: 1.9 }

export const Lens: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = S.lens
  if (t < a - 0.1 || t > 22.5) return null
  const p = sp(t, a - 0.05, { damping: 20, stiffness: 120 })
  const land = cues.lensLand
  const box = ramp(t, land, land + 0.45)
  const flash = t >= land ? Math.exp(-(t - land) * 3) : 0
  const go = ramp(t, 21.85, 22.25, EASE_IN)
  const rx = mix(26, 7, p) + Math.sin(t * 0.8) * 1.5
  const ry = mix(-14, 0, p) + Math.sin(t * 0.6) * 2
  const blink = t > land && t < land + 1 ? (Math.floor((t - land) * 6) % 2 ? 0.3 : 1) : 1
  return (
    <AbsoluteFill>
      <div style={{ opacity: 1 - go }}>
        <Label t={t} at={a + 0.05} n="◉" text="On the lens · Even G2" x={W / 2 - 170} y={112} />
      </div>
      <AbsoluteFill style={{ background: `radial-gradient(36% 30% at 50% 46%, rgba(${C.lensRgb},${0.08 + 0.18 * flash}) 0%, transparent 100%)`, opacity: 1 - go }} />
      <div style={{ position: 'absolute', inset: 0, perspective: 2200 }}>
        <div
          style={{
            position: 'absolute',
            left: (W - LENS.w * LENS.s) / 2,
            top: mix(210, 300, go),
            width: LENS.w * LENS.s,
            height: LENS.h * LENS.s,
            transform: `rotateX(${rx}deg) rotateY(${ry}deg) scale(${mix(0.82, 1, p) * mix(1, 0.3, go)})`,
            transformOrigin: '50% 50%',
            opacity: clamp(p * 1.4) * (1 - go),
          }}
        >
          <div style={{ position: 'absolute', inset: 0, borderRadius: 26, background: 'linear-gradient(180deg, rgba(10,18,10,0.92), rgba(4,8,4,0.95))', border: `1.5px solid rgba(${C.lensRgb},0.8)`, boxShadow: `0 0 ${50 + 80 * flash}px rgba(${C.lensRgb},${0.18 + 0.3 * flash}), 0 60px 120px rgba(0,0,0,0.7)` }} />
          <div style={{ position: 'absolute', left: 0, top: 0, width: LENS.w, height: LENS.h, transform: `scale(${LENS.s})`, transformOrigin: '0 0', textShadow: glow(1) }}>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 14, height: 14, borderRadius: 14, background: C.lens, boxShadow: glow(1) }} />
              Listening · R. Menon
            </div>
            <div style={{ ...lensFont, position: 'absolute', right: 30, top: 12 }}>00:12</div>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 58 }}>Nosebleeds</div>
            <div style={{ ...lensFont, position: 'absolute', left: 16, top: 97 }}>Bleeding gums</div>
            {t >= land - 0.05 && <DrawBox x={14} y={196} w={548} h={78} p={box} />}
            <div style={{ position: 'absolute', left: 27, top: 205, opacity: ramp(t, land + 0.25, land + 0.5), textShadow: glow(1 + flash) }}>
              <div style={{ ...lensFont, display: 'flex', gap: 8 }}>
                <span style={{ opacity: blink }}>▲</span> Note
              </div>
              <div style={{ ...lensFont, marginTop: 6 }}>INR 5.4 + bleeding · stop, vitamin K</div>
            </div>
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', top: 818, width: '100%', textAlign: 'center', opacity: 1 - go }}>
        <Rise t={t} at={a + 0.6} text="One line. Right when it matters." size={64} />
        <div style={{ height: 14 }} />
        <Rise t={t} at={a + 1.35} text="Eyes stay on the patient." size={36} weight={400} color={C.dim} track="-0.02em" />
      </div>
    </AbsoluteFill>
  )
}

// ======================================================================== 22-26 writes
const OUT = [
  { tag: 'Visit note · SOAP', title: 'Mr R. Menon', lines: ['S  Nosebleeds, bleeding gums', 'O  INR 5.4', 'A  Over-anticoagulated: clarithromycin', 'P  Withhold warfarin, INR in 2 days'], app: 'notion' },
  { tag: 'Letter to the patient', title: 'Dear Mr Menon,', lines: ["Skip tonight's warfarin.", "We'll check your blood on Monday.", 'Bleeding that will not stop: call 999.'], app: 'telegram' },
  { tag: 'Follow-up', title: 'INR recheck', lines: ['Monday 30 Nov · 09:00', 'Mr R. Menon · 15 min'], app: 'calendar' },
  { tag: 'Order · practice nurse', title: 'INR test in 2 days', lines: ['On warfarin, INR 5.4 today', 'Clarithromycin started last week'], app: 'slack' },
]
const TILES = ['notion', 'telegram', 'calendar', 'slack', 'gmail', 'docs']
const tileX = (i: number) => W / 2 + (i - 2.5) * 176
const TILE_Y = 820

export const Writes: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = S.writes
  if (t < a - 0.05 || t > b + 0.1) return null
  const cw = 400
  const gap = 26
  const x0 = (W - (4 * cw + 3 * gap)) / 2
  const tap = cues.tap
  const press = t >= tap ? 1 - 0.08 * Math.sin(Math.PI * clamp((t - tap) / 0.25)) : 1
  const ring = ramp(t, tap, tap + 0.6)
  return (
    <AbsoluteFill style={exitStyle(t, b - 0.18, 0.22)}>
      <Label t={t} at={a + 0.02} n="04" text="Writes" x={140} y={104} />
      <div style={{ position: 'absolute', left: 140, top: 148 }}>
        <Rise t={t} at={a + 0.08} text="One tap writes the visit." size={78} />
      </div>
      {OUT.map((o, i) => {
        const p = sp(t, cues.outputs[i], { damping: 18, stiffness: 190 })
        const sent = cues.sent[i]
        const fly = ramp(t, sent, sent + 0.32, EASE_IN)
        const ti = TILES.indexOf(o.app)
        const hx = x0 + i * (cw + gap)
        const hy = 330
        const x = mix(mix(W / 2 - cw / 2, hx, p), tileX(ti) - cw / 2, fly)
        const y = mix(mix(560, hy, p), TILE_Y - 115, fly)
        return (
          <div key={i} style={{ ...card({ left: x, top: y, width: cw, height: 230, padding: '22px 24px', boxSizing: 'border-box' }), opacity: clamp(p * 1.5) * (1 - fly * 0.9), transform: `scale(${mix(0.4, 1, p) * mix(1, 0.12, fly)}) rotate(${mix((i - 1.5) * 8, 0, p)}deg)` }}>
            <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: '0.14em', color: C.lens, textTransform: 'uppercase' }}>{o.tag}</div>
            <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 27, letterSpacing: '-0.03em', color: C.text, marginTop: 12 }}>{o.title}</div>
            {o.lines.map((l, k) => (
              <div key={k} style={{ fontFamily: o.tag.startsWith('Visit') ? MONO : SANS, fontSize: o.tag.startsWith('Visit') ? 15 : 19, color: C.dim, marginTop: k ? 6 : 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</div>
            ))}
          </div>
        )
      })}
      {/* one tap */}
      <div style={{ position: 'absolute', left: W / 2 - 150, top: 612, width: 300, height: 64, opacity: sp(t, 22.75) * (1 - ramp(t, 24.5, 24.8)), transform: `scale(${press})` }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 64, border: `1.5px solid ${C.lens}`, background: `rgba(${C.lensRgb},${t >= tap ? 0.2 * (1 - ring) + 0.06 : 0.06})`, boxShadow: glow(0.8), display: 'grid', placeItems: 'center', fontFamily: SANS, fontWeight: 500, fontSize: 24, color: C.lens }}>Tap · send all</div>
        {t >= tap && <div style={{ position: 'absolute', left: 150 - 40 - ring * 220, top: 32 - 40 - ring * 220, width: 80 + ring * 440, height: 80 + ring * 440, borderRadius: 999, border: `1.5px solid rgba(${C.lensRgb},${0.8 * (1 - ring)})` }} />}
      </div>
      {TILES.map((id, i) => {
        const k = OUT.findIndex(o => o.app === id)
        const lit = k >= 0 ? ramp(t, cues.sent[k] + 0.22, cues.sent[k] + 0.4) : 0
        const ok = k >= 0 ? sp(t, cues.sent[k] + 0.3, { damping: 12, stiffness: 260 }) : 0
        return <AppTile key={id} id={id} x={tileX(i)} y={TILE_Y} size={104} lit={lit} appear={sp(t, 22.6 + i * 0.05)} sent={ok} />
      })}
      <div style={{ position: 'absolute', top: 640, width: '100%', textAlign: 'center' }}>
        <Rise t={t} at={cues.sent[3] + 0.45} text="Sent. Written while you talked." size={40} weight={500} color={C.text} track="-0.03em" />
      </div>
    </AbsoluteFill>
  )
}

// ======================================================================== 26-30 the end
export const End: React.FC<{ t: number }> = ({ t }) => {
  const f = cues.final
  if (t < f - 0.05) return null
  const flash = Math.exp(-(t - f) * 4)
  const fade = ramp(t, 29.35, 30, EASE_IO)
  return (
    <AbsoluteFill style={{ opacity: 1 - fade }}>
      <AbsoluteFill style={{ background: `radial-gradient(45% 40% at 50% 46%, rgba(${C.lensRgb},${0.1 + 0.3 * flash}) 0%, transparent 100%)` }} />
      <div style={{ position: 'absolute', top: 380, width: '100%' }}>
        <Lockup t={t} at={f + 0.02} scale={1.05} />
      </div>
      <div style={{ position: 'absolute', top: 540, width: '100%', textAlign: 'center' }}>
        <Rise t={t} at={f + 0.55} text="Look at the patient." size={52} weight={400} color={C.dim} track="-0.03em" />
      </div>
      <div style={{ position: 'absolute', top: 660, width: '100%', textAlign: 'center', fontFamily: MONO, fontWeight: 500, fontSize: 18, letterSpacing: '0.32em', color: C.lens, textShadow: glow(0.6), opacity: sp(t, f + 1.1) }}>
        READS · LISTENS · THINKS · WRITES
      </div>
      <div style={{ position: 'absolute', bottom: 56, width: '100%', textAlign: 'center', fontFamily: MONO, fontSize: 14, letterSpacing: '0.08em', color: C.faint, opacity: sp(t, f + 1.6) }}>
        A CONCEPT FOR EVEN G2 · HEADS UP HACKATHON · NOT AN OFFICIAL EVEN REALITIES PRODUCT
      </div>
    </AbsoluteFill>
  )
}
