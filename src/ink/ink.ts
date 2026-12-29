// Drawing by hand on an Excalidraw drawing: a layer over it with its own renderer, pen, fingers and
// tools. Excalidraw keeps the file, the undo steps and everything it can do beyond this; while the
// layer is open its own canvas is folded to one pixel, so a stroke costs it next to nothing.
import { dist, type XY } from '../core/geom.ts'
import { bump, make, type Convert } from '../make.ts'
import type { Api, ExportSvg } from '../tool.ts'
import { Above } from './above.ts'
import { Bar, button, chip, h, type Deck } from './bar.ts'
import { inside } from './cut.ts'
import { FILL, MARKER, STAY, area, blank, boxOfAll, newId, caught, copies, go, isInk, moveAll, pick, stroke, together, under, wipe, type Move } from './els.ts'
import { Hand, type Out, type Press } from './hand.ts'
import { lineUp } from './lineup.ts'
import { Marks, all, boxOfEl, cornersOf, middle, turn } from './marks.ts'
import { drawPaper, onGrid } from './paper.ts'
import { canvasOf, current, edit, fileOf, type PhotoHost } from './photo.ts'
import { cropOf, cropped, pulled, type Crop, type Edit } from './picture.ts'
import { Raster, drawMarks, fine, type Mark } from './raster.ts'
import { HALF, along, degrees, edgeAt, onRuler, pull, type Ruler } from './ruler.ts'
import { Scene } from './scene.ts'
import { dense, level, shaped, type Shape } from './shape.ts'
import { outline, pxOf, traceLine, traceShape } from './stroke.ts'
import { COLOURED, PALETTES, drew, prefs, type Drawn, type Prefs, type Slot } from './tools.ts'
import { Trace, nib, nibPressures, rounded } from './trace.ts'
import { boxOf, fit, grow, has, isEmpty, meet, moved, seen, spin, spinBox, toScene, toScreen, upright, type Box, type Cam } from './view.ts'

export interface Home {
  api: Api
  /** Where the layer goes: around Excalidraw, not in it (its styles stay out). */
  mount: HTMLElement
  /** Excalidraw's own container. */
  app: HTMLElement
  convert: Convert
  svg: ExportSvg
  /** Whether keys are meant for this drawing. */
  focused(): boolean
  store: { get(): Partial<Prefs> | null, set(p: Prefs): void }
}

const EXCALIDRAW: [number, number] = [.1, 30]      // its zoom range
const FONTS: Record<number, string> = { 1: 'Virgil', 2: 'Helvetica', 3: 'Cascadia', 5: 'Excalifont', 6: 'Nunito', 7: 'Lilita One', 8: 'Comic Shanns', 9: 'Liberation Sans' }
const HELD = 560                                   // ms the pen rests at the end of a stroke before a tidy shape is offered
const ON = 9                                       // px it goes on from there: its own line again
const GRIP = 18                                    // px around a handle

/** What the pen is doing. */
type Doing =
  | { do: 'ink', slot: Drawn, trace: Trace, ahead: XY[], rest: XY, edge: number, above?: Above, timer?: any, shape?: Shape }
  | { do: 'rub', slot: Drawn, at: XY, by: Map<string, any[]>, from: Map<string, string>, els: Map<string, any> }
  | { do: 'lasso', pts: XY[] }
  | { do: 'move', from: XY, how: 'move' | 'turn' | number, m: Move, ids: Set<string>, box: Box, at: XY[], pic: Pic, mark: Mark[], moved: boolean, others: Box[], lines: [XY, XY][] }
  | { do: 'shape', slot: Drawn, a: XY, b: XY }
  | { do: 'text', at: XY }
  | { do: 'crop', how: XY, was: XY }
  | { do: 'dropper', at: XY, color?: string }
