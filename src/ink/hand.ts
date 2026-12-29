// Which touch means what. The pen draws, whatever else touches the screen; one finger moves the
// view, two zoom it, also while the pen draws; the hand that rests under the pen does nothing.
//
// - A stroke starts the moment the pen lands and only the pen ends it.
// - A hand mostly lands just before the pen. Whatever it did to the view by then is taken back.
// - A touch that was there when the pen landed stays a palm until it lifts, between strokes too.
// - A finger that rests takes up what is under it, or begins a lasso: the finger draws it, or the pen does.
// - Two touches while the pen is down move the view if they are the other hand's: both away from
//   the side the palm rests on, landed together, and really moving.
// Pure: times come with the events, timers are handed in; hand.test.ts plays touches to it.
import { dist, type XY } from '../core/geom.ts'

export type Kind = 'pen' | 'touch' | 'mouse'
/** A pointer: r is the radius of the contact, px, where the screen tells. */
export interface Press { id: number, kind: Kind, at: XY, t: number, r?: number }

export interface Out {
  /** What draws lands, moves, lifts. */
  start(p: Press): void
  move(p: Press): void
  end(p: Press): void
  /** The stroke just begun was none (when fingers draw: a second one came). */
  drop(): void
  /** The view: what is under `from` goes under `to`, the zoom times k, the paper turned by `turn`. */
  camera(from: XY, to: XY, k: number, turn: number): void
  /** The view was let go at v px/ms (null: standing still). */
  glide(v: XY | null): void
  /** The last movement of the view was none: back to where it began. */
  back(): void
  /** n fingers tapped. */
  tap(n: number, at: XY): void
  /** A finger rested on `at`; if this is true, drag() follows it from here on. */
  hold(at: XY): boolean
  /** The finger that rested was the palm after all: what hold() took up is let go. */
  forget(): void
  /** A finger starts to move from `at`: true if it moves something there (then drag()), not the view. */
  grab(at: XY): boolean
  drag(from: XY, to: XY, done: boolean): void
}

const START = 6                                    // px a finger moves before the view follows
const WARY = 16                                    // the same just after the pen lifted
const RECENT = 500                                 // ms after the pen in which a touch may be the palm
const SOON = 220                                   // ms after the pen in which a tap is none: the palm rolling off
const UNDO = 400                                   // ms: a pan this young when the pen lands was the palm
const TOGETHER = 700                               // ms between two fingers of a pinch
const PALM = 45                                    // px: contacts of this radius are no finger
const NEAR = 340                                   // px from the pen in which its hand lies
const ZOOM = 10                                    // px two fingers spread before the zoom follows
const TWIST = .13                                  // radians two fingers turn before the paper follows,
const TWIST_ZOOMING = .22                          // and while they zoom: a pinch is never quite straight
const HOLD = 420                                   // ms a finger rests to take something up
const TAP = 260                                    // ms from the first finger down to the last one up
const STILL = 10                                   // px a tapping finger may move
const SIDE = .17                                   // cosine: how wide the palm's side is (80° each way)

interface Touch { id: number, from: XY, at: XY, t: number, wary: boolean, is: 'palm' | 'guest' | 'wait' | 'view' | 'drag' }
interface View { ids: number[], t: number, c: XY, d: number, zooms: boolean, angle: number, turns: boolean, slack: number, trail: [number, XY][] }

const mean = (ps: XY[]): XY => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]

export class Hand {
  /** Fingers draw too (no pen at hand). */
  fingers = false
  /** Two fingers may turn the paper. */
  twist = true
  private pen?: { id: number, kind: Kind, at: XY, from: XY, t: number }
  private last = -Infinity                         // when the pen was last on the screen
  private touches = new Map<number, Touch>()
  private view?: View
  private taps?: { n: number, t: number, at: XY[], ok: boolean }
  private waiting?: () => void
  private side: XY = [.8, .6]                      // from the pen to the palm: a right hand, to begin with

  constructor(private out: Out, private after: (ms: number, f: () => void) => () => void) {}

  /** Whether the pen is on the screen; whether the view is being moved. */
  get drawing() { return !!this.pen }
  get moving() { return !!this.view }

