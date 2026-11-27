import './style.css'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import * as THREE from 'three'
import { VISIT, clock, type Line } from './visit'
import { Stage } from './three/stage'
import { Glasses } from './three/glasses'
import { buildRing } from './three/ring'

gsap.registerPlugin(ScrollTrigger)

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[]
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
if (reduce) document.documentElement.classList.add('is-static')

// ---------- links to the working studio ----------
const studio = (import.meta.env.VITE_STUDIO_URL as string | undefined) ?? `http://${location.hostname || 'localhost'}:5174`
$$<HTMLAnchorElement>('[data-studio]').forEach(a => (a.href = studio))

// ---------- smooth scroll ----------
let lenis: Lenis | undefined
if (!reduce) {
  lenis = new Lenis({ lerp: 0.09 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add(t => lenis!.raf(t * 1000))
  gsap.ticker.lagSmoothing(0)
}
const menu = $<HTMLButtonElement>('#menu')
const links = $('#links')
const closeMenu = () => {
  links.classList.remove('open')
  menu.setAttribute('aria-expanded', 'false')
}
menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(links.classList.toggle('open'))))
document.addEventListener('click', e => {
  const a = (e.target as HTMLElement).closest('a[href^="#"]')
  if (!a) return
  const id = a.getAttribute('href')!
  const el = id === '#top' ? document.body : document.querySelector(id)
  if (!el) return
  e.preventDefault()
  closeMenu()
  if (lenis) lenis.scrollTo(el as HTMLElement, { offset: id === '#top' ? 0 : -60, duration: 1.5 })
  else el.scrollIntoView()
})

// ---------- headings arrive word by word ----------
function split(el: HTMLElement) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walk.nextNode()) nodes.push(walk.currentNode as Text)
  for (const n of nodes) {
    const frag = document.createDocumentFragment()
    n.data.split(/(\s+)/).forEach(part => {
      if (!part) return
      if (/^\s+$/.test(part)) return frag.append(part)
      const w = document.createElement('span')
      w.className = 'w'
      const inner = document.createElement('span')
      inner.textContent = part
      w.append(inner)
      frag.append(w)
    })
    n.replaceWith(frag)
  }
}
$$('.split').forEach(split)
if (!reduce) {
  for (const h of $$('.split')) {
    if (h.closest('.hero')) continue
    gsap.from($$('.w > span', h), { yPercent: 110, duration: 1.1, ease: 'power4.out', stagger: 0.035, scrollTrigger: { trigger: h, start: 'top 88%' } })
  }
  for (const p of $$('.lede, .cap, .tile .bl-text p, .side li')) {
    gsap.from(p, { opacity: 0, y: 18, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: p, start: 'top 92%' } })
  }
}

// ---------- lens boxes: four edges drawn in order, like the G2 drawing a border ----------
function edges(host: HTMLElement) {
  host.querySelector('svg.draw')?.remove()
  const make = (k: string) => {
    const e = document.createElement('span')
    e.className = `edge ${k}`
    e.setAttribute('aria-hidden', 'true')
    host.prepend(e)
    return e
  }
  return { t: make('t'), r: make('r'), b: make('b'), l: make('l') }
}
type Box = ReturnType<typeof edges>
const clearBox = (b: Box) => {
  gsap.killTweensOf([b.t, b.r, b.b, b.l])
  gsap.set([b.t, b.b], { scaleX: 0 })
  gsap.set([b.r, b.l], { scaleY: 0 })
}
const fillBox = (b: Box) => gsap.set([b.t, b.r, b.b, b.l], { scaleX: 1, scaleY: 1 })
function drawBox(b: Box, dur = 0.75) {
  const tl = gsap.timeline()
  tl.fromTo(b.t, { scaleX: 0 }, { scaleX: 1, duration: dur * 0.32, ease: 'none' })
  tl.fromTo(b.r, { scaleY: 0 }, { scaleY: 1, duration: dur * 0.18, ease: 'none' })
  tl.fromTo(b.b, { scaleX: 0 }, { scaleX: 1, duration: dur * 0.32, ease: 'none' })
  tl.fromTo(b.l, { scaleY: 0 }, { scaleY: 1, duration: dur * 0.18, ease: 'none' })
  return tl
}

