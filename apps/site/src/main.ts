// Even Consult site. No scroll-jacking: native scroll, one calm fade per section, and the motion lives
// on the lens (bullets writing, the note box drawing, the visit clock counting) and inside the footage.
import '@fontsource/hanken-grotesk/200.css'
import '@fontsource/hanken-grotesk/300.css'
import '@fontsource/hanken-grotesk/400.css'
import '@fontsource/noto-sans-devanagari/400.css'
import '@fontsource/oxanium/300.css'
import '@fontsource/oxanium/400.css'
import '@fontsource/doto/700.css'
import './style.css'
import { VISIT, clock, type Line } from './visit'

document.documentElement.classList.add('js')
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[]
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------- links to the working studio ----------
// Static hosting cannot detect whether a local Studio is running without producing
// browser network errors, so voice links are enabled only when explicitly configured.
const studio = import.meta.env.VITE_STUDIO_URL as string | undefined
if (studio) $$<HTMLAnchorElement>('[data-studio]').forEach(a => { a.href = studio; a.textContent = 'Try it with your voice' })

// ---------- nav ----------
const menu = $<HTMLButtonElement>('#menu')
const links = $('#links')
menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(links.classList.toggle('open'))))
links.addEventListener('click', () => {
  links.classList.remove('open')
  menu.setAttribute('aria-expanded', 'false')
})
const navObs = new IntersectionObserver(
  es => es.forEach(e => $$(`.links a[href="#${e.target.id}"]`).forEach(a => a.classList.toggle('on', e.isIntersecting))),
  { rootMargin: '-45% 0px -50% 0px' },
)
$$('.links a').forEach(a => {
  const t = document.querySelector(a.getAttribute('href')!)
  if (t) navObs.observe(t)
})

// ---------- one calm fade per block, siblings a beat apart ----------
const revObs = new IntersectionObserver(
  es =>
    es.forEach(e => {
      if (!e.isIntersecting) return
      const el = e.target as HTMLElement
      const sibs = [...(el.parentElement?.children ?? [])].filter(c => c.classList.contains('reveal'))
      el.style.transitionDelay = `${Math.max(0, sibs.indexOf(el)) * 90}ms`
      el.classList.add('in')
      revObs.unobserve(el)
    }),
  { rootMargin: '0px 0px -10% 0px' },
)
$$('.reveal').forEach(el => revObs.observe(el))

// ---------- footage: load near the viewport, play only while visible ----------
const vids = $$<HTMLVideoElement>('video.bg')
const vidObs = new IntersectionObserver(
  es =>
    es.forEach(e => {
      const v = e.target as HTMLVideoElement
      if (e.isIntersecting) {
        // big screens get the 4K file, phones the light one, everyone else the middle
        const px = innerWidth * devicePixelRatio
        const pick = px >= 2200 ? v.dataset.hi : px < 1300 ? v.dataset.lo : undefined
        if (!v.src && v.dataset.src) v.src = pick ?? v.dataset.src
        v.play().catch(() => {})
      } else v.pause()
    }),
  { rootMargin: '200px 0px' },
)
if (!reduce) vids.forEach(v => vidObs.observe(v))

// ---------- a lens that writes itself ----------
class Lens {
  private list: HTMLElement
  private noteEl: HTMLElement
  private shown = 0
  private raf = 0
  constructor(private root: HTMLElement) {
    this.list = $('.bullets', root)
    this.noteEl = $('.note', root)
    this.noteEl.classList.add('draw')
    for (const k of ['t', 'r', 'b', 'l']) {
      const e = document.createElement('span')
      e.className = `edge ${k}`
      this.noteEl.prepend(e)
    }
  }
  reset() {
    this.list.replaceChildren()
    this.noteEl.classList.remove('on')
    this.dial(0, true)
  }
  status(s: string) {
    const el = this.root.querySelector('[data-status]')
    if (el) el.textContent = s
  }
  speaker(s: string) {
    const el = this.root.querySelector('[data-spk]')
    if (el) el.textContent = s
  }
  talking(on: boolean) {
    this.root.classList.toggle('talking', on)
  }
  dial(to: number, now = false) {
    const mm = this.root.querySelector('[data-mm]')
    const ss = this.root.querySelector('[data-ss]')
    const ck = this.root.querySelector('[data-clock]')
    if (ck) ck.textContent = clock(to)
    cancelAnimationFrame(this.raf)
    const from = this.shown
    const t0 = performance.now()
    const dur = now || reduce ? 0 : 900
    const step = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1
      const v = Math.round(from + (to - from) * (1 - (1 - k) ** 2))
      this.shown = v
      if (mm) mm.textContent = String(Math.floor(v / 60)).padStart(2, '0')
      if (ss) ss.textContent = String(v % 60).padStart(2, '0')
      if (k < 1) this.raf = requestAnimationFrame(step)
    }
    step(t0)
  }
  bullet(t: string) {
    this.list.querySelector('.idle')?.remove()
    const s = document.createElement('span')
    s.className = reduce ? 'bl' : 'bl write'
    s.textContent = t
    this.list.append(s)
    while (this.list.children.length > 3) this.list.firstElementChild!.remove()
    const kids = [...this.list.children]
    kids.forEach((k, i) => {
      k.classList.toggle('o2', kids.length === 3 && i === 0)
      k.classList.toggle('o1', i === kids.length - 2)
    })
  }
  note(n: Line['note']) {
    const el = this.noteEl
    if (!n) return el.classList.remove('on')
    const verb = $('.verb', el)
    verb.textContent = n.verb === 'Note' ? '▲ Note' : n.verb
    $('.why', el).textContent = n.why ?? ''
    $('.ntext', el).textContent = n.text
    el.classList.remove('on')
    void el.offsetWidth
    el.classList.add('on')
    verb.classList.toggle('flash', n.verb === 'Note')
  }
}