  down(p: Press) {
    if (p.kind !== 'touch' || this.fingers && !this.pen && !this.touches.size && !this.view) return this.land(p)
    const t: Touch = { id: p.id, from: p.at, at: p.at, t: p.t, wary: p.t - this.last < RECENT, is: 'wait' }
    this.touches.set(p.id, t)
    this.rest()
    if (this.pen?.kind === 'touch') {
      // fingers draw: a second one makes it a pinch, if the first has not drawn much yet
      const f = this.pen
      if (p.t - f.t < 300 || dist(f.from, f.at) < 12) this.out.drop()
      else this.out.end({ id: f.id, kind: f.kind, at: f.at, t: p.t })
      this.pen = undefined
      this.touches.set(f.id, { id: f.id, from: f.at, at: f.at, t: p.t, wary: false, is: 'wait' })
      this.look([f.id, p.id], p.t)
      return
    }
    if ((p.r ?? 0) > PALM) { t.is = 'palm'; return }
    if (this.pen) { t.is = this.beside(t) ? 'palm' : 'guest'; return }
    const n = this.touches.size, soon = p.t - this.last < SOON
    if (n === 1) this.taps = { n: 1, t: p.t, at: [p.at], ok: !soon }
    else if (this.taps) { this.taps.n = n; this.taps.at.push(p.at); this.taps.ok &&= p.t - this.taps.t < 130 && !soon }
    if (this.view && this.view.ids.length === 1) this.look([...this.view.ids, p.id], this.view.t)
    else if (n === 1 && !t.wary) this.waiting = this.after(HOLD, () => {
      if (t.is === 'wait' && !this.pen && this.touches.size === 1 && this.out.hold(t.at)) { t.is = 'drag'; this.taps = undefined }
    })
  }

  move(p: Press) {
    if (this.pen?.id === p.id) { this.pen.at = p.at; if (p.kind === 'pen') this.last = p.t; this.out.move(p); return }
    const t = this.touches.get(p.id)
    if (!t) return
    const was = t.at
    t.at = p.at
    if (this.taps && dist(t.from, t.at) > STILL) this.taps.ok = false
    if (t.is === 'palm') return
    if (t.is === 'drag') { this.out.drag(was, t.at, false); return }
    if (t.is === 'view') { this.follow(p.t); return }
    const others = [...this.touches.values()].filter(o => o !== t && o.is === t.is && Math.abs(o.t - t.t) < TOGETHER)
    if (t.is === 'guest') {
      // the other hand, while the pen draws: two fingers that mean it
      const o = others[0]
      if (!o || Math.abs(o.t - t.t) > 350) return
      const spread = Math.abs(dist(o.at, t.at) - dist(o.from, t.from)), gone = dist(mean([o.from, t.from]), mean([o.at, t.at]))
      if (spread > 8 || gone > 14) this.look([o.id, t.id], p.t)
      return
    }
    if (dist(t.from, t.at) < (t.wary ? WARY : others.length ? START / 2 : START)) return
    this.rest()
    if (!others.length && !this.view && this.out.grab(t.from)) { t.is = 'drag'; this.taps = undefined; this.out.drag(t.from, t.at, false); return }
    this.look([t.id, ...others.map(o => o.id)], p.t)
  }

  up(p: Press, cancelled = false) {
    if (this.pen?.id === p.id) {
      this.pen = undefined
      if (p.kind === 'pen') this.last = p.t
      this.out.end(p)
      return
    }
    const t = this.touches.get(p.id)
    if (!t) return
    this.rest()
    this.touches.delete(p.id)
    if (t.is === 'drag') this.out.drag(t.at, t.at, true)
    if (t.is === 'view' && this.view) {
      this.view.ids = this.view.ids.filter(i => i !== p.id)
      // fingers of a pinch never lift together: the last one must mean it to go on
      if (this.view.ids.length) { this.look(this.view.ids, this.view.t); this.view.slack = 2 * STILL }
      else {
        const v = this.view, tap = this.tapped(p.t)
        this.view = undefined
        if (tap) this.out.back()
        this.out.glide(cancelled || tap || v.zooms || v.turns || v.slack ? null : this.speed(v, p.t))
      }
    }
    if (this.touches.size) return
    const n = this.tapped(p.t)
    if (n && !cancelled) this.out.tap(n, mean(this.taps!.at))
    this.taps = undefined
  }

  /** Forgets all touches (the drawing goes away). */
  reset() {
    this.rest(); this.touches.clear(); this.view = this.taps = undefined
    if (this.pen) { this.pen = undefined; this.out.drop() }
  }