// ---------- nav: current section ----------
for (const a of $$<HTMLAnchorElement>('.links a')) {
  const sec = document.querySelector(a.getAttribute('href')!)
  if (sec) ScrollTrigger.create({ trigger: sec, start: 'top center', end: 'bottom center', onToggle: s => a.classList.toggle('on', s.isActive) })
}

// ---------- a lens that writes itself ----------
function lensWriter(root: HTMLElement) {
  const list = $('.bullets', root)
  const note = $('.note', root)
  const box = edges(note)
  const verb = $('.nrow span:first-child', note)
  const why = $('.nrow span:last-child', note)
  const text = $('.ntext', note)
  const clockEl = $('.clock', root)
  const statusEl = $('.status', root)
  return {
    reset() {
      list.replaceChildren()
      gsap.killTweensOf(note)
      clearBox(box)
      gsap.set(note, { opacity: 0 })
      if (clockEl) clockEl.textContent = '00:00'
    },
    status(s: string, live = false) {
      if (!statusEl) return
      statusEl.textContent = s
      statusEl.classList.toggle('live', live)
    },
    clock(t: number) {
      if (clockEl) clockEl.textContent = clock(t)
    },
    bullet(t: string) {
      const s = document.createElement('span')
      s.className = 'bl'
      s.textContent = t
      list.append(s)
      while (list.children.length > 3) list.firstElementChild!.remove()
      const kids = [...list.children]
      kids.forEach((k, i) => {
        k.classList.toggle('old2', kids.length === 3 && i === 0)
        k.classList.toggle('old1', i === kids.length - 2)
      })
      if (!reduce) gsap.fromTo(s, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: Math.min(1.1, 0.3 + t.length * 0.024), ease: 'none' })
    },
    note(n: Line['note']) {
      if (!n) {
        gsap.to(note, { opacity: 0, duration: 0.4 })
        return
      }
      verb.textContent = n.verb === 'Note' ? '▲ Note' : n.verb
      if (why && n.why !== undefined) why.textContent = n.why
      text.textContent = n.text
      gsap.set(note, { opacity: 1 })
      if (reduce) {
        fillBox(box)
        return
      }
      drawBox(box)
      gsap.fromTo([$('.nrow', note), text], { opacity: 0, y: 6 }, { opacity: 1, y: 0, stagger: 0.08, delay: 0.25, duration: 0.5 })
      if (n.verb === 'Note') gsap.fromTo(verb, { opacity: 1 }, { opacity: 0.25, repeat: 3, yoyo: true, duration: 0.16, delay: 0.8 })
    },
  }
}