/** A picture of some marks: its corner in the turned scene, px per unit, the angle. */
interface Pic { c: HTMLCanvasElement, x: number, y: number, s: number, a: number }
/** Something shown on the live canvas until the tiles have it. */
/** An angle as Excalidraw keeps it. */
const full = (a: number) => (a % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
interface Held { box: Box, ids: string[], above?: Above, draw(): void }

export class Ink implements Deck {
  readonly el = h('div', { cls: 'ink' })
  prefs: Prefs
  card = ''
  paper = '#ffffff'
  private sheet = h('canvas') as HTMLCanvasElement
  private front = h('canvas') as HTMLCanvasElement
  private live = h('canvas') as HTMLCanvasElement
  private strip = h('div', { cls: 'ink-strip' })
  private loupe = h('canvas', { cls: 'ink-loupe' }) as HTMLCanvasElement
  private note = h('div', { cls: 'ink-note' })
  private view = h('button', { cls: 'ink-view', type: 'button', title: 'Upright, then 100 %' })
  private turned = 0                               // the angle the fingers made, before it rests at a right angle
  private rulerEl = h('div', { cls: 'ink-ruler' }, h('span'))
  private rule?: Ruler
  private ruling = false
  private bar: Bar
  private cam: Cam = { x: 0, y: 0, z: 1 }
  private before: Cam = this.cam
  private glideV: XY | null = null
  private glideT = 0
  private w = 1
  private h = 1
  private dpr = 1
  private raster = new Raster()
  private marks: Marks
  private scene: Scene
  private hand: Hand
  private doing?: Doing
  private held: Held[] = []
  private sel = new Set<string>()
  private crop?: { id: string, k: Crop, img: HTMLImageElement }
  private panel: '' | 'levels' | 'cut' = ''         // of the picture that is selected
  private dropping?: (c: string) => void
  private area?: HTMLTextAreaElement
  private like: any
  private raf = 0
  private stale = { sheet: true, front: true, live: true }
  private zoomed = -Infinity                       // when the wheel last zoomed
  private space = false
  private told: any
  private off: (() => void)[] = []
  private up = false

  constructor(private home: Home) {
    this.prefs = prefs(home.store.get())
    this.marks = new Marks({ files: () => (home.api as any).getFiles?.() ?? {}, svg: els => home.svg({ elements: els, appState: { exportBackground: false,
      viewBackgroundColor: '#ffffff', exportWithDarkMode: false }, files: (home.api as any).getFiles?.() ?? {}, exportPadding: 0, skipInliningFonts: true } as any) },
      m => { this.raster.redraw(m); this.want('front') })
    this.scene = new Scene(home.api, () => this.sync(), () => this.hand?.drawing)
    this.hand = new Hand(this.out(), (ms, f) => { const t = setTimeout(f, ms); return () => clearTimeout(t) })
    this.bar = new Bar(this)
    this.el.append(h('div', { cls: 'ink-sheets' }, this.sheet, this.front, this.live), this.rulerEl, this.strip, this.loupe, this.bar.el, this.bar.card, this.view, this.note)
    this.view.onclick = () => this.cam.a ? this.straight() : this.full()
    this.listen()
  }

  get zoom() { return this.cam.z }
  get ruler() { return !!this.rule }
  get isOpen() { return this.up }

  // --- open and close ---

  open() {
    if (this.up) return
    this.up = true; this.panel = ''
    const s = this.home.api.getAppState()
    this.cam = { x: s.scrollX ?? 0, y: s.scrollY ?? 0, z: s.zoom?.value ?? 1 }
    this.like = this.home.convert([{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1, roughness: 0 }])[0]
    if (getComputedStyle(this.home.mount).position === 'static') this.home.mount.style.position = 'relative'
    this.home.mount.append(this.el)
    this.hand.fingers = this.prefs.fingers; this.hand.twist = this.prefs.turn
    this.size(); this.state(s); this.scene.refresh(); this.sync(); this.fold(); this.ui(); this.want('sheet', 'front', 'live')
  }

  /** Back to Excalidraw, at the same place. */
  leave() { this.close(); this.home.app.querySelector<HTMLElement>('.excalidraw')?.focus?.() }

  close() {
    if (!this.up) return
    this.endText(); this.hand.reset(); if (this.crop) this.endCrop(); this.sel.clear(); this.card = ''
    this.scene.flush()
    this.up = false
    this.el.remove()
    cancelAnimationFrame(this.raf); this.raf = 0
    const c = this.plainView()
    clearTimeout(this.told)
    const r = this.home.app.getBoundingClientRect()
    this.home.api.updateScene({ appState: { width: r.width, height: r.height, scrollX: c.x, scrollY: c.y, zoom: { value: c.z } }, captureUpdate: 'NEVER' })
  }

  destroy() { this.close(); this.off.forEach(f => f()); this.raster.destroy() }

  /** Excalidraw's canvas to one pixel: it stays in charge of the file, but has nothing to draw. */
  private fold() {
    const s = this.home.api.getAppState()
    if (this.up && (s.width !== 1 || s.height !== 1)) this.home.api.updateScene({ appState: { width: 1, height: 1 }, captureUpdate: 'NEVER' })
  }

  /** The view as Excalidraw can have it: upright, within its zoom. */
  private plainView() {
    const z = Math.min(EXCALIDRAW[1], Math.max(EXCALIDRAW[0], this.cam.z)), m: XY = [this.w / 2, this.h / 2]
    return moved(this.cam, m, m, z / this.cam.z, -(this.cam.a ?? 0))
  }

  /** Its camera follows a moment later, so that the file remembers the place. */
  private tell() {
    clearTimeout(this.told)
    this.told = setTimeout(() => {
      if (this.hand.drawing || this.hand.moving) return this.tell()
      const c = this.plainView()
      this.home.api.updateScene({ appState: { scrollX: c.x, scrollY: c.y, zoom: { value: c.z } }, captureUpdate: 'NEVER' })
    }, 700)
  }

  private state(s: any) {
    const c = s.viewBackgroundColor && s.viewBackgroundColor !== 'transparent' ? s.viewBackgroundColor : '#ffffff'
    if (c !== this.paper) { this.paper = c; this.want('sheet'); if (this.card === 'paper') this.bar.draw() }
    this.el.classList.toggle('dark', s.theme === 'dark')
  }

  private listen() {
    const on = <T extends EventTarget>(t: T, k: string, f: (e: any) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)) }
    const c = this.live
    on(c, 'pointerdown', e => this.press(e)); on(c, 'pointermove', e => this.slide(e))
    on(c, 'pointerup', e => this.lift(e)); on(c, 'pointercancel', e => this.lift(e, true))
    on(c, 'wheel', e => this.wheel(e), { passive: false })
    // no page gesture, magnifier or swipe of the app starts on the drawing
    for (const k of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) on(this.el, k, (e: TouchEvent) => { e.stopPropagation(); if (e.target === c && e.cancelable) e.preventDefault() }, { passive: false })
    // Safari tells a trackpad's pinch and turn this way (and a touch screen's, which the fingers above do)
    let g = { scale: 1, rotation: 0 }
    for (const k of ['gesturestart', 'gesturechange', 'contextmenu']) on(this.el, k, e => {
      e.preventDefault(); e.stopPropagation()
      if (k === 'contextmenu' || navigator.maxTouchPoints) return
      if (k === 'gesturestart') { this.box = undefined; this.turned = this.cam.a ?? 0; this.glideV = null }
      else { this.zoomed = performance.now(); const at = this.local(e); this.out().camera(at, at, e.scale / g.scale, this.prefs.turn ? (e.rotation - g.rotation) * Math.PI / 180 : 0) }
      g = { scale: e.scale, rotation: e.rotation }
    })
    for (const k of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick']) on(this.el, k, e => e.stopPropagation())
    on(window, 'keydown', e => this.key(e), { capture: true })
    on(window, 'keyup', e => { if (e.key === ' ') this.space = false }, { capture: true })
    on(this.el, 'paste', e => this.paste(e)); on(this.el, 'dragover', e => e.preventDefault())
    on(this.el, 'drop', e => { e.preventDefault(); e.stopPropagation(); this.files(e.dataTransfer?.files, this.local(e)) })
    // iOS may drop the app at any time once it is out of sight
    on(document, 'visibilitychange', () => { if (document.hidden && this.up) this.scene.flush() })
    on(window, 'pagehide', () => { if (this.up) this.scene.flush() })
    on(document.fonts, 'loadingdone', () => { if (this.up) this.marks.letters() })
    this.off.push(this.home.api.onChange((_els, s) => { if (!this.up) return; this.scene.refresh(); this.state(s); if (s.width !== 1) setTimeout(() => this.fold()) }))
    const watch = new ResizeObserver(() => { if (this.up) this.size() })
    watch.observe(this.el); this.off.push(() => watch.disconnect())
  }

  private size() {
    const r = this.el.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1)
    if (!r.width || !r.height || r.width === this.w && r.height === this.h && dpr === this.dpr) return
    this.w = r.width; this.h = r.height; this.dpr = dpr
    for (const c of [this.sheet, this.front, this.live]) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr) }
    this.raster.resize(this.front.width, this.front.height)
    this.stale = { sheet: true, front: true, live: true }
    this.tick(performance.now())
    this.bar.draw()
  }

  // --- drawing the screen ---

  private want(...what: (keyof Ink['stale'])[]) { for (const k of what) this.stale[k] = true; if (this.up && !this.raf) this.raf = requestAnimationFrame(t => this.tick(t)) }

  private look(c: Cam) {
    const a = c.a ?? 0, S = c.z * this.dpr
    if (c.z === this.cam.z && a === (this.cam.a ?? 0)) {
      // whole device pixels
      const o = spin([c.x * S, c.y * S], a), [x, y] = spin([Math.round(o[0]) / S, Math.round(o[1]) / S], -a)
      c = { x, y, z: c.z, a }
    } else this.tellView(c)
    this.cam = c
    this.want('sheet', 'front', 'live'); this.tell()
    if (this.area) this.placeText()
    if (this.rule && !this.ruling) this.placeRuler()
  }

  private viewOff: any
  /** Zoom and angle, while they change; it stays while the paper is turned. */
  private tellView(c: Cam) {
    const deg = Math.round((c.a ?? 0) * 180 / Math.PI)
    this.view.textContent = `${Math.round(c.z * 100)}%${deg ? ` ${deg}°` : ''}`
    this.view.classList.add('on'); clearTimeout(this.viewOff)
    if (!deg) this.viewOff = setTimeout(() => this.view.classList.remove('on'), 1500)
  }

  private tick(t: number) {
    this.raf = 0
    if (!this.up) return
    if (this.glideV) {
      const dt = Math.min(40, t - this.glideT), f = Math.exp(-dt / 220)
      this.glideT = t
      this.look(moved(this.cam, [0, 0], [this.glideV[0] * dt, this.glideV[1] * dt]))
      this.glideV = [this.glideV[0] * f, this.glideV[1] * f]
      if (Math.hypot(...this.glideV) < .02) this.glideV = null
    }
    const zooming = this.hand.moving || performance.now() - this.zoomed < 140, s = this.stale
    if (s.sheet) drawPaper(this.sheet.getContext('2d')!, this.w, this.h, this.dpr, this.cam, this.paper, this.prefs.grid)
    const calm = !zooming && !this.hand.drawing && !this.glideV
    if (s.front) this.raster.frame(this.front.getContext('2d')!, this.cam, this.dpr, zooming)
    if (this.raster.work(calm ? 9 : this.hand.drawing ? 2 : 4, calm)) this.raster.frame(this.front.getContext('2d')!, this.cam, this.dpr, zooming)
    this.release()
    if (s.live || s.front) this.drawLive()
    if (s.sheet || s.front) this.placeStrip()
    this.stale = { sheet: false, front: false, live: false }
    if (this.raster.busy(calm) || this.held.length || zooming && !this.hand.moving) this.want(...(zooming ? ['front' as const] : []))
    if (this.glideV) this.want()
  }

  /** The scene changed: its marks to the tiles, now, so that what the live canvas showed can go. */
  private sync() {
    if (!this.up) return
    const d = this.doing, els = d?.do === 'rub' ? this.rubbed(d) : this.scene.els, off = d?.do === 'move' && d.moved ? d.ids : this.crop ? new Set([this.crop.id]) : undefined
    const marks = this.marks.list(els)
    this.raster.set(off ? marks.filter(m => !off.has(m.id)) : marks)
    let gone = false
    for (const id of this.sel) if (!this.marks.el(id)) { this.sel.delete(id); gone = true }
    if (this.crop && !this.marks.el(this.crop.id)) this.crop = undefined
    if (gone) this.ui()
    this.want('front')
  }

  /** Finished tiles may take over from what is held on the live canvas. */
  private release() {
    const n = this.held.length
    if (!n) return
    this.held = this.held.filter(x => { const on = !this.raster.clean(x.box) || !x.ids.every(i => this.marks.ready(i)); if (!on) x.above?.free(); return on })
    if (this.held.length !== n) this.stale.live = true
  }

  /** Shows a change without a gap: tiles first, then the live canvas is cleared. */
  private hold(x: Held) {
    this.held.push(x)
    this.raster.work(12, false)
    this.raster.frame(this.front.getContext('2d')!, this.cam, this.dpr)
    this.release(); this.drawLive(); this.want('front')
  }

  /** A tool's line width in scene units, now. */
  private wide(s: Slot) { return s.px || s.kind === 'rubber' ? s.width / this.cam.z : s.width }

  /** Goes under the lines. */
  private low(s: Slot) { return this.prefs.sorted && (s.kind === 'marker' || s.kind === 'fill') }
  private paintOver(a: Above, els: any[]) {
    a.paint(this.live.getContext('2d')!, els.map(e => this.marks.mark(e.id)).filter(m => m) as Mark[], this.raster.origin(this.cam, this.dpr), this.cam.z * this.dpr, this.cam.a ?? 0, this.dpr)
  }
  /** Its place in the pile, and what is over it there. */
  private over(s: Slot, box: Box) { return under(this.scene.els, grow(box, s.kind === 'fill' ? 0 : this.wide(s) / 2), s.kind === 'fill' ? FILL : MARKER) }

  private pen2d() {
    const c = this.live.getContext('2d')!, S = this.cam.z * this.dpr, a = this.cam.a ?? 0, o = this.raster.origin(this.cam, this.dpr), cos = Math.cos(a) * S, sin = Math.sin(a) * S
    c.setTransform(cos, sin, -sin, cos, ...o)
    c.lineCap = c.lineJoin = 'round'
    return c
  }

  private drawLive() {
    const c = this.live.getContext('2d')!, d = this.doing
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1
    c.clearRect(0, 0, this.live.width, this.live.height)
    // what goes under the lines first: they are painted into it
    for (const x of this.held) if (x.above) x.draw()
    if (d?.do === 'ink' && d.above) {
      const pts = d.shape ? this.shapeLine(d.shape) : d.trace.line(d.ahead)
      this.drawInk(d.slot, pts, d.shape ? undefined : d.trace)
      this.paintOver(d.above, this.over(d.slot, boxOf(pts)).over)
    }
    for (const x of this.held) if (!x.above) x.draw()
    if (d?.do === 'ink' && !d.above) {
      // what is offered, over what was drawn
      if (d.shape) { this.drawInk(d.slot, d.trace.line(), d.trace, .22); this.drawInk(d.slot, this.shapeLine(d.shape)) }
      else this.drawInk(d.slot, d.trace.line(d.ahead), d.trace)
    }
    else if (d?.do === 'rub') { const g = this.pen2d(); g.beginPath(); g.arc(...d.at, this.wide(d.slot) / 2, 0, 7); g.lineWidth = 1.2 / this.cam.z; g.strokeStyle = 'rgba(60,70,80,.7)'; g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(); g.stroke() }
    else if (d?.do === 'lasso') this.drawLasso(d.pts)
    else if (d?.do === 'shape') this.drawShape(d.slot, d.a, d.b)
    if (this.crop) this.drawCrop()
    else if (this.sel.size) this.drawSelection()
    this.live.getContext('2d')!.globalAlpha = 1
  }

  /** With the points as they will be kept and drawn; without its trace: a shape, one width all along. */
  private drawInk(s: Drawn, raw: XY[], tr?: Trace, faint = 1) {
    const c = this.pen2d(), pts = rounded(raw, this.cam.z), org = pts[0]
    c.translate(...org)
    c.globalAlpha = s.alpha * faint; c.fillStyle = c.strokeStyle = s.color; c.beginPath()
    if (s.kind === 'nib') {
      const fat = tr?.widths(pts.length) ?? pts.map(() => .6)
      traceShape(c, outline({ points: pts, pressures: nibPressures(fat), strokeWidth: nib(s.width) }), ...org); c.fill()
    } else if (s.kind === 'fill') { for (const p of pts) c.lineTo(p[0] - org[0], p[1] - org[1]); c.fill('evenodd') }
    else { c.lineWidth = this.wide(s); traceLine(c, pts.length === 1 ? [pts[0], [pts[0][0] + .01, pts[0][1]]] : pts, ...org, fine(this.cam.z * this.dpr)); c.stroke() }
  }

  private drawLasso(pts: XY[]) {
    const c = this.pen2d(), u = 1 / this.cam.z
    c.beginPath(); traceLine(c, pts)
    c.fillStyle = 'rgba(90,110,220,.08)'; c.fill()
    c.setLineDash([5 * u, 5 * u]); c.lineWidth = 1.4 * u; c.strokeStyle = '#5a6edc'; c.stroke(); c.setLineDash([])
  }

  /** a, b: scene points; up: the angle of the paper the shape is upright on. */
  private drawShape(s: Drawn, a: XY, b: XY, up = this.cam.a ?? 0) {
    const c = this.pen2d(), A = spin(a, up), B = spin(b, up), [x, y, X, Y] = boxOf([A, B])
    c.rotate(-up)
    c.lineWidth = this.wide(s); c.strokeStyle = s.color; c.beginPath()
    if (s.shape === 'box') c.rect(x, y, X - x, Y - y)
    else if (s.shape === 'ellipse') c.ellipse((x + X) / 2, (y + Y) / 2, (X - x) / 2, (Y - y) / 2, 0, 0, 7)
    else if (s.shape === 'diamond') { c.moveTo((x + X) / 2, y); c.lineTo(X, (y + Y) / 2); c.lineTo((x + X) / 2, Y); c.lineTo(x, (y + Y) / 2); c.closePath() }
    else {
      c.moveTo(...A); c.lineTo(...B)
      const l = dist(A, B), t = Math.atan2(B[1] - A[1], B[0] - A[0]), n = Math.min(30, l / 2)
      if (s.shape === 'arrow' && l) for (const w of [-.35, .35]) { c.moveTo(B[0] - Math.cos(t + w) * n, B[1] - Math.sin(t + w) * n); c.lineTo(...B) }
    }
    c.stroke()
  }

  /** The corners around what is selected, from the top left: along its sides if it is one turned thing. */
  private around(): XY[] {
    const els = this.chosen()
    if (els.length === 1 && !els[0].points && els[0].angle) return cornersOf(els[0])
    const [x, y, X, Y] = boxOfAll(els)
    return x > X ? [] : [[x, y], [X, y], [X, Y], [x, Y]]
  }

  /** The selection's frame, a little outside, moved as it is being moved; and where the turning knob is. */
  private frame(): { at: XY[], knob: XY } | undefined {
    const d = this.doing, m = d?.do === 'move' ? d.m : STAY, q = d?.do === 'move' ? d.at : this.around(), pad = 6 / this.cam.z
    if (!q.length) return
    // out along both sides (a side without length: along the axes)
    const unit = (a: XY, b: XY, or: XY): XY => { const l = dist(a, b); return l > 1e-6 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : or }
    const u = unit(q[0], q[1], [1, 0]), v = unit(q[0], q[3], [-u[1], u[0]]), out = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    const at = q.map((p, i): XY => go(m, [p[0] + (u[0] * out[i][0] + v[0] * out[i][1]) * pad, p[1] + (u[1] * out[i][0] + v[1] * out[i][1]) * pad]))
    const top: XY = [(at[0][0] + at[1][0]) / 2, (at[0][1] + at[1][1]) / 2], n = unit(at[3], at[0], [0, -1])
    return { at, knob: [top[0] + n[0] * 20 / this.cam.z, top[1] + n[1] * 20 / this.cam.z] }
  }

  private drawSelection() {
    const d = this.doing, f = this.frame()
    if (!f) return
    const c = this.pen2d(), u = 1 / this.cam.z
    if (d?.do === 'move' && d.moved) this.drawPic(d.pic, d.m)
    this.pen2d()
    if (d?.do === 'move') { c.globalAlpha = 1; c.lineWidth = u; c.strokeStyle = '#e0457b'; c.beginPath(); for (const [a, b] of d.lines) { c.moveTo(...a); c.lineTo(...b) } c.stroke() }
    c.lineWidth = 1.3 * u; c.strokeStyle = '#5a6edc'; c.globalAlpha = 1
    c.setLineDash([4 * u, 4 * u]); c.beginPath(); f.at.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); c.setLineDash([])
    const top: XY = [(f.at[0][0] + f.at[1][0]) / 2, (f.at[0][1] + f.at[1][1]) / 2]
    c.beginPath(); c.moveTo(...top); c.lineTo(...f.knob); c.stroke()
    c.fillStyle = '#fff'
    for (const p of [...f.at, f.knob]) { c.beginPath(); c.arc(...p, 5 * u, 0, 7); c.fill(); c.stroke() }
  }

  /** The picture being cropped: all of it, faint, and what stays, with a handle on each side. */
  private drawCrop() {
    const { k: { c: at, a, full, keep }, img, id } = this.crop!, e = this.marks.el(id), c = this.pen2d(), u = 1 / this.cam.z, [fx, fy] = e?.scale ?? [1, 1]
    const whole = () => { c.save(); c.translate((full[0] + full[2]) / 2, (full[1] + full[3]) / 2); c.scale(fx, fy); const w = full[2] - full[0], H = full[3] - full[1]; c.drawImage(img, -w / 2, -H / 2, w, H); c.restore() }
    c.translate(...at); c.rotate(a)
    c.globalAlpha = .25; whole(); c.globalAlpha = 1
    c.save(); c.beginPath(); c.rect(keep[0], keep[1], keep[2] - keep[0], keep[3] - keep[1]); c.clip(); c.clearRect(keep[0], keep[1], keep[2] - keep[0], keep[3] - keep[1]); whole(); c.restore()
    c.strokeStyle = '#5a6edc'; c.lineWidth = 1.5 * u; c.strokeRect(keep[0], keep[1], keep[2] - keep[0], keep[3] - keep[1])
    c.fillStyle = '#fff'
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) if (x || y) { const p = this.cropKnob([x, y]); c.beginPath(); c.arc(...p, 5 * u, 0, 7); c.fill(); c.stroke() }
  }
  private cropKnob([x, y]: XY): XY { const b = this.crop!.k.keep; return [(b[0] + b[2]) / 2 + x * (b[2] - b[0]) / 2, (b[1] + b[3]) / 2 + y * (b[3] - b[1]) / 2] }
  /** A scene point in the frame of the picture being cropped. */
  private inCrop(p: XY): XY { const { c, a } = this.crop!.k, [q] = turn([p], c, -a); return [q[0] - c[0], q[1] - c[1]] }

  private drawPic(p: Pic, m: Move) {
    const c = this.pen2d()
    c.translate(m.c[0] + m.d[0], m.c[1] + m.d[1]); c.rotate(m.a); c.scale(m.k, m.k); c.translate(-m.c[0], -m.c[1]); c.rotate(-p.a)
    c.drawImage(p.c, p.x, p.y, p.c.width / p.s, p.c.height / p.s)
  }

  /** Marks as one picture, what is on the screen and as much again around it. */
  private picture(marks: Mark[]): Pic {
    const a = this.cam.a ?? 0, o = spin([this.cam.x, this.cam.y], a), z = this.cam.z, wire = Math.max(0, ...marks.map(m => m.wire ?? 0)) / z
    const v = grow([-o[0], -o[1], this.w / z - o[0], this.h / z - o[1]], Math.max(this.w, this.h) / z / 2), b = grow(spinBox(all(marks), a), wire)
    const x = Math.max(v[0], b[0]), y = Math.max(v[1], b[1]), X = Math.min(v[2], b[2]), Y = Math.min(v[3], b[3]), S = this.cam.z * this.dpr
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.ceil((X - x) * S) + 2); c.height = Math.max(1, Math.ceil((Y - y) * S) + 2)
    drawMarks(c.getContext('2d')!, marks, S, -x * S, -y * S, a, this.dpr)
    return { c, x, y, s: S, a }
  }

  // --- pointers ---

  private box?: DOMRect
  private local(e: { clientX: number, clientY: number }): XY { const r = this.box ??= this.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  private asPress(e: PointerEvent, from: PointerEvent = e): Press {
    return { id: from.pointerId, kind: from.pointerType as Press['kind'], at: this.local(e), t: e.timeStamp || performance.now(), r: from.pointerType === 'touch' ? Math.max(from.width, from.height) / 2 : undefined }
  }
  private pan?: { id: number, at: XY }
  private penAt?: Press

  private press(e: PointerEvent) {
    e.preventDefault()
    this.box = undefined
    try { this.live.setPointerCapture(e.pointerId) } catch { /* a made-up event */ }
    if (this.area) { this.endText(); return }
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || this.space)) { this.pan = { id: e.pointerId, at: this.local(e) }; return }
    if (e.pointerType === 'mouse' && e.button) return
    this.hand.down(this.asPress(e))
  }

  /** Opens under a pen that has just landed on Excalidraw: its stroke goes on here. */
  land(e: PointerEvent) { this.open(); this.press(e) }

  private slide(e: PointerEvent) {
    if (this.pan?.id === e.pointerId) { const p = this.local(e); this.look(moved(this.cam, this.pan.at, p)); this.pan.at = p; return }
    const d = this.doing
    if (e.pointerType !== 'touch' && this.hand.drawing) {
      const all = e.getCoalescedEvents?.() ?? []
      for (const x of all.length ? all : [e]) this.hand.move(this.asPress(x, e))
      if (d?.do === 'ink') d.ahead = (e.getPredictedEvents?.() ?? []).slice(0, 2).map(x => toScene(this.cam, this.onEdge(d, this.local(x))))
      // drawn here, not in the next frame: the tip is as near the pen as it can be
      if (d) this.drawLive()
      return
    }
    this.hand.move(this.asPress(e))
    if (d && this.hand.drawing) this.want('live')
  }

  private lift(e: PointerEvent, cancelled = false) {
    if (this.pan?.id === e.pointerId) { this.pan = undefined; return }
    this.hand.up(this.asPress(e), cancelled)
    this.want('front')
  }

  private wheel(e: WheelEvent) {
    e.preventDefault(); e.stopPropagation()
    this.box = undefined
    const at = this.local(e), unit = e.deltaMode ? 30 : 1
    if (e.ctrlKey || e.metaKey) { this.zoomed = performance.now(); this.look(moved(this.cam, at, at, Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) / 180))) }
    else this.look(moved(this.cam, at, [at[0] - (e.shiftKey ? e.deltaY : e.deltaX) * unit, at[1] - (e.shiftKey ? 0 : e.deltaY) * unit]))
  }

  private out(): Out {
    return {
      start: p => { this.penAt = p; this.start(p) }, move: p => { this.penAt = p; this.moveTo(p) }, end: p => { this.penAt = undefined; this.end(p) },
      drop: () => { const d = this.doing; if (d?.do === 'ink') clearTimeout(d.timer); this.doing = undefined; if (d?.do === 'rub' || d?.do === 'move') this.sync(); this.want('live') },
      camera: (a, b, k, turn) => {
        let by = 0
        if (turn) {
          // it rests at right angles
          const q = Math.PI / 2, rest = Math.round((this.turned += turn) / q) * q
          by = (Math.abs(this.turned - rest) < .07 ? rest : this.turned) - (this.cam.a ?? 0)
        }
        this.look(moved(this.cam, a, b, k, by))
        // the paper moves under the pen: its line goes on
        if (this.penAt && this.hand.drawing) this.moveTo({ ...this.penAt, t: performance.now() })
      },
      glide: v => { if (!v) { this.glideV = null; this.before = this.cam; this.turned = this.cam.a ?? 0 } else { this.glideV = v; this.glideT = performance.now() } this.want('front') },
      back: () => this.look(this.before),
      tap: (n, at) => { if (n === 1) this.tapped(at); else if (n === 2 && this.prefs.tapUndo) this.undo(); else if (n === 3 && this.prefs.tapUndo) this.redo() },
      hold: at => !this.crop && this.takeUp(at), grab: at => this.grab(at),
      drag: (a, b, done) => {
        if (this.ruling) { this.rule = pull(this.rule!, a, b, Math.min(this.w, this.h) * .17); this.placeRuler(); if (done) this.ruling = false; return }
        if (this.crop) { const d = this.doing; if (d?.do !== 'crop') this.beginCrop(a); this.pullCrop(b); if (done) this.doing = undefined; this.want('live'); return }
        if (this.doing?.do !== 'move') this.begin(toScene(this.cam, a), this.onSelection(a) ?? 'move')
        this.transform(toScene(this.cam, b))
        if (done) this.endMove()
        this.want('live')
      },
    }
  }

  /** Whether a finger that starts to move here moves something, not the view. */
  private grab(at: XY) {
    if (this.rule && onRuler(this.rule, at)) return this.ruling = true
    return this.crop ? !!this.cropAt(at) : this.onSelection(at) !== undefined
  }

  // --- the pen ---

  private get slot(): Drawn { return { ...this.prefs.slots.find(s => s.id === this.prefs.tool)!, color: this.prefs.color } }

  private start(p: Press) {
    this.glideV = null
    if (this.card) { this.card = ''; this.bar.draw() }
    const at = toScene(this.cam, p.at), s = this.slot
    if (this.dropping) { this.doing = { do: 'dropper', at: p.at }; this.sample(p.at); return }
    if (this.crop) { if (this.cropAt(p.at)) this.beginCrop(p.at); else this.endCrop(); this.drawLive(); return }
    if (this.panel === 'cut' && this.cutAt(at)) return
    if (this.sel.size) {
      const how = this.onSelection(p.at)
      if (how !== undefined) { this.begin(at, how); return }
      this.select([])
    }
    if (s.kind === 'select') this.doing = { do: 'lasso', pts: [at] }
    else if (s.kind === 'rubber') { this.doing = { do: 'rub', slot: s, at, by: new Map(), from: new Map(), els: new Map() }; this.rub(at, at) }
    else if (s.kind === 'shape') { const a = this.prefs.snap ? onGrid(at, this.prefs.grid, this.cam.z) : at; this.doing = { do: 'shape', slot: s, a, b: a } }
    else if (s.kind === 'text') this.doing = { do: 'text', at }
    else {
      const edge = this.rule && s.kind !== 'fill' ? edgeAt(this.rule, p.at) : 0
      this.doing = { do: 'ink', slot: s, trace: new Trace(at, p.t), ahead: [], rest: p.at, edge, above: this.low(s) ? new Above() : undefined }
      if (edge) this.doing.trace = new Trace(toScene(this.cam, this.onEdge(this.doing, p.at)), p.t)
      this.rest(p.at)
    }
    this.drawLive()
  }

  /** Where a stroke along the ruler goes for the pen at p (px); any other stroke: p. */
  private onEdge(d: Extract<Doing, { do: 'ink' }>, p: XY): XY { return d.edge && this.rule ? along(this.rule, d.edge, p, d.slot.width * this.cam.z / 2) : p }

  /** The pen rests at the end of a stroke: the line or shape it may be meant to be is offered. */
  private rest(at: XY) {
    const d = this.doing
    if (d?.do !== 'ink' || d.edge || !this.prefs.tidy) return
    clearTimeout(d.timer)
    d.rest = at
    d.timer = setTimeout(() => {
      if (this.doing !== d || d.shape || d.trace.length < 8) return
      d.shape = shaped(d.trace.line(), 1 / this.cam.z)
      this.drawLive()
    }, HELD)
  }

  private moveTo(p: Press) {
    const d = this.doing, at = toScene(this.cam, p.at)
    switch (d?.do) {
      case 'ink':
        // the stroke goes on under what is offered; the pen really moves on: it was only a thought
        d.trace.add(d.edge ? toScene(this.cam, this.onEdge(d, p.at)) : at, p.t, this.cam.z)
        if (dist(p.at, d.rest) > (d.shape ? ON : 3)) { d.shape = undefined; this.rest(p.at) }
        return
      case 'rub': this.rub(d.at, at); d.at = at; return
      case 'lasso': if (dist(at, d.pts.at(-1)!) * this.cam.z > 2) d.pts.push(at); return
      case 'shape': {
        const s = d.slot.shape
        d.b = this.prefs.snap ? onGrid(at, this.prefs.grid, this.cam.z) : s === 'arrow' || s === 'line' ? level(d.a, at) : this.even(d.a, at)
        return
      }
      case 'move': this.transform(at); return
      case 'crop': this.pullCrop(p.at); return
      case 'dropper': d.at = p.at; this.sample(p.at)
    }
  }

  /** Nearly as wide as high: a square, a circle. */
  private even(a: XY, b: XY): XY {
    const up = this.cam.a ?? 0, [w, h] = spin([b[0] - a[0], b[1] - a[1]], up)
    if (Math.abs(Math.abs(w) - Math.abs(h)) >= 5 / this.cam.z) return b
    const d = spin([w, Math.sign(h || 1) * Math.abs(w)], -up)
    return [a[0] + d[0], a[1] + d[1]]
  }

  private end(p: Press) {
    const d = this.doing
    this.doing = undefined
    switch (d?.do) {
      case 'ink': clearTimeout(d.timer); d.ahead = []; this.keepInk(d); break
      case 'rub': this.keepRub(d); break
      case 'lasso': this.endLasso(d.pts); break
      case 'shape': this.keepShape(d.slot, d.a, d.b); break
      case 'text': this.openText(d.at); break
      case 'move': this.doing = d; this.endMove(p); break
      case 'dropper': this.dropped(d.color); break
    }
    this.want('live')
  }

  private shapeLine(s: Shape) { return dense(s.pts, 1.5 / this.cam.z) }

  private keepInk(d: Extract<Doing, { do: 'ink' }>) {
    const s = d.slot, z = this.cam.z, o = { color: s.color, width: this.wide(s), alpha: s.alpha, px: s.px ? s.width : undefined, low: s.kind === 'marker' }
    const made = (pts: XY[], fat?: number[]) => s.kind === 'fill' ? area(this.like, pts, o, z) : stroke(this.like, pts, o, z, s.kind === 'nib' ? fat ?? pts.map(() => .6) : undefined)
    const own = d.trace.line(), pts = d.shape ? this.shapeLine(d.shape) : own
    if (s.kind === 'fill' && own.length < 3) return
    let e = made(own, d.trace.widths(own.length))
    const { at, over } = d.above ? this.over(s, boxOfEl(e)) : { at: undefined, over: [] }
    this.insert([e], at)
    if (d.shape) {
      // a step of its own: undone, the stroke is there as it was drawn
      const { x, y, width, height, points, pressures } = e = { ...made(pts), id: e.id }, to = { x, y, width, height, points, ...(pressures ? { pressures } : {}) }
      this.scene.change(els => els.map(k => k.id === e.id ? bump(k, to) : k))
      if (!this.hinted) { this.hinted = true; this.say('Undo brings your own line back') }
    }
    const draw = () => {
      this.drawInk(s, pts, d.shape ? undefined : d.trace)
      if (d.above) this.paintOver(d.above, over)
    }
    this.hold({ box: grow(boxOfEl(e), this.wide(s) / 2), ids: [e.id], draw, above: d.above })
    this.drew(s.color)
  }
  private hinted = false

  /** New elements, at a place in the pile (on top). */
  private insert(add: any[], at?: number) {
    const above = at === undefined ? undefined : this.scene.els[at]?.id
    this.scene.change(els => { const i = above ? els.findIndex(e => e.id === above) : -1; return i < 0 ? [...els, ...add] : [...els.slice(0, i), ...add, ...els.slice(i)] })
  }

  private keepShape(s: Drawn, a: XY, b: XY) {
    if (dist(a, b) * this.cam.z < 6) return
    const up = this.cam.a ?? 0, box = boxOf([spin(a, up), spin(b, up)]), w = box[2] - box[0], H = box[3] - box[1], mid = spin(middle(box), -up), wide = this.wide(s)
    const base = { strokeColor: s.color, strokeWidth: wide, roughness: 0, strokeStyle: 'solid', fillStyle: 'solid', backgroundColor: 'transparent' }
    const type = ({ box: 'rectangle', ellipse: 'ellipse', diamond: 'diamond', arrow: 'arrow', line: 'line' } as const)[s.shape!]
    const line = type === 'arrow' || type === 'line'
    const els = this.home.convert([line ? { type, x: a[0], y: a[1], width: b[0] - a[0], height: b[1] - a[1], points: [[0, 0], [b[0] - a[0], b[1] - a[1]]], ...base }
      : { type, x: mid[0] - w / 2, y: mid[1] - H / 2, width: w, height: H, ...base, roundness: type === 'rectangle' ? { type: 3 } : null }])
      .map(e => ({ ...e, ...(line ? {} : { angle: full(-up) }), ...(s.px ? { customData: { ink: { px: s.width } } } : {}) }))
    this.insert(els)
    this.hold({ box: grow(boxOf([a, b, ...(line ? [] : [mid, spin([box[0], box[3]], -up), spin([box[2], box[1]], -up)])]), wide + 12), ids: els.map(e => e.id), draw: () => this.drawShape(s, a, b, up) })
    this.drew(s.color)
  }

  // --- the rubber ---

  private rub(a: XY, b: XY) {
    const d = this.doing
    if (d?.do !== 'rub') return
    const r = this.wide(d.slot) / 2, path = grow(boxOf([a, b]), r), near = this.raster.marks.filter(m => m.ink && meet(m.box, path)).map(m => this.marks.el(m.id)).filter(Boolean)
    const w = wipe(near, a, b, r, d.slot.whole)
    if (!w.size) return
    for (const [id, left] of w) {
      // pieces of pieces still belong to the stroke they come from
      const from = d.from.get(id) ?? id, was = d.by.get(from)
      d.by.set(from, was ? was.flatMap(e => e.id === id ? left : [e]) : left)
      for (const e of left) d.from.set(e.id, from)
    }
    this.sync()
  }
  private rubbed(d: Extract<Doing, { do: 'rub' }>) { return this.scene.els.flatMap(e => d.by.get(e.id) ?? [e]) }
  private keepRub(d: Extract<Doing, { do: 'rub' }>) {
    if (!d.by.size) return
    this.scene.change(els => els.flatMap(e => d.by.get(e.id) ?? [e]))
  }

  // --- selecting ---

  private select(ids: Iterable<string>) { this.sel = new Set(ids); this.panel = ''; this.ui(); this.want('live') }
  private chosen() { return this.scene.els.filter(e => this.sel.has(e.id)) }

  private tapped(at: XY) {
    if (this.crop) { if (!this.cropAt(at)) this.endCrop(); return }
    if (this.panel === 'cut' && this.cutAt(toScene(this.cam, at))) return
    if (this.card) { this.card = ''; this.bar.draw(); return }
    if (this.sel.size && this.onSelection(at) === undefined) this.select([])
  }

  /** A finger rests on something: it is selected and follows the finger, whatever the tool. */
  private takeUp(at: XY) {
    const e = pick(this.scene.els, toScene(this.cam, at), 12 / this.cam.z)
    if (!e) return false
    if (!this.sel.has(e.id)) this.select(together(this.scene.els, [e.id]))
    return true
  }

  /** What of the selection's frame is at a screen point: a corner (0 – 3), the knob, the inside. */
  private onSelection(at: XY): 'move' | 'turn' | number | undefined {
    if (!this.sel.size) return
    const f = this.frame()
    if (!f) return
    const near = (p: XY) => dist(toScreen(this.cam, p), at) < GRIP
    if (near(f.knob)) return 'turn'
    const i = f.at.findIndex(near)
    if (i >= 0) return i
    const p = toScene(this.cam, at)
    return inside(p, f.at) ? 'move' : undefined
  }

  private endLasso(pts: XY[]) {
    const small = pts.length < 6 || Math.max(...boxOf(pts).slice(2).map((v, i) => v - boxOf(pts)[i])) * this.cam.z < 12
    if (!small) { this.select(together(this.scene.els, caught(this.scene.els, pts))); return }
    const e = pick(this.scene.els, pts[0], 10 / this.cam.z)
    this.select(e ? together(this.scene.els, [e.id]) : [])
  }

  private begin(from: XY, how: 'move' | 'turn' | number) {
    const ids = new Set(this.sel), marks = this.raster.marks.filter(m => ids.has(m.id)), box = boxOfAll(this.chosen())
    // things line up with things, not with every stroke
    const view = seen(this.cam, this.w, this.h), others = how !== 'move' || ids.size === 1 && isInk(this.chosen()[0]) ? []
      : this.scene.els.filter(e => !e.isDeleted && !ids.has(e.id) && !isInk(e) && !e.containerId && meet(boxOfEl(e), view)).map(boxOfEl)
    this.doing = { do: 'move', from, how, m: STAY, ids, box, at: this.around(), pic: this.picture(marks), mark: marks, moved: false, others, lines: [] }
  }

  private transform(at: XY) {
    const d = this.doing
    if (d?.do !== 'move') return
    if (!d.moved) {
      if (dist(at, d.from) * this.cam.z < 3) return
      d.moved = true
      this.strip.classList.remove('on')
      this.sync(); this.raster.work(12, false)
      this.raster.frame(this.front.getContext('2d')!, this.cam, this.dpr)
    }
    const c = middle(d.box)
    if (d.how === 'move') {
      let v: XY = [at[0] - d.from[0], at[1] - d.from[1]]
      if (this.prefs.snap) { const p: XY = [d.box[0] + v[0], d.box[1] + v[1]], q = onGrid(p, this.prefs.grid, this.cam.z); v = [v[0] + q[0] - p[0], v[1] + q[1] - p[1]] }
      else {
        const g = lineUp([d.box[0] + v[0], d.box[1] + v[1], d.box[2] + v[0], d.box[3] + v[1]], d.others, 5 / this.cam.z)
        v = [v[0] + g.d[0], v[1] + g.d[1]]; d.lines = g.lines
      }
      d.m = { ...STAY, d: v }
    } else if (d.how === 'turn') {
      const turn = Math.atan2(at[1] - c[1], at[0] - c[0]) - Math.atan2(d.from[1] - c[1], d.from[0] - c[0]), by = Math.PI / 12, to = Math.round(turn / by) * by
      d.m = { ...STAY, c, a: Math.abs(turn - to) < .035 ? to : turn }
    } else {
      // the opposite corner stays
      const o = d.at[(d.how + 2) % 4]
      d.m = { ...STAY, c: o, k: Math.max(.05, dist(at, o) / Math.max(1e-6, dist(d.from, o))) }
    }
  }

  private endMove(p?: Press) {
    const d = this.doing
    this.doing = undefined
    if (d?.do !== 'move') return
    if (!d.moved) {
      // a tap on the selection picks what is under it
      const at = p && toScene(this.cam, p.at), e = at && pick(this.scene.els, at, 10 / this.cam.z)
      // a tap on the one text that is selected edits it
      if (e && this.sel.size > 1) this.select(together(this.scene.els, [e.id]))
      else if (e?.type === 'text' && this.sel.has(e.id)) { this.select([]); this.openText(at!) }
      return
    }
    const to = moveAll(this.scene.els, d.ids, d.m)
    this.scene.change(els => els.flatMap(e => to.get(e.id) ?? [e]))
    this.hold({ box: grow(boxOfAll(this.chosen()), 2), ids: [...d.ids], draw: () => this.drawPic(d.pic, d.m) })
    this.ui()
  }

  private bin() { const ids = new Set(this.sel); this.select([]); this.scene.change(els => els.filter(e => !ids.has(e.id))) }
  private twice() {
    const off = 16 / this.cam.z, add = copies(this.chosen(), [off, off])
    this.insert(add); this.select(add.map(e => e.id))
  }
  private pile(top: boolean) {
    const ids = new Set(this.sel)
    this.scene.change(els => { const a = els.filter(e => ids.has(e.id)).map(e => ({ ...e, index: null })), b = els.filter(e => !ids.has(e.id)); return top ? [...b, ...a] : [...a, ...b] })
  }
  private join(on: boolean) {
    const id = newId()
    this.restyle(e => ({ groupIds: on ? [...e.groupIds ?? [], id] : (e.groupIds ?? []).slice(0, -1) }))
    this.ui()
  }
  /** Lines thicker or thinner. */
  private weigh(k: number) {
    this.restyle(e => e.type === 'image' || e.type === 'text' ? {}
      : { strokeWidth: e.strokeWidth * k, ...(pxOf(e) ? { customData: { ...e.customData, ink: { ...e.customData.ink, px: Math.round(pxOf(e)! * k * 100) / 100 } } } : {}) })
  }
  /** Colour or weight of what is selected. */
  private restyle(f: (e: any) => any) {
    const to = new Map(this.chosen().map(e => [e.id, bump(e, f(e))]))
    this.scene.change(els => els.map(e => to.get(e.id) ?? e))
  }
  private tint(c: string) {
    this.restyle(e => e.type === 'line' && e.strokeColor === 'transparent' ? { backgroundColor: c } : e.type === 'image' ? {} : { strokeColor: c })
  }

  private ui() {
    this.bar.draw()
    const els = this.chosen(), n = els.length, one = n === 1 && els[0].type === 'image' ? els[0] : undefined, row = (...k: any[]) => h('div', { cls: 'ink-row' }, ...k)
    const grouped = n > 1 && els.every(e => e.groupIds?.length && e.groupIds.at(-1) === els[0].groupIds.at(-1)), lined = els.some(e => e.type !== 'image' && e.type !== 'text')
    const colours = [...new Set([this.prefs.color, ...this.prefs.near, ...this.prefs.last, '#5a6edc', '#71c047', '#f45e58'])].slice(0, 9)
    this.strip.replaceChildren(...(this.crop ? [row(button('check', 'Done', () => this.endCrop()), button('restore', 'The whole picture', () => { this.crop!.k = { ...this.crop!.k, keep: [...this.crop!.k.full] }; this.want('live') }))]
      : !n ? [] : [
        row(button('copy', 'Duplicate', () => this.twice()), button('front', 'To the front', () => this.pile(true)), button('back', 'To the back', () => this.pile(false)),
          n > 1 && button(grouped ? 'ungroup' : 'group', grouped ? 'Ungroup' : 'Group', () => this.join(!grouped)),
          lined && button('minus', 'Thinner', () => this.weigh(1 / 1.25)), lined && button('plus', 'Thicker', () => this.weigh(1.25)), button('bin', 'Delete', () => this.bin())),
        ...(one ? this.photoTools(one) : [h('div', { cls: 'ink-sws' }, ...colours.map(c => h('button', { cls: 'ink-sw', type: 'button', title: c, onclick: () => this.tint(c) }, chip(c))))])]))
    this.strip.classList.toggle('on', n > 0)
    this.placeStrip()
  }

  private placeStrip() {
    const f = this.sel.size ? this.frame() : undefined
    if (!f || this.doing?.do === 'move') return
    this.strip.classList.add('on')
    const pts = [...f.at, f.knob].map(p => toScreen(this.cam, p)), b = boxOf(pts), w = this.strip.offsetWidth, H = this.strip.offsetHeight
    const y = b[1] - H - 14 > 6 ? b[1] - H - 14 : Math.min(this.h - H - 6, b[3] + 14)
    this.strip.style.transform = `translate(${Math.round(Math.max(6, Math.min(this.w - w - 6, (b[0] + b[2]) / 2 - w / 2)))}px, ${Math.round(Math.max(6, y))}px)`
  }

  // --- text ---

  private editing?: any
  private textAt: XY = [0, 0]                      // its first corner
  private textUp = 0                               // its angle in the scene

  private openText(at: XY) {
    const e = pick(this.scene.els, at, 4 / this.cam.z), s = this.slot, st = this.home.api.getAppState()
    if (e?.type === 'text' && e.containerId) { this.say('Text inside a shape: change it in Excalidraw'); return }
    this.editing = e?.type === 'text' ? e : undefined
    const o = this.editing ?? { fontSize: s.width, fontFamily: st.currentItemFontFamily ?? 6, strokeColor: s.color }
    const up = this.textUp = this.editing ? o.angle ?? 0 : -(this.cam.a ?? 0), off = this.editing ? spin([-o.width / 2, -o.height / 2], up) : spin([0, -s.width * .625], up)
    const from: XY = this.editing ? [o.x + o.width / 2, o.y + o.height / 2] : at
    this.textAt = [from[0] + off[0], from[1] + off[1]]
    const t = this.area = h('textarea', { cls: 'ink-text', rows: 1, spellcheck: 'false', autocapitalize: 'off' }) as HTMLTextAreaElement
    t.value = this.editing?.originalText ?? this.editing?.text ?? ''
    Object.assign(t.dataset, { size: o.fontSize, family: o.fontFamily, color: o.strokeColor })
    t.style.color = o.strokeColor; t.style.fontFamily = `${FONTS[o.fontFamily] ?? 'Nunito'}, sans-serif`
    const fitText = () => { t.style.width = '10px'; t.style.width = Math.max(40, t.scrollWidth + 12) + 'px'; t.style.height = '1px'; t.style.height = t.scrollHeight + 'px' }
    t.oninput = fitText
    t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.endText() } }
    t.onblur = () => this.endText()
    this.el.append(t)
    this.placeText(); fitText(); t.focus()
  }

  private placeText() {
    const t = this.area!, [x, y] = toScreen(this.cam, this.textAt), k = this.cam.z * +t.dataset.size!
    t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.fontSize = k + 'px'; t.style.transform = `rotate(${this.textUp + (this.cam.a ?? 0)}rad)`
  }

  private endText() {
    const t = this.area
    if (!t) return
    this.area = undefined
    const was = this.editing, text = t.value.replace(/\s+$/, '')
    t.onblur = null; t.remove()
    if (!text) { if (was) this.scene.change(els => els.filter(e => e.id !== was.id)); return }
    if (was && text === (was.originalText ?? was.text)) return
    const [e] = make(this.home.convert, [{ type: 'text', x: this.textAt[0], y: this.textAt[1], text, fontSize: +t.dataset.size!, fontFamily: +t.dataset.family!, strokeColor: t.dataset.color }])
    const half = spin([e.width / 2, e.height / 2], this.textUp), place = { x: this.textAt[0] + half[0] - e.width / 2, y: this.textAt[1] + half[1] - e.height / 2, angle: full(this.textUp) }
    if (!was) { this.insert([{ ...e, ...place }]); this.drew(t.dataset.color!) }
    else { const now = bump(was, { ...place, text: e.text, originalText: e.originalText, width: e.width, height: e.height, ...('rawText' in was ? { rawText: text } : {}) }); this.scene.change(els => els.map(x => x.id === was.id ? now : x)) }
  }

  // --- pictures ---

  image() {
    const i = h('input', { type: 'file', accept: 'image/*', multiple: true }) as HTMLInputElement
    i.onchange = () => this.files(i.files)
    i.click()
  }

  private paste(e: ClipboardEvent) { const f = [...e.clipboardData?.files ?? []].filter(x => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); e.stopPropagation(); this.files(f) } }

  private async files(list?: Iterable<File> | null, at: XY = [this.w / 2, this.h / 2]) {
    let k = 0
    for (const f of list ?? []) if (f.type.startsWith('image/')) await this.addPicture(f, [at[0] + 24 * k, at[1] + 24 * k++]).catch(() => this.say('That picture could not be read'))
  }

  private get photo(): PhotoHost {
    const files = () => (this.home.api as any).getFiles?.() ?? {}
    return { has: id => !!files()[id], add: (d, m) => this.file(d, m), load: id => this.marks.pictures.load(id, files()[id]),
      set: (id, o) => { this.scene.change(els => els.map(e => e.id === id ? bump(e, o) : e)); this.ui() } }
  }
  private busy = false
  /** Changes a picture; a big one takes a moment. */
  private async alter(o: Partial<Edit>) {
    const e = this.chosen()[0]
    if (this.busy || e?.type !== 'image') return
    this.busy = true
    try { await edit(e, o, this.photo, (this.home.api as any).getFiles?.()[e.fileId]?.mimeType) } catch { this.say('That picture could not be changed') } finally { this.busy = false }
  }

  private photoTools(e: any): Node[] {
    const o = current(e, this.photo), show = (p: 'levels' | 'cut') => () => { this.panel = this.panel === p ? '' : p; this.ui() }
    const slide = (name: string, value: number, done: (v: number) => void) => {
      const r = h('input', { type: 'range', min: 0, max: 1, step: .01, value, title: name }) as HTMLInputElement
      r.onchange = () => done(+r.value)
      return h('div', { cls: 'ink-row' }, h('span', { cls: 'ink-name' }, name), r)
    }
    const out: Node[] = [h('div', { cls: 'ink-row' }, button('crop', 'Crop', () => this.beginCropping(e)), button('flip', 'Mirror', () => this.restyle(x => ({ scale: [-(x.scale?.[0] ?? 1), x.scale?.[1] ?? 1] }))),
      button('grey', 'Grey', () => this.alter({ grey: !o.grey }), o.grey), button('levels', 'Light and dark', show('levels'), this.panel === 'levels'),
      button('cutout', 'Take the background out', () => { this.panel = this.panel === 'cut' ? '' : 'cut'; this.ui(); if (this.panel && !o.cut) this.alter({ cut: { reach: .2, at: [] } }) }, !!o.cut))]
    if (this.panel === 'levels') out.push(slide('dark', o.black, v => this.alter({ black: Math.min(v, o.white - .05) })), slide('light', o.white, v => this.alter({ white: Math.max(v, o.black + .05) })))
    if (this.panel === 'cut') out.push(slide('reach', o.cut?.reach ?? .2, v => this.alter({ cut: { reach: v, at: o.cut?.at ?? [] } })),
      h('div', { cls: 'ink-row' }, h('span', { cls: 'ink-hint' }, 'touch what else should go'), button('restore', 'Put the background back', () => { this.panel = ''; this.alter({ cut: undefined }) })))
    return out
  }

  /** A touch on the picture whose background goes: that part goes too. */
  private cutAt(at: XY) {
    const e = this.chosen()[0]
    if (e?.type !== 'image') return false
    const { c, a, full, keep } = cropOf(e), [q] = turn([at], c, -a), p: XY = [q[0] - c[0], q[1] - c[1]]
    if (!has(keep, p)) return false
    const o = current(e, this.photo), u = (p[0] - full[0]) / (full[2] - full[0]), v = (p[1] - full[1]) / (full[3] - full[1]), [fx, fy] = e.scale ?? [1, 1]
    this.alter({ cut: { reach: o.cut?.reach ?? .2, at: [...o.cut?.at ?? [], [fx < 0 ? 1 - u : u, fy < 0 ? 1 - v : v]] } })
    return true
  }

  private async beginCropping(e: any) {
    const img = await this.photo.load(e.fileId)
    this.crop = { id: e.id, k: cropOf(e), img }; this.panel = ''
    this.sync(); this.ui(); this.want('live')
  }
  /** Which handle of the crop is at p (px), [0, 0] inside; none: undefined. */
  private cropAt(p: XY): XY | undefined {
    const q = this.inCrop(toScene(this.cam, p))
    let best: XY | undefined, bd = GRIP / this.cam.z
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) if (x || y) { const d = dist(this.cropKnob([x, y]), q); if (d < bd) { bd = d; best = [x, y] } }
    return best ?? (has(this.crop!.k.keep, q) ? [0, 0] : undefined)
  }
  private beginCrop(p: XY) { const how = this.cropAt(p); if (how) this.doing = { do: 'crop', how, was: this.inCrop(toScene(this.cam, p)) } }
  private pullCrop(p: XY) {
    const d = this.doing
    if (d?.do !== 'crop' || !this.crop) return
    const q = this.inCrop(toScene(this.cam, p))
    this.crop.k = pulled(this.crop.k, d.how, q, d.was, 12 / this.cam.z)
    if (!d.how[0] && !d.how[1]) d.was = q
  }
  private endCrop() {
    const k = this.crop, e = k && this.marks.el(k.id)
    this.crop = this.doing = undefined
    if (k && e) {
      const o = cropped(e, k.k, [k.img.naturalWidth, k.img.naturalHeight])
      if (Math.abs(o.width - e.width) + Math.abs(o.height - e.height) + Math.abs(o.x - e.x) + Math.abs(o.y - e.y) > 1e-6) this.scene.change(els => els.map(x => x.id === e.id ? bump(x, o) : x))
      else this.sync()
    }
    this.ui(); this.want('front', 'live')
  }

  /** A picture into the drawing, no more than 2400 px across, about half the screen wide. */
  private async addPicture(f: File, at: XY) {
    const url = URL.createObjectURL(f), img = new Image()
    img.src = url
    await img.decode()
    const c = canvasOf(img), [data, type] = fileOf(c, f.type)
    URL.revokeObjectURL(url)
    this.putPicture(data, type, c.width, c.height, at)
  }

  private putPicture(dataURL: string, mimeType: string, w: number, H: number, at: XY) {
    const id = this.file(dataURL, mimeType), k = Math.min(this.w * .55 / w, this.h * .5 / H, 1) / this.cam.z, [x, y] = toScene(this.cam, at)
    const e = { ...blank(this.like), type: 'image', x: x - w * k / 2, y: y - H * k / 2, width: w * k, height: H * k, strokeColor: 'transparent', fileId: id, status: 'saved', scale: [1, 1], crop: null, angle: full(-(this.cam.a ?? 0)) }
    this.insert([e]); this.prefs.tool = 'select'; this.select([e.id])
  }

  /** A picture file for the drawing; the host saves it with it. */
  private file(dataURL: string, mimeType: string) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('')
    ;(this.home.api as any).addFiles([{ id, dataURL, mimeType, created: Date.now(), lastRetrieved: Date.now() }])
    return id
  }

  // --- colour from the drawing ---

  dropper() { this.card = ''; this.bar.draw(); this.say('Touch the colour you want'); this.dropping = c => this.colour(c) }

  /** A stroke's own colour if there is one under the pen, else what is on the screen. */
  private sample(at: XY) {
    const d = this.doing
    if (d?.do !== 'dropper') return
    const e = pick(this.scene.els, toScene(this.cam, at), 1 / this.cam.z), X = Math.round(at[0] * this.dpr), Y = Math.round(at[1] * this.dpr)
    const c = document.createElement('canvas'), n = 15
    c.width = c.height = n
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.fillStyle = this.paper; g.fillRect(0, 0, n, n)
    g.drawImage(this.front, X - 7, Y - 7, n, n, 0, 0, n, n)
    const px = g.getImageData(7, 7, 1, 1).data
    d.color = e && isInk(e) && e.opacity === 100 ? e.strokeColor : '#' + [px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('')
    const l = this.loupe, q = l.getContext('2d')!
    l.width = l.height = 180
    q.imageSmoothingEnabled = false; q.drawImage(c, 0, 0, 180, 180)
    q.strokeStyle = '#fff'; q.lineWidth = 4; q.strokeRect(84, 84, 12, 12); q.strokeStyle = '#000'; q.lineWidth = 1.5; q.strokeRect(84, 84, 12, 12)
    l.style.borderColor = d.color!
    l.style.transform = `translate(${at[0] - 45}px, ${at[1] - 120 < 0 ? at[1] + 40 : at[1] - 120}px)`
    l.classList.add('on')
  }

  private dropped(c?: string) {
    this.loupe.classList.remove('on')
    const f = this.dropping
    this.dropping = undefined
    if (!c || !f) return
    f(c); this.say(c)
  }

  // --- the bar ---

  pick(id: string) { if (COLOURED.includes(this.slot.kind)) this.drawing = this.prefs.tool; this.prefs.tool = id; this.card = ''; if (this.prefs.slots.find(s => s.id === id)?.kind !== 'select' && this.sel.size) this.sel.clear(); this.save(); this.ui(); this.want('live') }
  set(p: Partial<Prefs>) { Object.assign(this.prefs, p); this.hand.fingers = this.prefs.fingers; this.hand.twist = this.prefs.turn; this.save(); this.ui(); this.want('sheet') }
  tune(id: string, s: Partial<Slot>) {
    this.set({ slots: this.prefs.slots.map(x => x.id === id ? { ...x, ...s } : x) })
  }
  /** The colour from now on, and of what is selected. Taken with the rubber or the lasso in hand: back to the tool that drew last. */
  colour(c: string) {
    const mine = this.prefs.mine, now = this.slot
    this.prefs.color = c
    if (!PALETTES.flat().includes(c)) this.prefs.mine = [c, ...mine.filter(x => x !== c)].slice(0, 16)
    if (this.sel.size) this.tint(c)
    else if (!COLOURED.includes(now.kind)) this.prefs.tool = this.drawing
    this.save(); this.ui(); this.want('live')
  }
  private drawing = 'pen'
  private drew(c: string) {
    if (this.prefs.last[0] === c && this.prefs.near.includes(c)) return
    Object.assign(this.prefs, drew(this.prefs, c)); this.save(); this.bar.draw()
  }
  show(card: string) { this.card = card; this.bar.draw() }
  setPaper(c: string) { this.home.api.updateScene({ appState: { viewBackgroundColor: c }, captureUpdate: 'IMMEDIATELY' }); this.paper = c; this.want('sheet'); this.bar.draw() }
  setRuler(on: boolean) { this.rule = on ? { c: [this.w / 2, this.h / 2], a: 0, raw: 0 } : undefined; this.placeRuler(); this.bar.draw() }
  private placeRuler() {
    const r = this.rule, el = this.rulerEl
    el.classList.toggle('on', !!r)
    if (!r) return
    const long = 2 * Math.hypot(this.w, this.h), step = this.prefs.grid.kind === 'none' ? 20 : this.prefs.grid.size
    let px = step * this.cam.z
    while (px < 7) px *= 5
    while (px > 60) px /= 5
    el.style.cssText = `width:${long}px;height:${2 * HALF}px;--step:${px}px;transform:translate(${r.c[0] - long / 2}px, ${r.c[1] - HALF}px) rotate(${r.a}rad)`
    el.firstElementChild!.textContent = degrees(r) + '°'
  }
  fit() {
    const b = all(this.raster.marks)
    if (!isEmpty(b)) { this.glideV = null; this.look(fit(b, this.w, this.h, 40)); this.bar.draw() }
  }
  private straight() { this.glideV = null; this.look(upright(this.cam, this.w, this.h)) }
  /** 100 %, around the middle of the screen. */
  full() { const m: XY = [this.w / 2, this.h / 2]; this.glideV = null; this.look(moved(this.cam, m, m, 1 / this.cam.z, -(this.cam.a ?? 0))); this.bar.draw() }
  private save() { this.home.store.set(this.prefs) }

  private notes: any
  private say(t: string) { this.note.textContent = t; this.note.classList.add('on'); clearTimeout(this.notes); this.notes = setTimeout(() => this.note.classList.remove('on'), 1800) }

  /** Excalidraw's own undo: one history, whoever made the change. */
  private async history(back: boolean) {
    if (this.crop) { this.crop = undefined; this.sync(); this.ui(); return }
    await this.scene.settle()
    this.select([])
    const b = this.home.app.querySelector<HTMLButtonElement>(back ? '.undo-button-container button, [data-testid="button-undo"]' : '.redo-button-container button, [data-testid="button-redo"]')
    if (b) { b.click(); return }
    const box = this.home.app.classList.contains('excalidraw') ? this.home.app : this.home.app.querySelector('.excalidraw'), mac = /Mac|iP(hone|ad|od)/.test(navigator.platform)
    box?.dispatchEvent(new KeyboardEvent('keydown', { key: back ? 'z' : 'Z', code: 'KeyZ', shiftKey: !back, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }))
  }
  undo() { this.history(true) }
  redo() { this.history(false) }

  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    if (!this.up || !this.home.focused() || t.isContentEditable || /TEXTAREA|SELECT/.test(t.tagName) || t.tagName === 'INPUT' && !/range|checkbox|color/.test((t as HTMLInputElement).type)) return
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, slots: Record<string, string> = { p: 'pen', n: 'nib', m: 'marker', h: 'light', f: 'fill', e: 'rubber', s: 'select', v: 'select', a: 'shape', t: 'text' }
    const s = this.slot, stop = () => { e.preventDefault(); e.stopImmediatePropagation() }
    if (ctrl && k === 'z') { e.shiftKey ? this.redo() : this.undo(); return stop() }
    if (ctrl && k === 'y') { this.redo(); return stop() }
    if (ctrl && k === 'd' && this.sel.size) { this.twice(); return stop() }
    if (ctrl && k === 'a') { this.select(this.scene.els.filter(x => !x.locked).map(x => x.id)); return stop() }
    if (ctrl || e.altKey) return
    if (k === ' ') { this.space = true; return stop() }
    if ((k === 'delete' || k === 'backspace') && this.sel.size) { this.bin(); return stop() }
    if (k === 'escape') { if (this.card) this.show(''); else if (this.crop) this.endCrop(); else if (this.sel.size) this.select([]); else return; return stop() }
    if (k === '[' || k === ']') { const i = s.sizes.findIndex(w => w >= s.width), to = s.sizes[Math.max(0, Math.min(s.sizes.length - 1, i + (k === ']' ? 1 : -1)))]; if (to) this.tune(s.id, { width: to }); return stop() }
    if (k === 'c') { this.show(this.card === 'colour' ? '' : 'colour'); return stop() }
    if (k === 'i') { this.dropper(); return stop() }
    if (slots[k]) { this.pick(slots[k]); return stop() }
  }
}
