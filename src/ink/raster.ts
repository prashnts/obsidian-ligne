// The drawing as a picture made of tiles, sharp at the zoom and angle the view rests at. While the view moves
// the picture there is gets stretched, which costs next to nothing; what is missing or no longer
// sharp is drawn a few milliseconds at a time, so that neither the pen nor a pinch waits for it.
// Under missing tiles lie, best first: what was on the screen before the zoom changed, and a small
// picture of the whole drawing. Strokes in a row with the same look are drawn as one path.
import { EMPTY, boxOf, grow, isEmpty, join, meet, spin, spinBox, type Box, type Cam } from './view.ts'

/** One thing drawn. A drawing is a list of them, bottom first. */
export interface Mark {
  id: string
  /** Where it is in the scene, the width of its line included. */
  box: Box
  /** Marks in a row with the same look go into one path; '': on its own. */
  look: string
  /** Ink: adds its shape to a path, less (ox, oy); `skip` is about a pixel. */
  trace?(c: Path2D, ox: number, oy: number, skip: number): void
  /** Ink: its colour, line width (0: filled; odd: not where its outline goes round twice) and opacity (0 .. 1). */
  ink?: { color: string, width: number, alpha: number, odd?: boolean }
  /** Lines this many screen px wide, whatever the zoom. */
  wire?: number
  /** Anything else draws itself, in scene units from the corner of its box; px: a device pixel;
   *  wire: the width of its lines if they keep it. */
  paint?(c: CanvasRenderingContext2D, px: number, wire?: number): void
  /** Roughly how long it takes to draw: points, for ink. */
  cost: number
  /** Not yet: it draws nothing until its picture is there. */
  late?: boolean
}

type Canvas = HTMLCanvasElement
type Ctx = CanvasRenderingContext2D
export const TILE = 512                            // device px
const MANY = 48                                    // marks in one path, at most
const SMALL = 1200                                 // px: the longest side of the picture of everything
const CHUNK = 6000                                 // cost drawn between two looks at the clock

/** Marks drawn in one go. */
class Run {
  box: Box
  cost = 0
  private org: [number, number]
  /** Its thickest line, screen px, if that does not go with the zoom. */
  wire = 0
  private path?: Path2D
  private level = NaN
  private spread = 0

  constructor(readonly marks: Mark[]) {
    this.box = marks[0].box; this.org = [this.box[0], this.box[1]]
    for (const m of marks) this.count(m)
  }

  private count(m: Mark) {
    this.box = join(this.box, m.box); this.cost += m.cost; this.wire = Math.max(this.wire, m.wire ?? 0)
    this.spread += m.box[2] - m.box[0] + m.box[3] - m.box[1]
  }

  /** Whether m can go into this path: same look, and not far off (a path is drawn as a whole). */
  takes(m: Mark) {
    if (!m.look || this.marks.length >= MANY || m.look !== this.marks[0].look) return false
    const b = join(this.box, m.box), side = b[2] - b[0] + b[3] - b[1]
    return side < 200 + 3 * (this.spread + m.box[2] - m.box[0] + m.box[3] - m.box[1])
  }

  add(m: Mark) {
    this.marks.push(m); this.count(m)
    if (this.path) m.trace!(this.path, this.org[0], this.org[1], 2 ** this.level)
  }

  /** Draws it where scene (0, 0) is at (tx, ty), a scene unit is s device px and the scene is turned by
   *  a; dpr: device px per screen px. */
  draw(c: Ctx, s: number, tx: number, ty: number, a: number, dpr: number) {
    const m = this.marks[0], [ox, oy] = this.org, [px, py] = spin([ox, oy], a), cos = s * Math.cos(a), sin = s * Math.sin(a)
    const wire = m.wire && m.wire * dpr / s
    c.setTransform(cos, sin, -sin, cos, px * s + tx, py * s + ty)
    if (!m.ink) { c.save(); m.paint?.(c, 1 / s, wire); c.restore(); return }
    const level = Math.floor(Math.log2(1.5 / s))
    if (level !== this.level) {
      this.path = new Path2D(); this.level = level
      for (const k of this.marks) k.trace!(this.path, ox, oy, 2 ** level)
    }
    c.globalAlpha = m.ink.alpha
    if (m.ink.width) { c.strokeStyle = m.ink.color; c.lineWidth = wire || m.ink.width; c.stroke(this.path!) }
    else { c.fillStyle = m.ink.color; c.fill(this.path!, m.ink.odd ? 'evenodd' : 'nonzero') }
    c.globalAlpha = 1
  }
}

