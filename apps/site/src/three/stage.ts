// A small WebGL stage: studio lighting from a room environment, soft floor shadow,
// and it only renders while its canvas is on screen.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  private visible = false
  private hooks: ((t: number) => void)[] = []

  constructor(private canvas: HTMLCanvasElement, fov = 30) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 50)
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(3, 4, 5)
    this.scene.add(key, new THREE.AmbientLight(0xffffff, 0.25))

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      if (!r.width || !r.height) return
      this.renderer.setSize(r.width, r.height, false)
      this.camera.aspect = r.width / r.height
      this.camera.updateProjectionMatrix()
    }
    new ResizeObserver(resize).observe(canvas)
    resize()
    new IntersectionObserver(([e]) => (this.visible = e.isIntersecting), { rootMargin: '120px' }).observe(canvas)
    this.renderer.setAnimationLoop(t => {
      if (!this.visible) return
      for (const h of this.hooks) h(t / 1000)
      this.renderer.render(this.scene, this.camera)
    })
  }

  onFrame(fn: (t: number) => void) {
    this.hooks.push(fn)
  }

  /** A soft radial shadow under the object. */
  floorShadow(size: number, y: number, opacity = 0.32) {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grad.addColorStop(0, 'rgba(0,0,0,1)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size * 0.42),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity, depthWrite: false }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    this.scene.add(mesh)
    return mesh
  }
}
