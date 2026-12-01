import React from 'react'
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from 'remotion'
import { ramp } from '../motion'
import cues from './cues.json'
import { Stage } from './kit'
import { End, Facts, Lens, Listens, Open, Reads, Thinks, Title, Writes } from './scenes'

export const Film: React.FC = () => {
  const t = useCurrentFrame() / cues.fps
  const S = cues.sections
  const heat = Math.max(
    t >= cues.drop ? Math.exp(-(t - cues.drop) * 1.5) : 0,
    t >= cues.graph.lead ? Math.exp(-(t - cues.graph.lead) * 1.2) : 0,
    ramp(t, cues.final, cues.final + 0.3) * 0.8,
  )
  return (
    <AbsoluteFill>
      <Audio src={staticFile('score-punchy.wav')} />
      <Stage t={t} heat={heat} />
      {t < S.open[1] + 0.05 && <Open t={t} />}
      {t >= S.title[0] - 0.05 && t < S.title[1] + 0.05 && <Title t={t} />}
      <Reads t={t} />
      <Listens t={t} />
      <Thinks t={t} />
      <Facts t={t} />
      <Lens t={t} />
      <Writes t={t} />
      <End t={t} />
    </AbsoluteFill>
  )
}