/** About a pixel, in scene units: a line's points nearer than that to each other are left out. */
export const fine = (s: number) => 2 ** Math.floor(Math.log2(1.5 / s))

/** Draws marks at once, scene (0, 0) at (tx, ty), s device px a unit, turned by a. */
export function drawMarks(c: Ctx, marks: readonly Mark[], s: number, tx: number, ty: number, a = 0, dpr = 1) {
  c.lineCap = c.lineJoin = 'round'
  let run: Run | undefined
  for (const m of marks) if (run?.takes(m)) run.add(m); else { run?.draw(c, s, tx, ty, a, dpr); run = new Run([m]) }
  run?.draw(c, s, tx, ty, a, dpr)
}

interface Tile { ix: number, iy: number, c?: Canvas, dirty?: Box }
// Tiles and pictures lie in the turned scene: scene points spun about (0, 0) by the angle a they are
// drawn at, so that their sides are the screen's and nothing is resampled.
/** A picture being drawn: the runs left to draw, from `i`; box: turned. */
interface Job { tile?: Tile, c: Canvas, box: Box, s: number, a: number, dpr: number, tx: number, ty: number, todo: Run[], i: number }
/** A picture of a part of the turned scene: its corner there and its px per scene unit. */
interface Shot { c: Canvas, x: number, y: number, s: number, a: number }

export class Raster {
  marks: readonly Mark[] = []
  private runs: Run[] = []
  private first = new Map<Mark, Run>()
  private w = 1
  private h = 1
  private s = 0                                    // device px per scene unit the tiles are drawn at
  private a = 0                                    // and their angle
  private dpr = 1
  private tiles = new Map<string, Tile>()
  private range: Box = [0, 0, -1, -1]              // tiles on the screen, whole numbers
  private spare: Canvas[] = []
  private job?: Job
  private before?: Shot                            // the screen before the tiles changed their zoom
  private all?: Shot                               // the whole drawing, small
  private allOld = true
  private shown?: Shot

  constructor(private make: () => Canvas = () => document.createElement('canvas')) {}

  /** The size of the canvas `frame` draws on, device px. */
  resize(w: number, h: number) { this.w = w; this.h = h }

  destroy() {
    for (const t of this.tiles.values()) if (t.c) this.spare.push(t.c)
    for (const c of [...this.spare, this.job?.c, this.before?.c, this.all?.c]) if (c) c.width = c.height = 0
    this.tiles.clear(); this.spare = []; this.job = this.before = this.all = undefined
  }

  /** The drawing is now `marks`. Marks are compared by identity: a changed one is a new object. */
  set(marks: readonly Mark[]) {
    const old = this.marks
    let same = 0
    while (same < old.length && same < marks.length && old[same] === marks[same]) same++
    if (same === old.length && same === marks.length) return
    this.marks = marks
    if (same === old.length) {
      // only new ones on top, by far the most common: drawn over what is there
      const fresh = marks.slice(same)
      this.group(fresh)
      for (const m of fresh) this.over(m)
      return
    }
    let box = EMPTY
    const left = new Set(marks), known = new Set(old)
    for (const m of old) if (!left.has(m)) box = this.touch(m, box)
    // those that stay must be in the same order, else all is drawn again
    let i = 0, mixed = false
    for (const m of marks) {
      if (!known.has(m)) { box = this.touch(m, box); continue }
      while (i < old.length && !left.has(old[i])) i++
      if (old[i++] !== m) { mixed = true; break }
    }
    this.regroup()
    if (mixed) this.stale([-Infinity, -Infinity, Infinity, Infinity])
    if (mixed || !isEmpty(box)) this.allOld = true
  }

  /** What a mark draws changed (a picture arrived, a font). */
  redraw(m: Mark) { this.touch(m, EMPTY); this.allOld = true }

  private touch(m: Mark, sum: Box) { this.stale(this.where(m)); return join(sum, m.box) }

  /** Where something is in the turned scene, the width of a line that keeps it included. */
  private where(m: { box: Box, wire?: number }, a = this.a, s = this.s): Box {
    const b = spinBox(m.box, a)
    return m.wire ? grow(b, m.wire * this.dpr / 2 / s) : b
  }