// ---------- 1 · hero: a looping film ----------
{
  const hero = $('.hero')
  const photo = $('.photo', hero)
  const lensEl = $('.hero-lens')
  const w = lensWriter(lensEl)
  const who = $('.subtitle .who')
  const said = $('.subtitle .said')
  if (reduce) {
    ;['Chest tightness · 3 days', 'Worse on stairs', 'Took ibuprofen this week'].forEach(b => w.bullet(b))
    w.note({ verb: 'Note', text: 'On warfarin · avoid NSAIDs', why: 'Handled in one tap' })
    w.clock(40)
  } else {
    const intro = gsap.timeline()
    intro.fromTo(photo, { scale: 1.16, opacity: 0 }, { scale: 1.06, opacity: 1, duration: 2.4, ease: 'power2.out' })
    intro.from($$('.w > span', hero), { yPercent: 110, duration: 1.2, ease: 'power4.out', stagger: 0.06 }, 0.5)
    intro.from(lensEl, { opacity: 0, y: 24, duration: 1.2, ease: 'power3.out' }, 1.1)
    intro.from($$('.bl-text > *', hero), { opacity: 0, y: 16, duration: 1, stagger: 0.12 }, 1.3)
    intro.from($('.sq', hero), { opacity: 0, scale: 0.8, duration: 0.8 }, 1.5)
    gsap.to(photo, { scale: 1, xPercent: -1.2, duration: 22, ease: 'sine.inOut', repeat: -1, yoyo: true, delay: 2.4 })

    const lines = VISIT.slice(1, 9)
    const film = gsap.timeline({ repeat: -1, repeatDelay: 3.5, paused: true, onRepeat: () => w.reset() })
    film.call(() => w.reset(), [], 0)
    let t = 0.4
    for (const l of lines) {
      const dur = 1.1 + l.text.split(' ').length * 0.17
      film.call(() => {
        who.textContent = l.who
        said.textContent = l.text
        w.clock(l.at)
      }, [], t)
      film.fromTo('.subtitle', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45 }, t)
      l.bullets?.forEach((b, i) => film.call(() => w.bullet(b), [], t + dur - 0.3 + i * 0.5))
      if (l.note !== undefined) film.call(() => w.note(l.note), [], t + dur + 0.2)
      t += dur + 0.7
    }
    film.to('.subtitle', { opacity: 0, duration: 0.6 }, t + 1.5)
    film.fromTo('.hero .progress i', { scaleX: 0 }, { scaleX: 1, duration: t + 2.1, ease: 'none' }, 0)
    intro.call(() => {
      film.play()
    })
    ScrollTrigger.create({ trigger: hero, start: 'top bottom', end: 'bottom top', onToggle: s => (s.isActive && intro.progress() === 1 ? film.play() : film.pause()) })

    gsap.to($('.media', hero), { yPercent: 12, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } })
    gsap.to(lensEl, { yPercent: -40, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } })
    hero.addEventListener('pointermove', e => {
      const r = hero.getBoundingClientRect()
      const dx = (e.clientX - r.left) / r.width - 0.5
      const dy = (e.clientY - r.top) / r.height - 0.5
      gsap.to(lensEl, { rotationY: dx * 7, rotationX: -dy * 5, transformPerspective: 900, duration: 1.2, ease: 'power3.out' })
    })
  }
  $('.sq', hero).addEventListener('click', () => {
    lenis ? lenis.scrollTo('#listen', { offset: -60, duration: 1.6 }) : $('#listen').scrollIntoView()
    setTimeout(() => player.play(true), reduce ? 0 : 1500)
  })
}

// ---------- 2 · the problem ----------
{
  const count = $('[data-count]')
  const show = (v: number) => {
    count.textContent = v >= 1.97 ? '2' : v.toFixed(1)
  }
  const mm = gsap.matchMedia()
  mm.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', () => {
    const c = { v: 0 }
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.problem', start: 'top 68px', end: '+=110%', scrub: 0.6, pin: true } })
    tl.to(c, { v: 2, duration: 1, ease: 'power1.out', onUpdate: () => show(c.v) }, 0)
    tl.to('.shot .photo', { filter: 'brightness(0.3) saturate(0) contrast(1.1)', scale: 1.06, duration: 1 }, 0.3)
    tl.to('.swap .before', { opacity: 0, y: -12, duration: 0.35 }, 0.8)
    tl.fromTo('.swap .after', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35 }, 0.9)
    tl.fromTo('.chip-lens', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.45 }, 1.0)
  })
  mm.add('(max-width: 900px), (prefers-reduced-motion: reduce)', () => {
    const c = { v: 0 }
    gsap.to(c, { v: 2, duration: reduce ? 0 : 1.6, ease: 'power2.out', onUpdate: () => show(c.v), scrollTrigger: { trigger: '.stat', start: 'top 75%' } })
    gsap.set('.swap .before', { opacity: 0 })
    gsap.set(['.swap .after', '.chip-lens'], { opacity: 1 })
  })
}

// ---------- 3 · the three powers ----------
{
  const cards = $$('.card')
  let current = 0
  let touched = false
  const open = (i: number, byUser = false) => {
    if (byUser) touched = true
    current = i
    cards.forEach((c, j) => {
      c.classList.toggle('open', j === i)
      $('.plus', c).setAttribute('aria-expanded', String(j === i))
    })
    if (!reduce) gsap.fromTo($$('.card-lens > *', cards[i]), { opacity: 0, y: 12 }, { opacity: 1, y: 0, stagger: 0.12, duration: 0.6, delay: 0.35, ease: 'power3.out' })
  }
  cards.forEach((c, i) => {
    c.addEventListener('click', () => open(i, true))
    $('.plus', c).addEventListener('click', e => {
      e.stopPropagation()
      open(i, true)
    })
  })
  let inView = false
  ScrollTrigger.create({ trigger: '.cards', start: 'top 80%', end: 'bottom 20%', onToggle: s => (inView = s.isActive) })
  if (!reduce) setInterval(() => !touched && inView && innerWidth > 900 && open((current + 1) % cards.length), 5200)
}