// ---------- 1 · hero: the visit plays on the lens, on a loop, only while seen ----------
{
  const hero = $('.hero')
  const lens = new Lens($('#heroHud'))
  let seen = true
  let wake: (() => void) | undefined
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting
    if (seen) wake?.()
  }).observe(hero)
  const whenSeen = () => (seen ? Promise.resolve() : new Promise<void>(r => (wake = r)))
  const lines = VISIT.slice(1, 9)
  if (reduce) {
    ;['Chest tightness · 3 days', 'Worse on stairs', 'Took ibuprofen this week'].forEach(b => lens.bullet(b))
    lens.note(VISIT[8].note)
    lens.dial(40, true)
  } else
    void (async () => {
      await wait(900)
      for (;;) {
        lens.reset()
        for (const l of lines) {
          await whenSeen()
          lens.speaker(`◉ ${l.who}`)
          lens.dial(l.at)
          lens.talking(true)
          await wait(1000 + l.text.split(' ').length * 150)
          lens.talking(false)
          for (const b of l.bullets ?? []) {
            lens.bullet(b)
            await wait(450)
          }
          if (l.note !== undefined) lens.note(l.note)
          await wait(l.note ? 1500 : 700)
        }
        await wait(5000)
      }
    })()
}

// ---------- 3 · every trick, one lens: pick a feature, the display shows it ----------
{
  const listen = (age: string, lines: string[]) =>
    `<div class="prow"><span>● Listening · R. Menon</span><span>${age}</span></div><div class="bullets">${lines
      .map((l, i) => `<span class="bl write${i === lines.length - 3 ? ' o2' : i === lines.length - 2 ? ' o1' : ''}">${l}</span>`)
      .join('')}</div>`
  const box = (verb: string, side: string, text: string) =>
    `<div class="note on"><div class="nrow"><span>${verb}</span><span>${side}</span></div><div class="ntext">${text}</div></div>`
  const FEAT: Record<string, string> = {
    live: listen('00:31', ['Chest tightness · 3 days', 'Worse on stairs', 'Eases with rest']),
    note: listen('00:40', ['Worse on stairs', 'Took ibuprofen this week']) + box('▲ Note', 'bleeding risk', 'INR 3.8 · on warfarin · bleeding risk') + `<span class="why-line">Heard 00:40 “I took ibuprofen…” · Source: warfarin label</span>`,
    ask: listen('00:24', ['Chest pain · 2 days', 'Worse when walking']) + box('Ask', 'not asked yet', 'Does it spread to the arm or jaw?'),
    fix: `<div class="prow"><span>Hears it right</span><span>00:40</span></div><span class="bl small heard">“I took ibu profane a few times”</span><span class="bl write">Took ibuprofen this week</span><span class="bl small gap">Learned from you · “Bruce fen” → Brufen</span><span class="bl small">Listens first for: warfarin, amlodipine</span>`,
    memory: `<div class="prow"><span>Next patient</span><span>09:30</span></div><span class="pname">R. Menon, 61</span><dl class="prows"><dt>Reason</dt><dd>Chest tightness</dd><dt>Medicines</dt><dd>Warfarin · Amlodipine</dd><dt>Allergy</dt><dd>Penicillin</dd><dt>Last visit</dt><dd>12 Nov · BP 152/94 · amlodipine started</dd></dl><span class="bl small gap">Today: BP 138/86 · was 152/94</span>`,
    tap: `<div class="prow"><span>Close visit?</span><span>01:08</span></div><dl class="prows"><dt>▶ Visit note</dt><dd>Notion + Gmail</dd><dt>▶ Follow-up Tue am</dt><dd>Calendar</dd><dt>▶ Letter in English</dt><dd>Gmail</dd><dt>▶ ECG order</dt><dd>Gmail · nurse</dd></dl>` + box('Ring', 'one tap', 'Tap: send all'),
  }
  const hud = $('#featHud')
  const list = $('.feat-list')
  const btns = $$<HTMLButtonElement>('.feat')
  const num = $('#featNum')
  const name = $('#featName')
  let i = 0
  let seen = false
  const show = (k: number) => {
    i = k
    btns.forEach((b, j) => {
      b.classList.toggle('on', j === k)
      b.setAttribute('aria-pressed', String(j === k))
    })
    num.textContent = String(k + 1).padStart(2, '0')
    name.textContent = btns[k].querySelector('b')?.textContent ?? ''
    hud.classList.remove('swap')
    hud.innerHTML = FEAT[btns[k].dataset.feat!]
    void hud.offsetWidth
    if (!reduce) hud.classList.add('swap')
  }
  btns.forEach((b, k) =>
    b.addEventListener('click', () => {
      list.classList.add('manual')
      show(k)
    }),
  )
  new IntersectionObserver(([e]) => (seen = e.isIntersecting), { threshold: 0.3 }).observe($('.feat-grid'))
  show(0)
  if (!reduce) setInterval(() => seen && !list.classList.contains('manual') && show((i + 1) % btns.length), 5200)
}

