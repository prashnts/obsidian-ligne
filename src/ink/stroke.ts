// Ink as Excalidraw draws it, so that a drawing looks the same with and without this plugin.
// Excalidraw has two ways: `constant` strokes, one width along a lightly smoothed line (since late
// 2026), and strokes that follow the pressure, drawn by perfect-freehand. The outline below follows
// perfect-freehand 1.2 (MIT, © Steve Ruiz) step by step, for the options Excalidraw gives it;
// stroke.test.ts compares the two.
import type { XY } from '../core/geom.ts'

/** The parts of a freedraw element that shape its ink. */
export interface Ink {
  points: readonly XY[]
  pressures?: readonly number[]
  simulatePressure?: boolean
  strokeWidth: number
  strokeOptions?: { variability?: 'constant' | 'variable', streamline?: number }
}

/** Lines that stay this many screen px wide at any zoom, as a wire pen's do. Excalidraw alone draws
 *  them as they were when they were made. */
export const pxOf = (e: any): number | undefined => e.customData?.ink?.px
/** Width of a constant stroke, in strokeWidths. */
export const WIRE = 2.8
/** The pressure at which a pressure stroke is as wide as a constant one: an Excalidraw that does not
 *  know constant strokes yet draws them the same. */
export const FLAT = .0228
/** Radius of a pressure stroke, in strokeWidths, at pressure p (0 .. 1). */
const radius = (p: number) => 4.25 * Math.sin((.5 - .6 * (.5 - p)) * Math.PI / 2)
/** Widths a pressure stroke can have, in strokeWidths. */
export const SPAN: [number, number] = [2 * radius(0), 2 * radius(1)]
export const widthAt = (p: number) => 2 * radius(p)
/** The pressure that draws `w` strokeWidths wide (within SPAN). */
export const pressureFor = (w: number) =>
  .5 - (.5 - Math.asin(Math.min(SPAN[1], Math.max(SPAN[0], w)) / 8.5) * 2 / Math.PI) / .6

/** One width all along? Constant ink, or the same light pressure everywhere (as saved for older
 *  Excalidraws): drawn as a line, without the quirks of an outline. */
export const isWire = (e: Ink) => e.strokeOptions?.variability === 'constant'
  || !e.simulatePressure && !!e.pressures?.length && e.pressures.every(p => p === FLAT)

/** Its widest width, in scene units. */
export function widest(e: Ink): number {
  if (isWire(e)) return WIRE * e.strokeWidth
  if (e.simulatePressure || !e.pressures?.length) return SPAN[1] * e.strokeWidth
  let p = 0
  for (const q of e.pressures) if (q > p) p = q
  return widthAt(Math.min(1, p)) * e.strokeWidth
}

/** Every point pulled part of the way from the last one (t = 1: not at all). */
export function smooth(pts: readonly XY[], t: number, last = false): XY[] {
  if (!pts.length) return []
  let [x, y] = pts[0]
  const out: XY[] = [[x, y]]
  for (let i = 1; i < pts.length; i++) {
    const k = last && i === pts.length - 1 ? 1 : t, nx = x + (pts[i][0] - x) * k, ny = y + (pts[i][1] - y) * k
    if (nx === x && ny === y) continue
    out.push([x = nx, y = ny])
  }
  return out
}

/** The line a constant stroke is drawn along. */
export const lineOf = (e: Ink) => smooth(e.points, e.strokeOptions ? 1 - (e.strokeOptions.streamline ?? .2) : .575, true)

/** What Path2D and a canvas have in common. */
export interface Pen {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void
  closePath(): void
}

/** Draws the line through pts, less (ox, oy), rounded between them. For a view where `skip` is about a
 *  pixel: points closer than that to the last one are left out, and short legs stay straight. */
export function traceLine(c: Pen, pts: readonly XY[], ox = 0, oy = 0, skip = 0) {
  const n = pts.length
  if (!n) return
  let x = pts[0][0] - ox, y = pts[0][1] - oy, on = false, long = false
  c.moveTo(x, y)
  const s2 = skip * skip, l2 = s2 * 9
  for (let i = 1; i < n; i++) {
    const nx = pts[i][0] - ox, ny = pts[i][1] - oy, d2 = (nx - x) ** 2 + (ny - y) ** 2, last = i === n - 1
    if (d2 < s2 && !last) continue
    const ex = last ? nx : (x + nx) / 2, ey = last ? ny : (y + ny) / 2
    if (on && (long || d2 > l2)) c.quadraticCurveTo(x, y, ex, ey)
    else { if (on && last) c.lineTo(x, y); c.lineTo(ex, ey) }
    long = d2 > l2; on = true; x = nx; y = ny
  }
  if (!on) c.lineTo(x, y)                          // a single point: round caps make it a dot
}

/** Draws the closed shape through pts as Excalidraw does, rounded between the points. */
export function traceShape(c: Pen, pts: readonly XY[], ox = 0, oy = 0) {
  const n = pts.length
  if (!n) return
  const x0 = pts[0][0] - ox, y0 = pts[0][1] - oy
  c.moveTo(x0, y0)
  for (let i = 0; i < n; i++) {
    const x = pts[i][0] - ox, y = pts[i][1] - oy, q = pts[(i + 1) % n]
    c.quadraticCurveTo(x, y, (x + q[0] - ox) / 2, (y + q[1] - oy) / 2)
  }
  c.lineTo(x0, y0)
  c.closePath()
}

const TURN = Math.PI + .0001
const RATE = .275

