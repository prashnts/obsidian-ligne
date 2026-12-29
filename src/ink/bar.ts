// The tool bar, the card beside it, and the strip over a selection. Plain DOM, drawn anew from the
// state on every change.
import { svg, type Icon } from './icons.ts'
import { GRIDS, type GridKind } from './paper.ts'
import { COLOURED, PALETTES, PAPERS, SHAPES, fromSlider, toSlider, type Edge, type Kind, type Prefs, type Slot } from './tools.ts'

/** What the bar can ask for. */
export interface Deck {
  prefs: Prefs
  /** The tool in hand: the lasso for once, or the one picked. */
  tool: string
  zoom: number
  paper: string
  /** The open card: a tool's id, 'colour', 'paper', or none. */
  card: string
  ruler: boolean
  pick(id: string): void
  set(p: Partial<Prefs>): void
  tune(id: string, s: Partial<Slot>): void
  colour(c: string): void
  show(card: string): void
  undo(): void
  redo(): void
  image(): void
  dropper(): void
  setPaper(c: string): void
  setRuler(on: boolean): void
  fit(): void
  full(): void
  leave(): void
}

type Kid = Node | string | false | undefined | null
export function h(tag: string, o: Record<string, any> = {}, ...kids: Kid[]): HTMLElement {
  const x = document.createElement(tag)
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === false) continue
    if (k === 'html') x.innerHTML = v
    else if (k === 'style') x.style.cssText = v
    else if (k.startsWith('on')) (x as any)[k] = v
    else x.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v)
  }
  x.append(...kids.filter(k => k || k === '') as (Node | string)[])
  return x
}

const ICON: Record<string, Icon> = { pen: 'pen', nib: 'nib', marker: 'marker', light: 'light', fill: 'fill', rubber: 'rubber', select: 'select', lens: 'lens', text: 'text' }
const GRID_ICON: Record<GridKind, Icon> = { none: 'none', squares: 'grid', dots: 'dots', graph: 'grid', lines: 'lines', iso: 'iso' }
const num = (w: number) => w < 10 ? String(Math.round(w * 10) / 10).replace(/^0/, '') : String(Math.round(w))
/** Tools that have a width, an opacity. */
const WIDE: Kind[] = ['pen', 'nib', 'marker', 'rubber', 'shape', 'text']
const CLEAR: Kind[] = ['pen', 'marker', 'fill']

// title, not aria-label: Obsidian makes tooltips of those, which stay when the button goes
export const button = (icon: Icon, title: string, click: (e: Event) => void, on = false, extra: Kid = undefined) =>
  h('button', { cls: 'ink-btn' + (on ? ' on' : ''), type: 'button', title, 'aria-pressed': String(on), onclick: click, html: svg(icon) }, extra)

/** A colour to look at. A picture, not a background: dark-mode extensions repaint backgrounds, and then the
 *  colour shown is not the one drawn with. */