// ---------- 4 · hear a visit ----------
class Player {
  private token = 0
  private running = false
  private w = lensWriter($('#playerLens'))
  private btn = $<HTMLButtonElement>('#play')
  private out = $('#transcript')
  private bar = $('.listen .progress i')
  private voices: SpeechSynthesisVoice[] = []
  private hud = $('.hud')
  private mm = $('[data-mm]')
  private ss = $('[data-ss]')
  private spk = $('[data-spk]')
  private shown = { t: 0 }

  private dial(at: number, who?: string) {
    const show = () => {
      const s = Math.round(this.shown.t)
      this.mm.textContent = String(Math.floor(s / 60)).padStart(2, '0')
      this.ss.textContent = String(s % 60).padStart(2, '0')
    }
    gsap.to(this.shown, { t: at, duration: reduce ? 0 : 0.9, ease: 'power1.out', onUpdate: show, onComplete: show })
    this.spk.textContent = who ? `◉ ${who}` : '◌ Waiting'
  }

  constructor() {
    this.btn.addEventListener('click', () => (this.running ? this.stop() : this.play()))
    if ('speechSynthesis' in window) {
      const load = () => (this.voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en')))
      load()
      speechSynthesis.addEventListener('voiceschanged', load)
    } else $('#voices').closest('label')!.setAttribute('hidden', '')
    ScrollTrigger.create({ trigger: '.listen', start: 'top bottom', end: 'bottom top', onLeave: () => this.stop(), onLeaveBack: () => this.stop() })
  }

  private voiceFor(who: Line['who']) {
    if (!this.voices.length) return undefined
    const male = this.voices.find(v => /guy|david|daniel|mark|male|george|ryan/i.test(v.name))
    const female = this.voices.find(v => /aria|zira|jenny|samantha|female|sonia|libby/i.test(v.name))
    return who === 'Doctor' ? female ?? this.voices[0] : male ?? this.voices[1] ?? this.voices[0]
  }

  private speak(l: Line, my: number) {
    const voiced = $<HTMLInputElement>('#voices').checked && 'speechSynthesis' in window
    if (!voiced) return wait(800 + l.text.split(' ').length * 240)
    return new Promise<void>(res => {
      const u = new SpeechSynthesisUtterance(l.text)
      const v = this.voiceFor(l.who)
      if (v) u.voice = v
      u.rate = l.who === 'Doctor' ? 1.02 : 0.95
      u.pitch = l.who === 'Doctor' ? 1.05 : 0.85
      u.onend = () => res()
      u.onerror = () => res()
      if (my === this.token) speechSynthesis.speak(u)
      else res()
    })
  }

  private say(l: Line) {
    const d = document.createElement('div')
    const i = document.createElement('i')
    i.textContent = l.who
    d.append(i, l.text)
    this.out.append(d)
    while (this.out.children.length > 4) this.out.firstElementChild!.remove()
    if (!reduce) gsap.from(d, { opacity: 0, y: 10, duration: 0.5 })
  }

  async play(voices?: boolean) {
    if (voices !== undefined) $<HTMLInputElement>('#voices').checked = voices
    this.stop()
    const my = ++this.token
    this.running = true
    this.btn.textContent = 'Stop'
    this.out.replaceChildren()
    this.w.reset()
    this.shown.t = 0
    this.dial(0)
    this.w.status('● Listening', true)
    const total = VISIT.at(-1)!.at
    for (const l of VISIT) {
      if (my !== this.token) return
      this.w.clock(l.at)
      this.dial(l.at, l.who)
      this.say(l)
      gsap.to(this.bar, { scaleX: l.at / total, duration: 0.6 })
      this.hud.classList.add('talking')
      await this.speak(l, my)
      this.hud.classList.remove('talking')
      if (my !== this.token) return
      l.bullets?.forEach((b, k) => setTimeout(() => my === this.token && this.w.bullet(b), k * 380))
      if (l.note !== undefined) this.w.note(l.note)
      await wait(450)
    }
    this.spk.textContent = '◌ Visit closed'
    this.w.status('Visit closed')
    this.w.note({ verb: 'Check', text: 'Close visit? · ring tap sends all', why: '4 apps' })
    this.running = false
    this.btn.textContent = 'Play again'
  }

  stop() {
    this.token++
    if ('speechSynthesis' in window) speechSynthesis.cancel()
    this.hud.classList.remove('talking')
    if (!this.running) return
    this.spk.textContent = '◌ Paused'
    this.running = false
    this.btn.textContent = 'Play the visit'
  }
}
const player = new Player()

// ---------- 5 · the moment ----------
{
  const bigBox = edges($('.big-note'))
  clearBox(bigBox)
  const items = $$('.timeline li')
  const build = (tl: gsap.core.Timeline) => {
    tl.to('.track .fill', { scaleX: 1, ease: 'none', duration: 1 }, 0)
    tl.to('.track .dot', { left: '100%', ease: 'none', duration: 1 }, 0)
    items.forEach((li, i) => tl.to(li, { color: '#ffffff', duration: 0.05 }, 0.08 + i * 0.24))
    tl.add(drawBox(bigBox, 0.18), 0.5)
    tl.fromTo(['.big-note .nrow', '.big-note .ntext'], { opacity: 0, y: 16 }, { opacity: 1, y: 0, stagger: 0.05, duration: 0.14 }, 0.56)
    tl.fromTo('.moment', { boxShadow: 'inset 0 0 0 0px rgba(125,255,110,0)' }, { boxShadow: 'inset 0 0 0 2px rgba(125,255,110,0.75)', duration: 0.04, yoyo: true, repeat: 1 }, 0.55)
    tl.fromTo('.why div', { opacity: 0, x: 24 }, { opacity: 1, x: 0, stagger: 0.06, duration: 0.14 }, 0.68)
  }
  const mm = gsap.matchMedia()
  mm.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', () => {
    build(gsap.timeline({ scrollTrigger: { trigger: '#momentPin', start: 'top 68px', end: '+=150%', scrub: 0.6, pin: true } }))
  })
  mm.add('(max-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
    build(gsap.timeline({ scrollTrigger: { trigger: '.moment', start: 'top 60%' } }).timeScale(0.45))
  })
  if (reduce) {
    fillBox(bigBox)
    gsap.set('.track .fill', { scaleX: 0.58 })
  }
}

