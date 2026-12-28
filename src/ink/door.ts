// The button that opens the ink layer on a drawing; it remembers how the last drawing was left.
import { h } from './bar.ts'
import { svg } from './icons.ts'
import { Ink, type Home } from './ink.ts'

const TOOLS = 'ligne-ink', OPEN = 'ligne-ink-open'
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }

export class Door {
  readonly ink: Ink
  private button = h('button', { cls: 'ligne-inkbtn', type: 'button', title: 'Draw by hand', 'aria-label': 'Draw by hand', html: svg('ink', 22) })

  constructor(private home: Omit<Home, 'store'>) {
    this.ink = new Ink({ ...home, store: { get: () => read(TOOLS), set: p => localStorage.setItem(TOOLS, JSON.stringify(p)) } })
    const leave = this.ink.leave.bind(this.ink)
    this.ink.leave = () => { leave(); localStorage.setItem(OPEN, 'false') }
    this.button.onclick = () => this.toggle(true)
    for (const t of ['pointerdown', 'touchstart']) this.button.addEventListener(t, e => e.stopPropagation(), { passive: true })
    if (getComputedStyle(home.mount).position === 'static') home.mount.style.position = 'relative'
    home.mount.append(this.button)
    if (read(OPEN)) this.ink.open()
  }

  /** Whether it is still where it was put: the host may have drawn its container anew. */
  get fits() { return this.button.isConnected && this.home.app.isConnected }

  toggle(on = !this.ink.isOpen) {
    if (on) { this.ink.open(); localStorage.setItem(OPEN, 'true') } else this.ink.leave()
  }

  destroy() { this.ink.destroy(); this.button.remove() }
}
