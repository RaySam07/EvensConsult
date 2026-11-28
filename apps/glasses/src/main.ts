// Consult on Even G2. The server runs the visit; this app draws the lens,
// streams the microphone while listening, and sends gestures back.
import { OsEventTypeList, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { Gesture, LensState, MenuAction } from '../../../packages/protocol/index'
import { layout, MENU_IDS } from './lens/layout'
import { LensRenderer } from './lens/renderer'
import { Link, serverUrl } from './link'
import { Phone } from './phone'

const ROOT_SCREENS = new Set<LensState['screen']>(['idle', 'brief', 'listen', 'paused', 'sent'])
const MENU: Record<number, MenuAction> = {
  [MENU_IDS.why]: 'why',
  [MENU_IDS.pause]: 'pause',
  [MENU_IDS.end]: 'end',
  [MENU_IDS.start]: 'start',
  [MENU_IDS.strike]: 'strike',
  [MENU_IDS.verbalConsent]: 'verbal-consent',
}

let link: Link | undefined
const phone = new Phone(msg => link?.send(msg))
let state: LensState = { screen: 'idle', status: 'Connecting…', clock: '', bullets: [] }

const bridge = await waitForEvenAppBridge()
const lens = new LensRenderer(bridge, msg => console.error(msg))
lens.draw(layout(state))

let micOn = false
async function setMic(on: boolean, force = false) {
  if (on === micOn && !force) return
  micOn = on
  await bridge.audioControl(on)
}

link = new Link(
  serverUrl(),
  msg => {
    if (msg.type === 'state') {
      state = msg.state
      lens.draw(layout(state))
      phone.setState(state)
      void setMic(state.screen === 'listen' || state.screen === 'basis' || state.screen === 'close')
    } else if (msg.type === 'utterance') phone.heard(msg.utterance)
    else if (msg.type === 'outputs') phone.setOutputs(msg.outputs)
    else if (msg.type === 'deliveries') phone.setDeliveries(msg.items)
  },
  connected => {
    phone.connected(connected)
    if (!connected) {
      state = { screen: 'idle', status: 'Reconnecting…', clock: '', bullets: [] }
      lens.draw(layout(state))
      void setMic(false)
    }
  },
)

function gesture(g: Gesture) {
  link?.send({ type: 'gesture', gesture: g })
}

// CLICK_EVENT is 0 and protobuf drops zero values, so a tap arrives with no eventType.
// Only read that default inside an envelope that exists, or every audio frame looks like a tap.
function typeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

let cleanedUp = false
function cleanup() {
  if (cleanedUp) return
  cleanedUp = true
  void bridge.audioControl(false)
  link?.close()
  unsubscribe()
}

const unsubscribe = bridge.onEvenHubEvent(event => {
  const pcm = event.audioEvent?.audioPcm
  if (pcm) {
    if (micOn) link?.sendAudio(pcm)
    return
  }

  if (import.meta.env.VITE_DEBUG_INPUT) {
    console.log('[input]', JSON.stringify({ sys: event.sysEvent, text: event.textEvent, list: event.listEvent, menu: event.menuItemClickEvent, audio: !!event.audioEvent }))
  }

  const item = event.menuItemClickEvent?.itemID
  if (item !== undefined) {
    const action = MENU[item]
    if (action) link?.send({ type: 'menu', action })
    return
  }

  const sys = event.sysEvent?.eventType
  switch (sys) {
    case OsEventTypeList.LONG_PRESS_EVENT:
      gesture('long')
      return
    case OsEventTypeList.LONG_PRESS_RELEASE_EVENT:
    case OsEventTypeList.FOREGROUND_EXIT_EVENT:
    case OsEventTypeList.IMU_DATA_REPORT:
      return
    case OsEventTypeList.FOREGROUND_ENTER_EVENT:
      // back from the menu or from the background: make sure the mic is still running
      if (micOn) void setMic(true, true)
      return
    case OsEventTypeList.SYSTEM_EXIT_EVENT:
    case OsEventTypeList.ABNORMAL_EXIT_EVENT:
      cleanup()
      return
  }

  const type = typeOf(event.textEvent) ?? typeOf(event.listEvent) ?? typeOf(event.sysEvent)
  switch (type) {
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      // Even's rule: double tap on a top-level screen opens the system exit dialog.
      if (ROOT_SCREENS.has(state.screen)) void bridge.shutDownPageContainer(1)
      else gesture('double')
      return
    case OsEventTypeList.CLICK_EVENT:
      gesture('tap')
      return
    case OsEventTypeList.SCROLL_TOP_EVENT:
      gesture('up')
      return
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      gesture('down')
      return
  }
})

window.addEventListener('beforeunload', cleanup)