  /** What is drawn within b (turned) is old. */
  private stale(b: Box) {
    for (const t of this.tiles.values()) {
      const at = this.boxAt(t)
      if (t.c && meet(at, b)) t.dirty = t.dirty ? join(t.dirty, b) : b
    }
    // the picture of everything is upright: no telling where b is in it
    if (this.job && (!this.job.tile || meet(this.job.box, b))) this.drop()
  }

  private group(fresh: readonly Mark[]) {
    for (const m of fresh) {
      const last = this.runs.at(-1)
      if (last?.takes(m)) last.add(m)
      else { const r = new Run([m]); this.runs.push(r); this.first.set(m, r) }
    }
  }

  /** Paths again, those with the same marks as before kept. */
  private regroup() {
    const was = this.first, marks = this.marks, runs: Run[] = []
    const kept = (i: number) => {
      const r = was.get(marks[i])
      return r && r.marks.length <= marks.length - i && r.marks.every((m, k) => m === marks[i + k]) ? r : undefined
    }
    let open: Run | undefined
    for (let i = 0; i < marks.length;) {
      const r = kept(i)
      if (r) { runs.push(r); i += r.marks.length; open = undefined; continue }
      if (open?.takes(marks[i])) open.add(marks[i])
      else runs.push(open = new Run([marks[i]]))
      i++
    }
    this.runs = runs
    this.first = new Map(runs.map(r => [r.marks[0], r]))
  }

  /** A new mark on top, drawn over every finished picture. */
  private over(m: Mark) {
    const one = new Run([m]), at = this.where(m)
    for (const t of this.tiles.values()) if (t.c && meet(this.boxAt(t), at))
      one.draw(t.c.getContext('2d')!, this.s, -t.ix * TILE, -t.iy * TILE, this.a, this.dpr)
    if (this.job && meet(this.job.box, this.job.tile ? at : m.box)) this.drop()
    if (this.before) { const p = this.before; one.draw(p.c.getContext('2d')!, p.s, -p.x * p.s, -p.y * p.s, p.a, this.dpr) }
    if (this.all) { const p = this.all; one.draw(p.c.getContext('2d')!, p.s, -p.x * p.s, -p.y * p.s, 0, 1) }
    if (this.all && !this.inside(this.all, m.box)) this.allOld = true
  }

  private inside(p: Shot, b: Box) {
    return b[0] >= p.x && b[1] >= p.y && b[2] <= p.x + p.c.width / p.s && b[3] <= p.y + p.c.height / p.s
  }

  private boxAt(t: { ix: number, iy: number }): Box {
    const u = TILE / this.s
    return [t.ix * u, t.iy * u, (t.ix + 1) * u, (t.iy + 1) * u]
  }

