// Procedural smart glasses in the spirit of a round panto frame: rims, bridge, hinge housings
// that hold the display, temples. The Consult display is a plane inside the right lens that
// faces the wearer, so it reads correctly only from behind, as it would on the face.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export interface HudState {
  status: string
  clock: string
  bullets: string[]
  note?: { verb: string; text: string }
}

const W = 1024
const H = 512

export class Glasses {
  readonly group = new THREE.Group()
  readonly hud: THREE.Mesh
  private hudCanvas = document.createElement('canvas')
  private hudTexture: THREE.CanvasTexture
  private hudMat: THREE.MeshBasicMaterial
  private tintMat = new THREE.MeshBasicMaterial({ color: 0x030603, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })

  constructor() {
    const frame = new THREE.MeshPhysicalMaterial({ color: 0x17181b, roughness: 0.42, metalness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 })
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.14, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })

    const rim = (cx: number) => {
      const pts: THREE.Vector3[] = []
      const a = 0.47
      const b = 0.4
      const n = 2.5
      for (let i = 0; i < 96; i++) {
        const t = (i / 96) * Math.PI * 2
        const c = Math.cos(t)
        const s = Math.sin(t)
        const x = a * Math.sign(c) * Math.abs(c) ** (2 / n)
        const y = b * Math.sign(s) * Math.abs(s) ** (2 / n) * (s < 0 ? 1.06 : 1)
        pts.push(new THREE.Vector3(cx + x, y, 0))
      }
      const curve = new THREE.CatmullRomCurve3(pts, true)
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 220, 0.034, 14, true), frame)
      const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, p.y)))
      const lens = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), glass)
      lens.position.z = -0.004
      return [tube, lens]
    }
    this.group.add(...rim(-0.6), ...rim(0.6))

    const bridge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.16, 0.2, 0),
      new THREE.Vector3(-0.06, 0.25, 0.02),
      new THREE.Vector3(0.06, 0.25, 0.02),
      new THREE.Vector3(0.16, 0.2, 0),
    ])
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(bridge, 40, 0.03, 12), frame))

    for (const side of [-1, 1]) {
      const hinge = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.13, 0.22, 4, 0.04), frame)
      hinge.position.set(side * 1.1, 0.12, -0.06)
      this.group.add(hinge)
      const temple = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.13, 0.12, -0.14),
        new THREE.Vector3(side * 1.16, 0.11, -0.9),
        new THREE.Vector3(side * 1.15, 0.08, -1.7),
        new THREE.Vector3(side * 1.1, -0.12, -2.08),
      ])
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(temple, 60, 0.036, 12), frame))
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xdcdcdc, roughness: 0.2, transparent: true, opacity: 0.7 }))
      pad.position.set(side * 0.2, -0.12, -0.08)
      this.group.add(pad)
    }

    // the display, facing the wearer
    this.hudCanvas.width = W
    this.hudCanvas.height = H
    this.hudTexture = new THREE.CanvasTexture(this.hudCanvas)
    this.hudTexture.colorSpace = THREE.SRGBColorSpace
    this.hudMat = new THREE.MeshBasicMaterial({ map: this.hudTexture, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide })
    this.hud = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.37), this.hudMat)
    this.hud.rotation.y = Math.PI
    this.hud.position.set(-0.6, 0.02, -0.03)
    this.hud.renderOrder = 2
    // a faint smoked backing so the light display reads against a bright room in a render
    const tint = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.43), this.tintMat)
    tint.position.set(-0.6, 0.02, -0.02)
    tint.renderOrder = 1
    this.group.add(tint, this.hud)
    this.draw({ status: '● Listening', clock: '00:00', bullets: [] })
  }

  set hudOpacity(v: number) {
    this.hudMat.opacity = v
    this.tintMat.opacity = v * 0.45
  }

  draw(s: HudState) {
    const g = this.hudCanvas.getContext('2d')!
    g.clearRect(0, 0, W, H)
    g.fillStyle = '#7dff6e'
    g.textBaseline = 'top'
    g.font = '400 38px Oxanium, Arial, sans-serif'
    g.globalAlpha = 0.6
    g.fillText(s.status, 28, 22)
    const cw = g.measureText(s.clock).width
    g.fillText(s.clock, W - 28 - cw, 22)
    g.font = '400 60px Oxanium, Arial, sans-serif'
    const shown = s.bullets.slice(-3)
    shown.forEach((b, i) => {
      g.globalAlpha = i === shown.length - 1 ? 1 : i === shown.length - 2 ? 0.7 : 0.45
      g.fillText(b, 28, 92 + i * 76)
    })
    if (s.note) {
      g.globalAlpha = 1
      g.strokeStyle = '#7dff6e'
      g.lineWidth = 5
      const y = 330
      g.beginPath()
      g.roundRect(18, y, W - 36, 160, 14)
      g.stroke()
      g.font = '400 34px Oxanium, Arial, sans-serif'
      g.globalAlpha = 0.75
      g.fillText(`▲ ${s.note.verb}`, 44, y + 20)
      g.globalAlpha = 1
      g.font = '400 62px Oxanium, Arial, sans-serif'
      g.fillText(s.note.text, 44, y + 72)
    }
    this.hudTexture.needsUpdate = true
  }
}