// ---------- 6 · one tap: the ring and four apps ----------
{
  const ringStage = new Stage($<HTMLCanvasElement>('#ring'), 26)
  const ring = buildRing()
  ring.rotation.set(1.05, 0, 0.35)
  ringStage.scene.add(ring)
  ringStage.camera.position.set(0, 0, 6.2)
  const tap = { s: 1 }
  ringStage.onFrame(t => {
    ring.rotation.z = 0.35 + (reduce ? 0 : t * 0.35)
    ring.rotation.x = 1.05 + Math.sin(t * 0.8) * 0.06
    ring.scale.setScalar(tap.s)
  })
  if (!reduce) {
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.onetap', start: 'top 65%' } })
    tl.to(tap, { s: 0.9, duration: 0.15, ease: 'power2.in' })
    tl.to(tap, { s: 1, duration: 0.6, ease: 'elastic.out(1, 0.4)' })
    tl.fromTo('.ring i', { scale: 0.35, opacity: 0.9 }, { scale: 1.45, opacity: 0, duration: 1.6, stagger: 0.22, ease: 'power2.out' }, 0.1)
    tl.fromTo('.app', { opacity: 0, x: (i: number) => 380 - i * 90, y: -260, scale: 0.55, rotation: (i: number) => (i - 1.5) * 9 }, { opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, duration: 1.15, ease: 'back.out(1.2)', stagger: 0.11 }, 0.35)
  }
}