  /** The pen (or the mouse) lands. */
  private land(p: Press) {
    this.rest()
    this.taps = undefined
    if (p.kind === 'pen') {
      const v = this.view
      if (v && v.ids.length === 1) {
        if (p.t - v.t < UNDO) this.out.back()
        this.view = undefined
      }
      for (const t of this.touches.values()) {
        if (this.view?.ids.includes(t.id)) continue
        if (t.is === 'drag') {
          // a finger of the other hand, or the hand that now writes? the pen's own lies beside it and has not moved
          const own = dist(t.from, t.at) < START && dist(p.at, t.at) < NEAR && this.beside(t, p.at)
          this.out.drag(t.at, t.at, true)
          if (own) this.out.forget()
        }
        // where the palm lies, seen from the pen: learned, so left hands work too
        const d = dist(p.at, t.at)
        if (d > 30 && p.t - t.t < RECENT) {
          const s: XY = [this.side[0] * .8 + (t.at[0] - p.at[0]) / d * .2, this.side[1] * .8 + (t.at[1] - p.at[1]) / d * .2]
          const l = Math.hypot(...s) || 1
          this.side = [s[0] / l, s[1] / l]
        }
        t.is = 'palm'
      }
      this.last = p.t
    }
    this.pen = { id: p.id, kind: p.kind, at: p.at, from: p.at, t: p.t }
    this.out.start(p)
  }

  /** Whether a touch lies where the palm would. */
  private beside(t: Touch, q = this.pen!.at) {
    const d = dist(q, t.at) || 1
    return ((t.at[0] - q[0]) * this.side[0] + (t.at[1] - q[1]) * this.side[1]) / d > SIDE
  }

  private rest() { this.waiting?.(); this.waiting = undefined }

  private tapped(t: number) { return this.taps?.ok && t - this.taps.t < TAP ? this.taps.n : 0 }

  /** These fingers move the view from here on. */
  private look(ids: number[], t: number) {
    const ts = ids.map(i => this.touches.get(i)!).filter(Boolean), c = mean(ts.map(x => x.at))
    for (const x of ts) x.is = 'view'
    if (!this.view) this.out.glide(null)
    this.view = { ids: ts.map(x => x.id), t, c, d: this.spread(ts, c), zooms: false, angle: this.angle(ts), turns: false, slack: 0, trail: this.view?.trail ?? [] }
  }

  private angle(ts: Touch[]) { return ts.length < 2 ? 0 : Math.atan2(ts[1].at[1] - ts[0].at[1], ts[1].at[0] - ts[0].at[0]) }

  private spread(ts: Touch[], c: XY) { return ts.length < 2 ? 0 : 2 * ts.reduce((s, t) => s + dist(t.at, c), 0) / ts.length }

  private follow(t: number) {
    const v = this.view!, ts = v.ids.map(i => this.touches.get(i)!), c = mean(ts.map(x => x.at)), d = this.spread(ts, c)
    if (v.slack) {
      if (dist(c, v.c) < v.slack) return
      v.slack = 0; v.c = c; v.trail = []
    }
    if (ts.length > 1 && !v.zooms && Math.abs(d - v.d) > ZOOM) { v.zooms = true; v.d = d }
    const k = v.zooms && v.d > 1 ? d / v.d : 1
    if (v.zooms) v.d = d
    const angle = this.angle(ts), by = Math.atan2(Math.sin(angle - v.angle), Math.cos(angle - v.angle)), turns = v.turns
    if (this.twist && ts.length > 1 && Math.abs(by) > (v.zooms ? TWIST_ZOOMING : TWIST)) v.turns = true
    if (v.turns) v.angle = angle
    this.out.camera(v.c, c, k, turns ? by : 0)
    v.c = c
    v.trail.push([t, c])
    if (v.trail.length > 12) v.trail.shift()
  }

  /** How fast the view went when it was let go. */
  private speed(v: View, t: number): XY | null {
    const near = v.trail.filter(([u]) => t - u < 90)
    if (near.length < 2 || t - near.at(-1)![0] > 40) return null
    const [a, b] = [near[0], near.at(-1)!], dt = b[0] - a[0]
    return dt > 0 ? [(b[1][0] - a[1][0]) / dt, (b[1][1] - a[1][1]) / dt] : null
  }
}
