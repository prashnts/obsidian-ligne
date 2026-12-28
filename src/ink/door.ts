// The ways into the ink layer: a button, a pen that lands on the drawing, or as the last one was left.
import { h } from './bar.ts'
import { svg } from './icons.ts'
import { Ink, type Home } from './ink.ts'

const TOOLS = 'ligne-ink', OPEN = 'ligne-ink-open'
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }

export class Door {
  readonly ink: Ink
  private button = h('button', { cls: 'ligne-inkbtn', type: 'button', title: 'Draw by hand', html: svg('ink', 22) })

  constructor(private home: Omit<Home, 'store'> & { /** Open it where nobody chose yet. */ first?: boolean }) {
    this.ink = new Ink({ ...home, store: { get: () => read(TOOLS), set: p => localStorage.setItem(TOOLS, JSON.stringify(p)) } })
    const leave = this.ink.leave.bind(this.ink)
    this.ink.leave = () => { leave(); localStorage.setItem(OPEN, 'false') }
    this.button.onclick = () => this.toggle(true)
    for (const t of ['pointerdown', 'touchstart']) this.button.addEventListener(t, e => e.stopPropagation(), { passive: true })
    if (getComputedStyle(home.mount).position === 'static') home.mount.style.position = 'relative'
    home.mount.append(this.button)
    // a pen comes to draw: unless the layer was left on purpose, it opens under it
    home.app.addEventListener('pointerdown', this.pen, { capture: true })
    if (read(OPEN) ?? home.first) this.ink.open()
  }

  private pen = (e: PointerEvent) => {
    const tool = this.home.api.getAppState().activeTool?.type
    if (this.ink.isOpen || e.pointerType !== 'pen' || (e.target as Element).tagName !== 'CANVAS' || read(OPEN) === false || !/^(selection|freedraw|hand|lasso)$/.test(tool)) return
    e.preventDefault(); e.stopImmediatePropagation()
    this.ink.land(e); localStorage.setItem(OPEN, 'true')
  }

  /** Whether it is still where it was put: the host may have drawn its container anew. */
  get fits() { return this.button.isConnected && this.home.app.isConnected }

  toggle(on = !this.ink.isOpen) {
    if (on) { this.ink.open(); localStorage.setItem(OPEN, 'true') } else this.ink.leave()
  }

  destroy() { this.home.app.removeEventListener('pointerdown', this.pen, { capture: true }); this.ink.destroy(); this.button.remove() }
}