// ---------- 7 · the glasses, turning to the doctor's side ----------
{
  const stage = new Stage($<HTMLCanvasElement>('#glasses'), 26)
  const g = new Glasses()
  const pivot = new THREE.Group()
  g.group.position.z = 0.75
  pivot.add(g.group)
  stage.scene.add(pivot)
  stage.floorShadow(3.4, -0.66, 0.26)
  const cam = stage.camera
  let p = reduce ? 1 : 0
  let mx = 0
  let my = 0
  let drawn = -1
  document.fonts.ready.then(() => (drawn = -99))
  const steps = [
    { at: 0.68, bullets: ['Chest tightness · 3 days'] },
    { at: 0.76, bullets: ['Chest tightness · 3 days', 'Worse on stairs'] },
    { at: 0.84, bullets: ['Chest tightness · 3 days', 'Worse on stairs', 'Took ibuprofen this week'] },
    { at: 0.9, bullets: ['Chest tightness · 3 days', 'Worse on stairs', 'Took ibuprofen this week'], note: { verb: 'Note', text: 'On warfarin · avoid NSAIDs' } },
  ]
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
  // start: front three-quarter. end: behind the frame, looking past the right lens at the patient.
  const pose = { r0: -0.6, r1: Math.PI - 0.42, x0: -0.1, x1: 0.09, y0: 0.42, y1: 0.55, z0: 5.4, z1: 5.3, ox: 0, live: -1 }
  if (import.meta.env.DEV) Object.assign(window, { __pose: pose })
  const narrow = matchMedia('(max-width: 900px)')
  stage.onFrame(t => {
    if (pose.live >= 0) p = pose.live
    const e = ease(p)
    pivot.rotation.y = pose.r0 + e * (pose.r1 - pose.r0) + mx * 0.14 + (reduce ? 0 : Math.sin(t * 0.5) * 0.015)
    pivot.rotation.x = pose.x0 + e * (pose.x1 - pose.x0) + my * 0.06
    pivot.position.set(e * pose.ox, reduce ? 0 : Math.sin(t * 1.1) * 0.018, 0)
    const fit = narrow.matches ? 1.5 : 1
    cam.position.set(0, (pose.y0 + e * (pose.y1 - pose.y0)) * fit, (pose.z0 + e * (pose.z1 - pose.z0)) * fit)
    cam.lookAt(0, -0.02, 0)
    g.hudOpacity = clamp01((p - 0.62) / 0.12)
    let k = -1
    steps.forEach((s, i) => p >= s.at && (k = i))
    if (k !== drawn) {
      drawn = k
      const s = steps[k]
      g.draw({ status: '● Listening', clock: k < 0 ? '00:00' : ['00:06', '00:15', '00:40', '00:41'][k], bullets: s?.bullets ?? [], note: s?.note })
    }
    gsap.set('.frame.back', { opacity: clamp01((p - 0.45) / 0.25), scale: 0.94 + clamp01((p - 0.45) / 0.4) * 0.06, x: -mx * 12, y: -my * 8 })
    gsap.set('.frame.front', { opacity: clamp01((p - 0.88) / 0.08), x: mx * 18, y: my * 12 })
    gsap.set('.stage-cap', { opacity: 1 - clamp01(p / 0.3) })
  })
  $('#stage').addEventListener('pointermove', e => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    gsap.to({ x: mx, y: my }, { x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5, duration: 0.9, ease: 'power3.out', onUpdate() { mx = (this.targets()[0] as { x: number }).x; my = (this.targets()[0] as { y: number }).y } })
  })
  const lines = $$('.side li i')
  const mm = gsap.matchMedia()
  mm.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', () => {
    gsap.set(lines, { scaleX: 0 })
    ScrollTrigger.create({
      trigger: '#builtPin',
      start: 'top 68px',
      end: '+=160%',
      pin: true,
      scrub: 0.8,
      onUpdate: s => {
        p = s.progress
        lines.forEach((l, i) => gsap.set(l, { scaleX: clamp01((p - 0.1 - i * 0.07) / 0.15) }))
      },
    })
  })
  mm.add('(max-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
    const o = { p: 0 }
    gsap.to(o, { p: 1, duration: 6, ease: 'none', onUpdate: () => { p = o.p }, scrollTrigger: { trigger: '#stage', start: 'top 70%' } })
  })
}

// ---------- 8 · clinics and the closing line ----------
if (!reduce) {
  gsap.from('.figures > div', { opacity: 0, y: 20, stagger: 0.12, duration: 1, scrollTrigger: { trigger: '.clinics', start: 'top 70%' } })
  gsap.fromTo('.clinics .photo', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.clinics', start: 'top bottom', end: 'bottom top', scrub: true } })
  gsap.to('.mark-line i', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '.foot', start: 'top bottom', end: 'bottom bottom', scrub: true } })
} else gsap.set('.mark-line i', { scaleX: 1 })

window.addEventListener('load', () => ScrollTrigger.refresh())
