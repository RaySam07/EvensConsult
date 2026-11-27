// A smart ring: brushed metal band with a dark touch surface on top.
import * as THREE from 'three'

function band(inner: number, outer: number, width: number, r: number) {
  // rounded-rectangle cross-section, revolved around the Y axis
  const pts: THREE.Vector2[] = []
  const hw = width / 2
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2)
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r))
    }
  }
  corner(outer - r, hw - r, 0)
  corner(inner + r, hw - r, Math.PI / 2)
  corner(inner + r, -hw + r, Math.PI)
  corner(outer - r, -hw + r, (3 * Math.PI) / 2)
  pts.push(pts[0].clone())
  return pts
}

export function buildRing() {
  const group = new THREE.Group()
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xc4c4c2, metalness: 1, roughness: 0.26, clearcoat: 0.3 })
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x1b1c1e, metalness: 0.3, roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.2 })
  group.add(new THREE.Mesh(new THREE.LatheGeometry(band(0.86, 1.02, 0.48, 0.07), 128), metal))
  const pad = new THREE.Mesh(new THREE.LatheGeometry(band(1.0, 1.045, 0.36, 0.02), 64, -0.42, 0.84), dark)
  group.add(pad)
  return group
}