  private canvas(w = TILE, h = TILE): Canvas {
    const i = this.spare.findIndex(c => c.width === w && c.height === h)
    if (i >= 0) {
      const c = this.spare.splice(i, 1)[0], g = c.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h)
      return c
    }
    const c = this.make()
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    g.lineCap = g.lineJoin = 'round'
    return c
  }

  private free(c?: Canvas) {
    if (!c) return
    if (c.width === TILE && c.height === TILE && this.spare.length < 24) this.spare.push(c)
    else c.width = c.height = 0
  }

  private drop() { if (this.job) { this.free(this.job.c); this.job = undefined } }

  private near(s: number, a: number) { return Math.abs(s / this.s - 1) < 1e-9 && Math.abs(a - this.a) < 1e-9 }
  /** Where the scene's (0, 0) goes on the canvas: whole pixels when the tiles fit the view. */
  origin(cam: Cam, dpr: number): [number, number] {
    const s = cam.z * dpr, a = cam.a ?? 0, o = spin([cam.x * s, cam.y * s], a)
    return this.near(s, a) ? [Math.round(o[0]), Math.round(o[1])] : [o[0], o[1]]
  }

  /** Draws the view for `cam` (dpr device px per screen px) onto c. `moving`: the zoom or the angle is changing. */
  frame(c: Ctx, cam: Cam, dpr: number, moving = false) {
    const s = cam.z * dpr, a = cam.a ?? 0, { w, h } = this
    if (!this.s) { this.s = s; this.a = a }
    this.dpr = dpr
    const q = s / this.s
    if ((Math.abs(q - 1) > 1e-9 || Math.abs(a - this.a) > 1e-9) && (!moving || q > 1.9 || q < .52)) this.turn(s, a)
    const k = s / this.s, da = a - this.a, near = this.near(s, a), [tx, ty] = this.origin(cam, dpr), size = TILE * k
    // the canvas in the tiles' own frame
    const seen = boxOf(([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]] as const).map(p => spin([p[0] - tx, p[1] - ty], -da)))
    const [x0, y0, x1, y1] = seen.map(v => Math.floor(v / size))
    this.range = [x0, y0, x1, y1]
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, w, h)
    const ready: Tile[] = []
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
      const t = this.tiles.get(ix + ' ' + iy)
      if (t?.c) ready.push(t)
    }
    const gaps = ready.length < (x1 - x0 + 1) * (y1 - y0 + 1)
    c.imageSmoothingEnabled = true
    if (gaps) for (const p of [this.all, this.before]) if (p) this.put(c, p.c, p.x, p.y, p.s, s, a - p.a, tx, ty, true)
    c.imageSmoothingEnabled = !near
    for (const t of ready) this.put(c, t.c!, t.ix * TILE / this.s, t.iy * TILE / this.s, this.s, s, da, tx, ty, gaps)
    c.setTransform(1, 0, 0, 1, 0, 0)
    this.shown = { c: c.canvas, x: -tx / s, y: -ty / s, s, a }
    this.trim()
  }

  /** Puts a picture (its corner at (x, y) of the turned scene, f px a unit) on the canvas: s px a unit,
   *  turned by a further da. Upright, its sides fall on whole pixels, so that tiles leave no seams. */
  private put(c: Ctx, p: Canvas, x: number, y: number, f: number, s: number, da: number, tx: number, ty: number, clear: boolean) {
    if (Math.abs(da) > 1e-9) {
      const cos = Math.cos(da) * s, sin = Math.sin(da) * s, w = p.width / f, h = p.height / f
      c.setTransform(cos, sin, -sin, cos, tx, ty)
      if (clear) c.clearRect(x, y, w, h)
      c.drawImage(p, x, y, w, h)
      c.setTransform(1, 0, 0, 1, 0, 0)
      return
    }
    const ax = Math.round(x * s + tx), ay = Math.round(y * s + ty), w = Math.round((x + p.width / f) * s + tx) - ax, h = Math.round((y + p.height / f) * s + ty) - ay
    if (clear) c.clearRect(ax, ay, w, h)
    c.drawImage(p, ax, ay, w, h)
  }

  /** Tiles are drawn at a new zoom and angle from now on; what is on the screen stays under them meanwhile. */
  private turn(s: number, a: number) {
    this.drop()
    if (this.shown && this.tiles.size) {
      let c = this.before?.c
      if (!c || c.width !== this.w || c.height !== this.h) { if (c) c.width = c.height = 0; c = this.make(); c.width = this.w; c.height = this.h }
      const g = c.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height)
      g.drawImage(this.shown.c, 0, 0)
      g.lineCap = g.lineJoin = 'round'
      this.before = { ...this.shown, c }
    }
    for (const t of this.tiles.values()) this.free(t.c)
    this.tiles.clear()
    this.s = s; this.a = a
  }

  /** Lets go of tiles more than one off the screen. */
  private trim() {
    const [x0, y0, x1, y1] = this.range
    for (const [k, t] of this.tiles) if (t.ix < x0 - 1 || t.ix > x1 + 1 || t.iy < y0 - 1 || t.iy > y1 + 1) {
      this.free(t.c); this.tiles.delete(k)
      if (this.job?.tile === t) this.drop()
    }
  }

  /** The next picture to draw: missing on the screen, from the middle; then around it; then all. */
  private next(ahead: boolean): Tile | 'all' | undefined {
    const [x0, y0, x1, y1] = this.range, mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    let best: Tile | undefined, far = Infinity
    const m = ahead ? 1 : 0
    for (let iy = y0 - m; iy <= y1 + m; iy++) for (let ix = x0 - m; ix <= x1 + m; ix++) {
      const t = this.tiles.get(ix + ' ' + iy)
      if (t?.c && !t.dirty) continue
      const off = ix < x0 || ix > x1 || iy < y0 || iy > y1
      const d = Math.hypot(ix - mx, iy - my) + (off ? 1000 : t?.c ? -1000 : 0)      // stale ones first: they look wrong
      if (d < far) { far = d; best = t ?? { ix, iy } }
    }
    return best ?? (ahead && this.allOld ? 'all' : undefined)
  }

  /** Whether there is anything left to draw; `ahead`: off the screen too. */
  busy(ahead = true) { return !!this.job || !!this.next(ahead) }

  /** Draws what is missing for about `ms`. True if the screen has something new to show. */
  work(ms: number, ahead = true): boolean {
    const end = performance.now() + ms
    let fresh = false
    do {
      if (!this.job) {
        const t = this.next(ahead)
        if (!t) break
        if (t === 'all') this.job = this.whole()
        else if (t.c && this.patch(t)) { fresh = true; continue }
        else {
          this.tiles.set(t.ix + ' ' + t.iy, t)
          const box = this.boxAt(t)
          this.job = { tile: t, c: this.canvas(), box, s: this.s, a: this.a, dpr: this.dpr, tx: -t.ix * TILE, ty: -t.iy * TILE,
            todo: this.runs.filter(r => meet(this.where(r), box)), i: 0 }
        }
        if (!this.job) break
      }
      const j = this.job, g = j.c.getContext('2d')!
      for (let cost = 0; j.i < j.todo.length && cost < CHUNK; j.i++) { j.todo[j.i].draw(g, j.s, j.tx, j.ty, j.a, j.dpr); cost += j.todo[j.i].cost }
      if (j.i < j.todo.length) continue
      this.job = undefined
      if (j.tile) {
        this.free(j.tile.c); j.tile.c = j.c; j.tile.dirty = undefined
        fresh = true
      } else {
        this.all?.c && (this.all.c.width = this.all.c.height = 0)
        this.all = { c: j.c, x: j.box[0], y: j.box[1], s: j.s, a: 0 }; this.allOld = false
      }
    } while (performance.now() < end)
    return fresh
  }

  /** A tile that changed in part: that part again, at once. False if it is too much for one go. */
  private patch(t: Tile): boolean {
    const at = this.boxAt(t), d = grow(t.dirty!, 1 / this.s), s = this.s
    const todo = this.runs.filter(r => { const b = this.where(r); return meet(b, d) && meet(b, at) })
    if (todo.reduce((n, r) => n + r.cost, 0) > 4 * CHUNK) return false
    const g = t.c!.getContext('2d')!, px = (v: number, i: number) => Math.min(TILE, Math.max(0, v * s - i * TILE))
    const x0 = Math.floor(px(d[0], t.ix)), y0 = Math.floor(px(d[1], t.iy))
    const x1 = Math.ceil(px(d[2], t.ix)), y1 = Math.ceil(px(d[3], t.iy))
    t.dirty = undefined
    if (x1 <= x0 || y1 <= y0) return true
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip()
    g.clearRect(x0, y0, x1 - x0, y1 - y0)
    for (const r of todo) r.draw(g, s, -t.ix * TILE, -t.iy * TILE, this.a, this.dpr)
    g.restore()
    return true
  }

  private whole(): Job | undefined {
    const box = this.runs.reduce((b, r) => join(b, r.box), EMPTY)
    if (isEmpty(box)) { this.allOld = false; this.all = undefined; return }
    const w = box[2] - box[0], h = box[3] - box[1], s = Math.min(SMALL / Math.max(w, h), 2)
    const c = this.make()
    c.width = Math.max(1, Math.ceil(w * s)); c.height = Math.max(1, Math.ceil(h * s))
    const g = c.getContext('2d')!
    g.lineCap = g.lineJoin = 'round'
    return { c, box, s, a: 0, dpr: 1, tx: -box[0] * s, ty: -box[1] * s, todo: this.runs, i: 0 }
  }

  /** Whether the screen shows the scene as it is within a box of it. */
  clean(box: Box): boolean {
    const b = spinBox(box, this.a)
    const [x0, y0, x1, y1] = this.range, u = TILE / this.s
    for (let iy = Math.max(y0, Math.floor(b[1] / u)); iy <= Math.min(y1, Math.floor(b[3] / u)); iy++)
      for (let ix = Math.max(x0, Math.floor(b[0] / u)); ix <= Math.min(x1, Math.floor(b[2] / u)); ix++) {
        const t = this.tiles.get(ix + ' ' + iy)
        if (!t?.c || t.dirty) return false
      }
    return true
  }
}
