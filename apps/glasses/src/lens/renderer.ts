// Draws PageSpecs on G2 with the fewest Bluetooth writes:
// a new structure rebuilds the page; otherwise only changed text or brightness is upgraded in place.
import {
  CreateStartUpPageContainer,
  MenuContainerProperty,
  MenuItemProperty,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { sameStructure, type PageSpec, type TextSpec } from './layout'

function toProperty(t: TextSpec) {
  return new TextContainerProperty({
    xPosition: t.x,
    yPosition: t.y,
    width: t.w,
    height: t.h,
    borderWidth: t.border?.width ?? 0,
    borderColor: t.border?.color ?? 0,
    borderRadius: t.border?.radius ?? 0,
    paddingLength: t.border ? 6 : 0,
    containerID: t.id,
    containerName: t.name,
    content: t.content,
    textColor: t.color,
    isEventCapture: t.capture ? 1 : 0,
  })
}

function menuOf(spec: PageSpec) {
  if (!spec.menu?.length) return undefined
  return new MenuContainerProperty({ menuItems: spec.menu.map(m => new MenuItemProperty({ itemName: m.name, itemID: m.id })) })
}

export class LensRenderer {
  private shown?: PageSpec
  private next?: PageSpec
  private busy = false
  private created = false

  constructor(private bridge: EvenAppBridge, private onError: (msg: string) => void) {}

  /** Latest spec wins; writes are serialised because the BLE queue is slow. */
  draw(spec: PageSpec) {
    this.next = spec
    if (!this.busy) void this.flush()
  }

  private async flush() {
    this.busy = true
    try {
      while (this.next) {
        const spec = this.next
        this.next = undefined
        await this.apply(spec)
        await new Promise(r => setTimeout(r, 60))
      }
    } finally {
      this.busy = false
    }
  }

  private async apply(spec: PageSpec) {
    const textObject = spec.texts.map(toProperty)
    const menuObject = menuOf(spec)
    if (!this.created) {
      const res = await this.bridge.createStartUpPageContainer(
        new CreateStartUpPageContainer({ containerTotalNum: textObject.length, textObject, menuObject }),
      )
      if (res !== 0) this.onError(`Could not create the lens page (${res})`)
      this.created = true
      this.shown = spec
      return
    }
    if (!this.shown || !sameStructure(this.shown, spec)) {
      const ok = await this.bridge.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: textObject.length, textObject, menuObject }))
      if (!ok) this.onError('Could not redraw the lens page')
      this.shown = spec
      return
    }
    for (let i = 0; i < spec.texts.length; i++) {
      const a = this.shown.texts[i]
      const b = spec.texts[i]
      if (a.content === b.content && a.color === b.color) continue
      await this.bridge.textContainerUpgrade(
        new TextContainerUpgrade({ containerID: b.id, containerName: b.name, content: b.content, textColor: b.color }),
      )
    }
    this.shown = spec
  }
}