export const chip = (c: string, style?: string) => h('img', { cls: 'ink-chip', alt: '', draggable: 'false', style,
  src: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${c}"/></svg>`) })

const label = (t: string) => h('div', { cls: 'ink-label' }, t)

export class Bar {
  readonly el = h('div', { cls: 'ink-bar', role: 'toolbar' })
  readonly card = h('div', { cls: 'ink-card' })
  private dragged = false

  constructor(private deck: Deck) {
    // nothing here takes the focus, nor reaches the drawing under it
    for (const x of [this.el, this.card]) for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel'])
      x.addEventListener(t, e => { e.stopPropagation(); if (t === 'pointerdown' && !/INPUT/.test((e.target as Element).tagName)) e.preventDefault() }, { passive: t !== 'pointerdown' })
  }

  draw() {
    const d = this.deck, p = d.prefs
    this.el.className = 'ink-bar ' + p.edge
    this.el.replaceChildren(this.grip(), ...p.slots.filter(s => COLOURED.includes(s.kind)).map(s => this.slot(s)), h('i'), ...this.colour(), h('i'),
      ...p.slots.filter(s => !COLOURED.includes(s.kind)).map(s => this.slot(s)), button('image', 'Picture', () => d.image()), h('i'),
      button('undo', 'Undo', () => d.undo()), button('redo', 'Redo', () => d.redo()), h('i'),
      button('grid', 'Paper, grid, ruler', () => d.show(d.card === 'paper' ? '' : 'paper'), d.card === 'paper'),
      button('leave', 'Excalidraw\'s own tools', () => d.leave()))
    // all of it in sight on a low screen
    if (p.edge === 'left' || p.edge === 'right') this.el.classList.toggle('tight', this.el.scrollHeight > this.el.clientHeight + 1)
    const s = p.slots.find(x => x.id === d.card)
    this.card.className = 'ink-card ' + p.edge + (d.card ? ' on' : '')
    this.card.replaceChildren(...(d.card === 'paper' ? this.paper() : d.card === 'colour' ? this.colours() : s ? this.tool(s) : []).filter(k => k) as Node[])
    this.place()
  }

  /** The card stands beside the button it belongs to. */
  private place() {
    if (!this.deck.card) return
    const b = this.el.querySelector<HTMLElement>(`[data-id="${this.deck.card}"]`) ?? this.el.querySelector<HTMLElement>('[title^="Paper"]')
    const host = this.el.parentElement
    if (!b || !host) return
    const r = b.getBoundingClientRect(), o = host.getBoundingClientRect(), c = this.card.getBoundingClientRect(), e = this.deck.prefs.edge
    const at = (v: number, size: number, max: number) => `${Math.max(6, Math.min(v - size / 2, max - size - 6))}px`
    this.card.style.top = this.card.style.left = ''
    if (e === 'left' || e === 'right') this.card.style.top = at(r.top - o.top + r.height / 2, c.height, o.height)
    else this.card.style.left = at(r.left - o.left + r.width / 2, c.width, o.width)
  }

  /** Drags the bar to another edge. */
  private grip() {
    const g = h('div', { cls: 'ink-grip', title: 'Drag to another edge', html: svg('grip', 16) })
    g.onpointerdown = e => {
      g.setPointerCapture(e.pointerId)
      g.onpointermove = m => {
        const o = this.el.parentElement!.getBoundingClientRect(), x = (m.clientX - o.left) / o.width, y = (m.clientY - o.top) / o.height
        const d: [Edge, number][] = [['left', x], ['right', 1 - x], ['top', y], ['bottom', 1 - y]]
        const edge = d.sort((a, b) => a[1] - b[1])[0][0]
        if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 40 || edge === this.deck.prefs.edge) return
        this.deck.prefs.edge = edge
        this.el.className = 'ink-bar ' + edge
        this.dragged = true
      }
      g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; if (this.dragged) { this.dragged = false; this.deck.set({ edge: this.deck.prefs.edge }) } }
    }
    return g
  }

  private slot(s: Slot) {
    const d = this.deck, on = d.tool === s.id
    const b = button(s.kind === 'shape' ? s.shape! : ICON[s.id], s.name, () => on ? d.show(d.card === s.id ? '' : s.id) : d.pick(s.id), on,
      WIDE.includes(s.kind) && h('span', { cls: 'ink-num' }, num(s.width)))
    b.dataset.id = s.id
    return b
  }

  /** The colour all tools draw with (its card: every other), and four to go back to. */
  private colour() {
    const d = this.deck, p = d.prefs, on = d.card === 'colour'
    const b = h('button', { cls: 'ink-btn ink-colour' + (on ? ' on' : ''), type: 'button', title: 'Colour', onclick: () => d.show(on ? '' : 'colour') }, chip(p.color))
    b.dataset.id = 'colour'
    return [b, h('div', { cls: 'ink-near' }, ...p.near.map(c => this.swatch(c)))]
  }
  private swatch(c: string, now = this.deck.prefs.color, set = (x: string) => this.deck.colour(x)) {
    return h('button', { cls: 'ink-sw' + (c === now ? ' on' : ''), type: 'button', title: c, onclick: () => set(c) }, chip(c))
  }

  private range(value: number, show: string, input: (v: number) => string, done: (v: number) => void) {
    const out = h('span', { cls: 'ink-val' }, show)
    const r = h('input', { type: 'range', min: 0, max: 1, step: .005, value }) as HTMLInputElement
    r.oninput = () => { out.textContent = input(+r.value) }
    r.onchange = () => done(+r.value)
    return h('div', { cls: 'ink-row' }, r, out)
  }

  private tool(s: Slot): Kid[] {
    const d = this.deck, out: Kid[] = [h('b', {}, s.name)], set = (o: Partial<Slot>) => d.tune(s.id, o)
    if (s.kind === 'shape') out.push(h('div', { cls: 'ink-row' }, ...SHAPES.map(k => button(k, k, () => set({ shape: k }), s.shape === k))))
    if (WIDE.includes(s.kind)) {
      out.push(label(s.kind === 'text' ? 'size' : 'width'), h('div', { cls: 'ink-row' }, ...s.sizes.map((w, i) => {
        // tap: that weight; held: it becomes the current one
        let t: any
        const b = h('button', { cls: 'ink-size' + (w === s.width ? ' on' : ''), type: 'button', title: `${num(w)} (hold: keep ${num(s.width)} here)` },
          s.kind !== 'text' && (COLOURED.includes(s.kind) ? chip(d.prefs.color, `height:${Math.min(16, Math.max(1, w))}px;opacity:${s.alpha}`) : h('span', { style: `height:${Math.min(16, w)}px` })), num(w))
        b.onpointerdown = () => { t = setTimeout(() => { t = 0; set({ sizes: s.sizes.map((x, k) => k === i ? s.width : x) }) }, 500) }
        b.onclick = () => { if (t) { clearTimeout(t); set({ width: w }) } }
        return b
      })))
      out.push(this.range(toSlider(s.width), num(s.width), v => num(fromSlider(v)), v => set({ width: fromSlider(v) })))
    }
    if (s.kind === 'pen' || s.kind === 'shape') out.push(this.toggle('same at any zoom', !!s.px, v => set({ px: v })))
    if (CLEAR.includes(s.kind)) out.push(label('opacity'), this.range(s.alpha, Math.round(s.alpha * 100) + '%', v => Math.round(v * 100) + '%',
      v => set({ alpha: Math.max(.05, Math.round(v * 100) / 100) })))
    if (s.kind === 'rubber') out.push(this.toggle('whole strokes', !!s.whole, v => set({ whole: v })))
    if (['pen', 'nib', 'marker', 'fill'].includes(s.kind)) out.push(this.toggle('rest the pen: tidy shape', d.prefs.tidy, v => d.set({ tidy: v })),
      d.prefs.tidy && h('p', {}, 'Lift to keep it, draw on to go on with your own line. Undo brings that back too.'))
    if (s.kind === 'marker' || s.kind === 'fill') out.push(this.toggle('goes under the lines', d.prefs.sorted, v => d.set({ sorted: v })))
    if (s.kind === 'select') out.push(h('p', {}, 'Circle things, or tap one; what is locked can be unlocked there. With any tool: a finger held on something takes it up, held on the paper it is the lasso.'))
    if (s.kind === 'lens') out.push(label('light'), this.range(1 - s.alpha, Math.round(100 - s.alpha * 100) + '%', v => Math.round(v * 100) + '%', v => set({ alpha: Math.max(.08, Math.round(100 - v * 100) / 100) })),
      h('p', {}, 'Circle a part of the drawing: it shows up larger beside it, to draw on. A finger moves it, a corner makes it bigger. Move its ring to look elsewhere.'))
    return out
  }

  /** Palettes, colours of their own, the dropper and the system's picker. */
  private colours(): Kid[] {
    const d = this.deck, now = d.prefs.color, own = h('input', { type: 'color', value: now, title: 'Any colour' }) as HTMLInputElement
    own.onchange = () => d.colour(own.value)
    return [h('b', {}, 'Colour'), h('div', { cls: 'ink-sws' }, ...PALETTES.flat().map(c => this.swatch(c)), ...d.prefs.mine.map(c => this.swatch(c))),
      h('div', { cls: 'ink-row' }, button('dropper', 'Take a colour from the drawing', () => d.dropper()), own, h('span', { cls: 'ink-val' }, now))]
  }

  private toggle(name: string, on: boolean, set: (v: boolean) => void) {
    return h('button', { cls: 'ink-toggle' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(on), onclick: () => set(!on) }, on ? '[✓] ' : '[ ] ', name)
  }

  private paper(): Kid[] {
    const d = this.deck, p = d.prefs, g = p.grid
    return [h('b', {}, 'Paper'), h('div', { cls: 'ink-sws' }, ...PAPERS.map(c => this.swatch(c, d.paper, x => d.setPaper(x)))),
      label('grid'), h('div', { cls: 'ink-row' }, ...GRIDS.map(k => button(GRID_ICON[k], k, () => d.set({ grid: { ...g, kind: k } }), g.kind === k, k === 'graph' && h('span', { cls: 'ink-num' }, '5')))),
      g.kind !== 'none' && h('div', { cls: 'ink-row' }, ...[10, 20, 40, 80].map(n => h('button', { cls: 'ink-size' + (g.size === n ? ' on' : ''), type: 'button', onclick: () => d.set({ grid: { ...g, size: n } }) }, String(n)))),
      this.toggle('snap to it', p.snap, v => d.set({ snap: v })), this.toggle('ruler', d.ruler, v => d.setRuler(v)),
      label('hand'), this.toggle('two-finger tap undoes', p.tapUndo, v => d.set({ tapUndo: v })), this.toggle('two fingers turn the paper', p.turn, v => d.set({ turn: v })), this.toggle('fingers draw', p.fingers, v => d.set({ fingers: v })),
      label('view'), h('div', { cls: 'ink-row' }, button('fit', 'Everything', () => d.fit()), h('button', { cls: 'ink-val', type: 'button', title: 'Full size', onclick: () => d.full() }, Math.round(d.zoom * 100) + '%'))]
  }
}