// ---------- 4 · hear a visit ----------
{
  const lens = new Lens($('#playerHud'))
  const btn = $<HTMLButtonElement>('#play')
  const out = $('#transcript')
  const voicesBox = $<HTMLInputElement>('#voices')
  let voices: SpeechSynthesisVoice[] = []
  let token = 0
  let running = false
  if ('speechSynthesis' in window) {
    const load = () => (voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en')))
    load()
    speechSynthesis.addEventListener('voiceschanged', load)
  } else voicesBox.closest('label')!.setAttribute('hidden', '')

  const voiceFor = (who: Line['who']) => {
    if (!voices.length) return undefined
    const male = voices.find(v => /guy|david|daniel|mark|male|george|ryan/i.test(v.name))
    const female = voices.find(v => /aria|zira|jenny|samantha|female|sonia|libby/i.test(v.name))
    return who === 'Doctor' ? female ?? voices[0] : male ?? voices[1] ?? voices[0]
  }
  const speak = (l: Line, my: number) => {
    if (!voicesBox.checked || !('speechSynthesis' in window)) return wait(800 + l.text.split(' ').length * 240)
    return new Promise<void>(res => {
      const u = new SpeechSynthesisUtterance(l.text)
      const v = voiceFor(l.who)
      if (v) u.voice = v
      u.rate = l.who === 'Doctor' ? 1.02 : 0.95
      u.pitch = l.who === 'Doctor' ? 1.05 : 0.85
      u.onend = () => res()
      u.onerror = () => res()
      if (my === token) speechSynthesis.speak(u)
      else res()
    })
  }
  const say = (l: Line) => {
    const d = document.createElement('div')
    const i = document.createElement('i')
    i.textContent = l.who
    d.append(i, l.text)
    out.append(d)
    while (out.children.length > 4) out.firstElementChild!.remove()
  }
  const stop = () => {
    token++
    if ('speechSynthesis' in window) speechSynthesis.cancel()
    lens.talking(false)
    if (!running) return
    running = false
    lens.speaker('◌ Paused')
    btn.textContent = 'Play the visit'
  }
  const play = async () => {
    stop()
    const my = ++token
    running = true
    btn.textContent = 'Stop'
    out.replaceChildren()
    lens.reset()
    lens.status('● Listening')
    for (const l of VISIT) {
      if (my !== token) return
      lens.dial(l.at)
      lens.speaker(`◉ ${l.who}`)
      say(l)
      lens.talking(true)
      await speak(l, my)
      lens.talking(false)
      if (my !== token) return
      l.bullets?.forEach((b, k) => setTimeout(() => my === token && lens.bullet(b), k * 380))
      if (l.note !== undefined) lens.note(l.note)
      await wait(450)
    }
    lens.speaker('◌ Visit closed')
    lens.status('Visit closed')
    lens.note({ verb: 'Check', text: 'Close visit? · ring tap sends all', why: '4 apps' })
    running = false
    btn.textContent = 'Play again'
  }
  btn.addEventListener('click', () => (running ? stop() : play()))
  new IntersectionObserver(([e]) => !e.isIntersecting && stop()).observe($('#listen'))
}
