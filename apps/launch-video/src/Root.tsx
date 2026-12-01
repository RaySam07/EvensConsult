import React from 'react'
import { Composition } from 'remotion'
import { Film } from './film/Film'
import { V2 } from './v2/V2'
import cuesV2 from './v2/cues.json'
import { LaunchAndDemo, Matte } from './matte/Matte'
import cues from './matte/cues.json'
import { FPS, H, W } from './motion'

// Launch: the green matte film, 30 s, to ship on its own.
// LaunchAndDemo: the same film handing straight over to the 2-minute demo (a slate until the recording exists).
// LaunchPunchy: the fast, beat-cut alternate.
export const Root: React.FC = () => (
  <>
    <Composition id="Launch" component={Matte} durationInFrames={Math.round(FPS * cues.seconds)} fps={FPS} width={W} height={H} />
    <Composition id="LaunchAndDemo" component={LaunchAndDemo} durationInFrames={Math.round(FPS * (cues.seconds + cues.demo.seconds))} fps={FPS} width={W} height={H} />
    <Composition id="LaunchV2" component={V2} durationInFrames={Math.round(FPS * cuesV2.seconds)} fps={FPS} width={W} height={H} />
    <Composition id="LaunchPunchy" component={Film} durationInFrames={FPS * 30} fps={FPS} width={W} height={H} />
  </>
)
