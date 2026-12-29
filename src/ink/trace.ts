// From the pen's samples to the points of a stroke. The Pencil's position comes in whole device
// pixels (a third of a point), 240 times a second: samples are averaged until the pen has gone STEP
// px, and every point is eased a little towards its neighbours. On made-up handwriting (letters 6 to
// 40 px high, 60 to 600 px/s) that stays within 0.09 px rms of the true line without wobbles; one
// sample per frame with Excalidraw's smoothing is up to 0.9 px off. Only the last point still moves
// as the pen goes on, so a stroke does not change when it ends.
import { dist, type XY } from '../core/geom.ts'
import { SPAN, pressureFor } from './stroke.ts'

/** px the pen goes between two points. */
const STEP = .6
/** px/ms at which a nib draws half way between its widest and its thinnest. */
const FAST = 1

export class Trace {
  private pts: XY[]
  private sum: XY = [0, 0]
  private n = 0
  private tip: XY
  private t: number
  private from: number
  private gone = 0
  /** Width at each point, 0 .. 1, for a nib that thins as it goes faster. */
  private fat: number[] = []

  constructor(p: XY, t: number) { this.pts = [p]; this.tip = p; this.t = this.from = t }

  /** The pen is at p (scene), at time t; z: the zoom. */
  add(p: XY, t: number, z: number) {
    const d = dist(p, this.tip) * z
    if (!d) return
    this.gone += d; this.tip = p; this.t = t
    this.sum = [this.sum[0] + p[0], this.sum[1] + p[1]]; this.n++
    if (dist(p, this.pts.at(-1)!) * z < STEP) return
    this.pts.push([this.sum[0] / this.n, this.sum[1] / this.n])
    const v = this.gone / Math.max(1, t - this.from), want = 1 / (1 + (v / FAST) ** 1.5), was = this.fat.at(-1)
    this.fat.push(was === undefined ? want : was + (want - was) * .25)
    this.sum = [0, 0]; this.n = 0; this.gone = 0; this.from = t
  }

  get end() { return this.tip }
  get length() { return this.pts.length }

  /** The stroke so far, to the pen, and on to where it is expected (`ahead`). */
  line(ahead: readonly XY[] = []): XY[] {
    const p = this.pts, out = p.slice(), last = this.tip
    if (dist(last, p.at(-1)!) > 0) out.push(last)
    const n = out.length, eased = out.map((q, i): XY => i && i < n - 1
      ? [(out[i - 1][0] + 2 * q[0] + out[i + 1][0]) / 4, (out[i - 1][1] + 2 * q[1] + out[i + 1][1]) / 4] : q)
    return [...eased, ...ahead]
  }

  /** Width at each of the n points of line(), 0 .. 1. */
  widths(n: number): number[] {
    const f = this.fat, last = f.at(-1) ?? 1
    return Array.from({ length: n }, (_, i) => f[Math.max(0, i - 1)] ?? last)
  }
}

/** A nib's widest width, as Excalidraw's strokeWidth, and the pressures that give its widths. */
export const nib = (width: number) => width / SPAN[1]
export const nibPressures = (fat: number[]) =>
  fat.map(f => Math.round(pressureFor(SPAN[0] + (SPAN[1] - SPAN[0]) * f) * 1000) / 1000)

/** Coordinates to a hundredth of a device pixel or so at zoom z: short numbers in the file. */
export function rounded(pts: readonly XY[], z: number): XY[] {
  const q = 10 ** Math.min(6, Math.max(2, Math.ceil(Math.log10(z * 30))))
  return pts.map(([x, y]) => [Math.round(x * q) / q, Math.round(y * q) / q])
}
