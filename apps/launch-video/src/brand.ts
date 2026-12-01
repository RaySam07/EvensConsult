// Even Consult's launch look: Geist for a modern, tight display face, Geist Mono for data, Oxanium for
// the lens (as on the site), lens green from apps/site/src/style.css.
import { loadFont as loadGeist } from '@remotion/google-fonts/Geist'
import { loadFont as loadGeistMono } from '@remotion/google-fonts/GeistMono'
import { loadFont as loadOxanium } from '@remotion/google-fonts/Oxanium'

export const SANS = loadGeist('normal', { weights: ['300', '400', '500', '600'], subsets: ['latin'] }).fontFamily
export const MONO = loadGeistMono('normal', { weights: ['400', '500'], subsets: ['latin'] }).fontFamily
export const HUD = loadOxanium('normal', { weights: ['300', '400'], subsets: ['latin'] }).fontFamily

export const C = {
  bg: '#07080a',
  text: '#f4f5f2',
  dim: 'rgba(244,245,242,0.56)',
  faint: 'rgba(244,245,242,0.32)',
  line: 'rgba(255,255,255,0.10)',
  lens: '#7dff6e',
  lensRgb: '125, 255, 110',
  amber: '#ffb547',
  paper: '#ffffff',
}

export const glow = (k = 1) => `0 0 ${6 * k}px rgba(${C.lensRgb}, ${Math.min(0.9, 0.55 * k)}), 0 0 ${18 * k}px rgba(${C.lensRgb}, ${Math.min(0.5, 0.22 * k)})`