/** The outline of a pressure stroke. */
export function outline(e: Ink): XY[] {
  const size = e.strokeWidth * 4.25, sim = !!e.simulatePressure, press = e.pressures ?? []
  const lag = .15 + (1 - (e.strokeOptions?.streamline ?? .5)) * .85
  let src: number[][] = e.points.map((p, i) => [p[0], p[1], sim ? NaN : press[i] ?? NaN])
  if (!src.length) return []
  if (src.length === 2) {
    // a dash: points in between, which lose the pressure (so two points make a fatter stroke than three)
    const [a, b] = src
    src = [a]
    for (let i = 1; i < 5; i++) src.push([a[0] + (b[0] - a[0]) * i / 4, a[1] + (b[1] - a[1]) * i / 4, NaN])
  }
  if (src.length === 1) src.push([src[0][0] + 1, src[0][1] + 1, src[0][2]])

  // smoothed points: x, y, pressure, unit vector back, distance, length so far
  const X = [src[0][0]], Y = [src[0][1]], P = [src[0][2] >= 0 ? src[0][2] : .25], VX = [1], VY = [1], D = [0], RUN = [0]
  let far = false, run = 0
  const max = src.length - 1
  for (let i = 1; i <= max; i++) {
    const k = X.length - 1, t = i === max ? 1 : lag
    const x = X[k] + (src[i][0] - X[k]) * t, y = Y[k] + (src[i][1] - Y[k]) * t
    if (x === X[k] && y === Y[k]) continue
    const d = Math.hypot(y - Y[k], x - X[k])
    run += d
    if (i < max && !far) {
      if (run < size) continue
      far = true
    }
    X.push(x); Y.push(y); P.push(src[i][2] >= 0 ? src[i][2] : .5)
    VX.push((X[k] - x) / d); VY.push((Y[k] - y) / d); D.push(d); RUN.push(run)
  }
  const n = X.length, total = RUN[n - 1]
  VX[0] = VX[1] ?? 0; VY[0] = VY[1] ?? 0

  const L: XY[] = [], R: XY[] = [], min2 = (size * .5) ** 2, sw = e.strokeWidth
  const feel = (last: number, d: number) => {
    const s = Math.min(1, d / size), r = Math.min(1, 1 - s)
    return Math.min(1, last + (r - last) * (s * RATE))
  }
  let was = P[0]
  for (let i = 0; i < Math.min(10, n); i++) was = (was + (sim ? feel(was, D[i]) : P[i])) / 2
  let r = radius(P[n - 1]) * sw, px = VX[0], py = VY[0], lx = X[0], ly = Y[0], rx = lx, ry = ly, corner = false
  let r0: number | undefined
  const turn = (x: number, y: number, cx: number, cy: number, a: number): XY => {
    const s = Math.sin(a), c = Math.cos(a), dx = x - cx, dy = y - cy
    return [dx * c - dy * s + cx, dx * s + dy * c + cy]
  }
  for (let i = 0; i < n; i++) {
    if (i < n - 1 && total - RUN[i] < 3) continue
    const x = X[i], y = Y[i], vx = VX[i], vy = VY[i], p = sim ? feel(was, D[i]) : P[i]
    r = Math.max(.01, radius(p) * sw)
    r0 ??= r
    const nx = i < n - 1 ? VX[i + 1] : vx, ny = i < n - 1 ? VY[i + 1] : vy
    const next = i < n - 1 ? vx * nx + vy * ny : 1, prev = vx * px + vy * py
    const here = prev < 0 && !corner, ahead = next < 0
    if (here || ahead) {
      // a sharp corner: round caps
      const ox = py * r, oy = -px * r
      let a: XY = [x, y], b = a
      for (let s = 1 / 13, t = 0; t <= 1; t += s) {
        L.push(a = turn(x - ox, y - oy, x, y, TURN * t))
        R.push(b = turn(x + ox, y + oy, x, y, TURN * -t))
      }
      lx = a[0]; ly = a[1]; rx = b[0]; ry = b[1]
      if (ahead) corner = true
      continue
    }
    corner = false
    if (i === n - 1) {
      L.push([x - vy * r, y + vx * r]); R.push([x + vy * r, y - vx * r])
      continue
    }
    const mx = nx + (vx - nx) * next, my = ny + (vy - ny) * next, ox = my * r, oy = -mx * r
    if (i <= 1 || (x - ox - lx) ** 2 + (y - oy - ly) ** 2 > min2) L.push([lx = x - ox, ly = y - oy])
    if (i <= 1 || (x + ox - rx) ** 2 + (y + oy - ry) ** 2 > min2) R.push([rx = x + ox, ry = y + oy])
    was = p; px = vx; py = vy
  }

  const caps: XY[] = [], end: XY[] = []
  if (n === 1) {
    // a dot
    const d = (r0 ?? r) * Math.SQRT1_2, sx = X[0] + d, sy = Y[0] - d
    for (let s = 1 / 13, t = s; t <= 1; t += s) caps.push(turn(sx, sy, X[0], Y[0], TURN * 2 * t))
    return caps
  }
  for (let s = 1 / 13, t = s; t <= 1; t += s) caps.push(turn(R[0][0], R[0][1], X[0], Y[0], TURN * t))
  const ex = X[n - 1], ey = Y[n - 1], sx = ex - VY[n - 1] * r, sy = ey + VX[n - 1] * r
  for (let s = 1 / 29, t = s; t < 1; t += s) end.push(turn(sx, sy, ex, ey, TURN * 3 * t))
  return [...L, ...end, ...R.reverse(), ...caps]
}
