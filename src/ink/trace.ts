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

const PI = Math.PI
/** The point turned onto a near direction (multiples of `by`, within `tol`) seen from a. */
export function level(a: XY, p: XY, tol = 3 * PI / 180, by = PI / 4): XY {
  const d = dist(a, p), at = Math.atan2(p[1] - a[1], p[0] - a[0]), to = Math.round(at / by) * by
  return Math.abs(at - to) < tol ? [a[0] + Math.cos(to) * d, a[1] + Math.sin(to) * d] : p
}

/** Points along the legs of a path, at most `step` apart. */
export function dense(path: readonly XY[], step: number): XY[] {
  const out: XY[] = [path[0]]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.min(400, Math.max(1, Math.ceil(dist(a, b) / step)))
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])
  }
  return out
}

const off = (p: XY, a: XY, b: XY) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}

/** The corners of a path: points it needs to stay within tol. */
export function corners(p: readonly XY[], tol: number): XY[] {
  const keep = new Set([0, p.length - 1]), todo: [number, number][] = [[0, p.length - 1]]
  for (let s; s = todo.pop();) {
    let far = tol, at = 0
    for (let i = s[0] + 1; i < s[1]; i++) { const d = off(p[i], p[s[0]], p[s[1]]); if (d > far) { far = d; at = i } }
    if (at) { keep.add(at); todo.push([s[0], at], [at, s[1]]) }
  }
  return [...keep].sort((a, b) => a - b).map(i => p[i])
}

export type Shape = { kind: 'line' | 'path' | 'polygon' | 'ellipse', pts: XY[] }

/** What a stroke was meant to be, if the pen rests at its end: a straight line, legs with corners, a
 *  closed polygon (boxes squared up), an ellipse; undefined if it is none. px: a screen px in the scene. */
export function shaped(p: readonly XY[], px: number): Shape | undefined {
  const n = p.length
  if (n < 3) return
  let len = 0
  for (let i = 1; i < n; i++) len += dist(p[i - 1], p[i])
  if (len < 16 * px) return
  const a = p[0], b = p[n - 1], xs = p.map(q => q[0]), ys = p.map(q => q[1])
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const chord = dist(a, b), bow = Math.max(...p.map(q => off(q, a, b)))
  if (bow < Math.max(3 * px, .05 * chord) && len < 1.15 * chord) return { kind: 'line', pts: [a, level(a, b)] }
  if (chord < Math.max(18 * px, .16 * len)) {
    // closed: the corners, seen from the point farthest from the middle, so that one of them is a corner
    const c: XY = [xs.reduce((s, v) => s + v, 0) / n, ys.reduce((s, v) => s + v, 0) / n]
    let k = 0
    for (let i = 1; i < n; i++) if (dist(p[i], c) > dist(p[k], c)) k = i
    const ring = [...p.slice(k), ...p.slice(1, k + 1)], q = corners(ring, .09 * size).slice(0, -1)
    const round = circle(p)
    const legs = Math.max(...ring.map(r => Math.min(...q.map((_, i) => off(r, q[i], q[(i + 1) % q.length])))))
    if (round && round.off < .09 && (round.off * 1.2 < legs / size * 2 || q.length > 5)) return { kind: 'ellipse', pts: round.pts }
    if (q.length >= 3 && q.length <= 6) return { kind: 'polygon', pts: squared(q) }
    return
  }
  const q = corners(p, Math.max(4 * px, .05 * size))
  if (q.length < 3 || q.length > 8) return
  // legs must be straight, corners real ones
  const legs = Math.max(...p.map(r => Math.min(...q.slice(1).map((_, i) => off(r, q[i], q[i + 1])))))
  const turns = q.slice(1, -1).every((m, i) => {
    const u = Math.atan2(m[1] - q[i][1], m[0] - q[i][0]), v = Math.atan2(q[i + 2][1] - m[1], q[i + 2][0] - m[0])
    return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) > .6
  })
  if (legs > Math.max(3 * px, .035 * size) || !turns) return
  const out: XY[] = [q[0]]
  for (const m of q.slice(1)) out.push(level(out.at(-1)!, m, 8 * PI / 180))
  return { kind: 'path', pts: out }
}

/** The ellipse through a closed stroke, level or upright, if it is near one; off: the worst miss, in radii. */
function circle(p: readonly XY[]) {
  const n = p.length, xs = p.map(q => q[0]), ys = p.map(q => q[1])
  const c: XY = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2]
  let rx = (Math.max(...xs) - Math.min(...xs)) / 2, ry = (Math.max(...ys) - Math.min(...ys)) / 2
  if (!rx || !ry) return
  const miss = p.map(q => Math.abs(Math.hypot((q[0] - c[0]) / rx, (q[1] - c[1]) / ry) - 1)).sort((a, b) => a - b)
  if (Math.abs(rx - ry) < .12 * Math.max(rx, ry)) rx = ry = (rx + ry) / 2
  const from = Math.atan2((p[0][1] - c[1]) / ry, (p[0][0] - c[0]) / rx)
  const pts = Array.from({ length: 73 }, (_, i): XY => {
    const t = from + i * PI / 36
    return [c[0] + rx * Math.cos(t), c[1] + ry * Math.sin(t)]
  })
  return { pts, off: miss[Math.floor(n * .92)] }
}

/** A polygon closed; four near right corners make a rectangle, level if it nearly is. */
function squared(q: XY[]): XY[] {
  if (q.length !== 4) return [...q, q[0]]
  const e = q.map((a, i): XY => [q[(i + 1) % 4][0] - a[0], q[(i + 1) % 4][1] - a[1]])
  const right = e.every((u, i) => {
    const v = e[(i + 1) % 4]
    return Math.abs(u[0] * v[0] + u[1] * v[1]) < .3 * Math.hypot(...u) * Math.hypot(...v)
  })
  if (!right) return [...q, q[0]]
  // the direction of its sides, each turned by its quarter
  let sx = 0, sy = 0
  for (const u of e) { const t = 4 * Math.atan2(u[1], u[0]), l = Math.hypot(...u); sx += Math.cos(t) * l; sy += Math.sin(t) * l }
  let t = Math.atan2(sy, sx) / 4
  if (Math.abs(t) < 8 * PI / 180) t = 0
  const c = Math.cos(t), s = Math.sin(t), m: XY = [q.reduce((v, p) => v + p[0], 0) / 4, q.reduce((v, p) => v + p[1], 0) / 4]
  const loc = q.map((p): XY => [(p[0] - m[0]) * c + (p[1] - m[1]) * s, -(p[0] - m[0]) * s + (p[1] - m[1]) * c])
  const w = loc.reduce((v, p) => v + Math.abs(p[0]), 0) / 4, h = loc.reduce((v, p) => v + Math.abs(p[1]), 0) / 4
  const out = loc.map((p): XY => { const x = Math.sign(p[0]) * w, y = Math.sign(p[1]) * h; return [m[0] + x * c - y * s, m[1] + x * s + y * c] })
  return [...out, out[0]]
}
