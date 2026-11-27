// The phone side of Consult, shown inside the Even Realities app.
// Before the visit it is the patient's consent screen; during and after, the doctor's mirror.
import type { ClientMsg, Delivery, LensState, Utterance, VisitOutputs } from '../../../packages/protocol/index'

type Send = (msg: ClientMsg) => void

const CSS = `
:root{--ink:#0a0a0a;--muted:#6b6b6b;--line:#e2e2e2;--soft:#f2f2f2;--graphite:#3a3a3a;color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#fff;color:var(--ink);font:16px/1.45 "Geist",-apple-system,"Helvetica Neue",Arial,sans-serif;font-weight:300}
#app{min-height:100%;display:flex;flex-direction:column}
.bar{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #ececec}
.brand{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:400}
.pill{font-size:13px;color:var(--muted)}
.pill.on{color:var(--ink)}
main{flex:1;padding:24px 20px 28px;display:flex;flex-direction:column;gap:22px;max-width:560px;width:100%;margin:0 auto}
h1{margin:0;font-size:32px;font-weight:300;line-height:1.12;letter-spacing:-.015em}
p{margin:0}
.lead{font-size:17px;color:#3a3a3a}
.rows{display:flex;flex-direction:column}
.row{padding:13px 0;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:2px}
.row:last-child{border-bottom:1px solid var(--line)}
.row b{font-weight:400;font-size:17px}
.row span{font-size:15px;color:var(--muted)}
.label{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.btns{display:flex;flex-direction:column;gap:12px;margin-top:auto}
button{font:inherit;font-weight:300;font-size:18px;height:54px;border:1px solid var(--ink);background:#fff;color:var(--ink);cursor:pointer}
button.fill{background:var(--ink);color:#fff}
button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.lens{background:#000;border-radius:14px;padding:14px 16px;font-family:Inter,-apple-system,sans-serif;font-weight:400;color:#8df5a8;display:flex;flex-direction:column;gap:6px}
.lens .dim{color:#3e9457}.lens .mid{color:#5fc97a}
.lens .box{margin-top:6px;border:1px solid #5fc97a;border-radius:6px;padding:8px 10px}
.lens .box.note{border-width:2px;border-color:#8df5a8}
.talk{display:flex;flex-direction:column;gap:8px}
.talk div{font-size:15px}
.talk i{font-style:normal;color:var(--muted);margin-right:6px}
.card{border:1px solid var(--line);padding:16px;display:flex;flex-direction:column;gap:8px}
.card pre{margin:0;white-space:pre-wrap;font:inherit;font-size:15px}
.note{font-size:13px;color:var(--muted)}
`

const MARK = '<svg width="26" height="13" viewBox="0 0 30 15" aria-hidden="true"><rect x="0.75" y="0.75" width="28.5" height="13.5" rx="3.5" fill="none" stroke="#0a0a0a" stroke-width="1.5"/><rect x="6" y="6.5" width="12" height="2" fill="#0a0a0a"/></svg>'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag)
  const { cls, ...rest } = props
  if (cls) e.className = cls
  Object.assign(e, rest)
  for (const k of kids) e.append(k)
  return e
}

export class Phone {
  private root: HTMLElement
  private pill: HTMLElement
  private main: HTMLElement
  private consentState: 'ask' | 'yes' | 'no' = 'ask'
  private state?: LensState
  private talk: Utterance[] = []
  private outputs?: VisitOutputs
  private deliveries: Delivery[] = []

