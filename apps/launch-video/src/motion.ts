import { Easing, spring, type SpringConfig } from 'remotion'
export const W = 1920
export const H = 1080
export const FPS = 30

export const EASE = Easing.bezier(0.2, 0.7, 0.1, 1)
export const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1)
export const EASE_IN = Easing.bezier(0.55, 0, 0.9, 0.4)

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a: number, b: number, p: number) => a + (b - a) * p

/** 0 -> 1 between seconds a and b, eased. */
export const ramp = (t: number, a: number, b: number, ease = EASE) => ease(clamp((t - a) / (b - a)))

/** A spring that starts at `at` seconds: snappy, a hint of overshoot. */
export const sp = (t: number, at: number, cfg: Partial<SpringConfig> = {}) =>
  t < at ? 0 : spring({ frame: (t - at) * FPS, fps: FPS, config: { damping: 17, stiffness: 190, mass: 0.85, ...cfg } })

/** Deterministic noise for layout and grain. */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