  constructor(private send: Send) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    this.root = document.querySelector('#app')!
    const brand = el('div', { cls: 'brand' })
    brand.innerHTML = MARK
    brand.append('Consult')
    this.pill = el('span', { cls: 'pill', textContent: 'Connecting…' })
    this.main = el('main')
    this.root.replaceChildren(el('div', { cls: 'bar' }, brand, this.pill), this.main)
    this.render()
  }

  connected(on: boolean) {
    this.pill.textContent = on ? (this.state?.screen === 'listen' ? 'Listening' : 'Connected') : 'Reconnecting…'
    this.pill.classList.toggle('on', on)
  }

  setState(s: LensState) {
    if (s.screen === 'brief' && this.state?.screen !== 'brief') {
      this.talk = []
      this.outputs = undefined
      this.deliveries = []
      this.consentState = 'ask'
    }
    this.state = s
    this.connected(true)
    this.render()
  }

  heard(u: Utterance) {
    this.talk.push(u)
    if (this.state && this.state.screen !== 'brief') this.render()
  }

  setOutputs(o: VisitOutputs) {
    this.outputs = o
    this.render()
  }

  setDeliveries(items: Delivery[]) {
    this.deliveries = items
    this.render()
  }

  private render() {
    const s = this.state
    if (!s) {
      this.main.replaceChildren(el('p', { cls: 'lead', textContent: 'Connecting to Consult…' }))
      return
    }
    if (s.screen === 'brief') return this.renderConsent(s)
    if (s.screen === 'sent') return this.renderSent()
    this.renderVisit(s)
  }

  private renderConsent(s: LensState) {
    const name = s.brief?.name ?? 'Your patient'
    if (this.consentState === 'no') {
      this.main.replaceChildren(
        el('div', { cls: 'label', textContent: 'Consent declined' }),
        el('h1', { textContent: 'No problem.' }),
        el('p', { cls: 'lead', textContent: 'Consult stays off for this visit. You can talk with your doctor normally, and you can change your mind before the visit starts.' }),
        el('div', { cls: 'btns' }, el('button', { cls: 'fill', type: 'button', textContent: 'Ask me again', onclick: () => { this.consentState = 'ask'; this.render() } })),
      )
      return
    }
    if (this.consentState === 'ask') {
      this.main.replaceChildren(
        el('div', { cls: 'label', textContent: `Next patient · ${name}` }),
        el('h1', { textContent: 'Can your doctor use Consult today?' }),
        el('p', { cls: 'lead', textContent: "Your doctor's glasses listen to this visit and write the notes, so they can look at you instead of a screen." }),
        ...(s.brief?.rows.length
          ? [el('div', { cls: 'rows' }, ...s.brief.rows.map(r => el('div', { cls: 'row' }, el('b', { textContent: `${r[0]} · ${r[1]}` }), el('span', { textContent: r[2] ?? 'Record' }))))]
          : []),
        el(
          'div',
          { cls: 'rows' },
          el('div', { cls: 'row' }, el('b', { textContent: 'No camera' }), el('span', { textContent: "The glasses don't have one." })),
          el('div', { cls: 'row' }, el('b', { textContent: 'Nothing recorded' }), el('span', { textContent: 'Speech becomes notes, then the audio is gone.' })),
          el('div', { cls: 'row' }, el('b', { textContent: 'A summary for you' }), el('span', { textContent: 'Sent after the visit, in your language.' })),
        ),
        el(
          'div',
          { cls: 'btns' },
          el('button', { cls: 'fill', type: 'button', textContent: 'Yes, go ahead', onclick: () => this.consent(true) }),
          el('button', { type: 'button', textContent: 'Not today', onclick: () => this.consent(false) }),
          el('p', { cls: 'note', textContent: 'You can ask your doctor to stop at any time.' }),
        ),
      )
      return
    }
    this.main.replaceChildren(
      el('div', { cls: 'label', textContent: 'Consent given' }),
      el('h1', { textContent: name }),
      el('p', { cls: 'lead', textContent: 'Tap the glasses or start here when the patient is ready.' }),
      el('div', { cls: 'btns' }, el('button', { cls: 'fill', type: 'button', textContent: 'Start visit', onclick: () => this.send({ type: 'menu', action: 'start' }) })),
    )
  }

  private consent(ok: boolean) {
    this.send({ type: 'consent', ok })
    this.consentState = ok ? 'yes' : 'no'
    this.render()
  }

  private renderVisit(s: LensState) {
    const lens = el('div', { cls: 'lens', role: 'img', ariaLabel: 'What the lens shows' })
    lens.append(el('div', { cls: 'dim', textContent: `${s.status}   ${s.clock}` }))
    const shown = s.bullets.slice(-3)
    shown.forEach((b, i) => lens.append(el('div', { cls: i === shown.length - 1 ? '' : i === shown.length - 2 ? 'mid' : 'dim', textContent: b.text })))
    if (s.suggestion) {
      const note = s.suggestion.verb === 'Note'
      lens.append(
        el('div', { cls: `box${note ? ' note' : ''}` }, el('div', { cls: 'mid', textContent: note ? '▲ Note' : s.suggestion.verb }), el('div', { textContent: s.suggestion.text })),
      )
    }
    const talk = el('div', { cls: 'talk' })
    for (const u of this.talk.slice(-6)) talk.append(el('div', {}, el('i', { textContent: u.speaker === 'doctor' ? 'Doctor' : 'Patient' }), u.text))
    const kids: Node[] = [el('div', { cls: 'label', textContent: s.screen === 'close' ? 'Close visit' : 'On the lens' }), lens]
    if (s.screen === 'close') {
      kids.push(
        el('div', { cls: 'rows' }, ...(s.close ?? []).map(c => el('div', { cls: 'row' }, el('b', { textContent: c.label }), el('span', { textContent: c.app })))),
        el('div', { cls: 'note', textContent: 'Say “move follow-up to Wednesday”, “no letter” or “add CBC” before you tap.' }),
        el('div', { cls: 'btns' }, el('button', { cls: 'fill', type: 'button', textContent: 'Send all', onclick: () => this.send({ type: 'gesture', gesture: 'tap' }) })),
      )
    } else {
      kids.push(el('div', { cls: 'label', textContent: 'Heard' }), talk)
      kids.push(el('div', { cls: 'btns' }, el('button', { type: 'button', textContent: 'End visit', onclick: () => this.send({ type: 'menu', action: 'end' }) })))
    }
    this.main.replaceChildren(...kids)
  }

  private renderSent() {
    const o = this.outputs
    const title = this.state?.sentTitle ?? 'Sending…'
    const kids: Node[] = [el('div', { cls: 'label', textContent: 'Visit closed' }), el('h1', { textContent: title })]
    if (!this.deliveries.length) kids.push(el('p', { cls: 'lead', textContent: 'Waiting for delivery state…' }))
    for (const d of this.deliveries) {
      const cardKids: (Node | string)[] = [el('div', { cls: 'label', textContent: `${d.label} · ${d.apps} · ${d.status}` })]
      if (o) {
        if (d.id === 'note') cardKids.push(el('b', { textContent: o.note.title }), el('pre', { textContent: `S  ${o.note.soap.s}\nO  ${o.note.soap.o}\nA  ${o.note.soap.a}\nP  ${o.note.soap.p}` }))
        else if (d.id === 'followup' && o.followup) cardKids.push(el('b', { textContent: `${o.followup.title} · ${o.followup.when}` }))
        else if (d.id === 'letter' && o.letter) cardKids.push(el('b', { textContent: `To ${o.letter.to} · ${o.letter.language}` }), el('pre', { textContent: o.letter.body }))
        else if (d.id === 'orders') cardKids.push(el('b', { textContent: o.orders.join(', ') }))
      }
      if (d.detail) cardKids.push(el('span', { cls: 'note', textContent: d.detail }))
      if (d.url) cardKids.push(el('span', { cls: 'note', textContent: d.url }))
      kids.push(el('div', { cls: 'card' }, ...cardKids))
    }
    kids.push(el('div', { cls: 'btns' }, el('button', { cls: 'fill', type: 'button', textContent: 'Next patient', onclick: () => this.send({ type: 'gesture', gesture: 'tap' }) })))
    this.main.replaceChildren(...kids)
  }
}
