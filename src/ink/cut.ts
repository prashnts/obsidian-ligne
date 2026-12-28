// What the eraser takes out of a stroke, and what a point or a lasso hits.
import { dist, type XY } from '../core/geom.ts'

/** Distance from p to the segment a – b. */
export function away(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}
const mix = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** The part of p – q within r of the segment a – b, as [from, to] in 0 .. 1 (that zone is convex, so
 *  there is one part at most). */
export function within(p: XY, q: XY, a: XY, b: XY, r: number): [number, number] | undefined {
  const d = (t: number) => away(mix(p, q, t), a, b)
  // the closest point: the distance to a convex zone has one valley along a line
  let lo = 0, hi = 1
  for (let i = 0; i < 40; i++) { const u = lo + (hi - lo) / 3, v = hi - (hi - lo) / 3; d(u) < d(v) ? hi = v : lo = u }
  const m = [0, 1, (lo + hi) / 2].reduce((x, t) => d(t) < d(x) ? t : x, 0)
  if (d(m) >= r) return
  const edge = (inn: number, out: number) => {
    if (d(out) < r) return out
    for (let i = 0; i < 30; i++) { const t = (inn + out) / 2; d(t) < r ? inn = t : out = t }
    return inn
  }
  return [edge(m, 0), edge(m, 1)]
}

/** A stroke with what lies within r of the segment a – b taken out: the pieces left, each with a value
 *  per point carried along (`v`: pressures); undefined if nothing is touched. */
export function cut(pts: readonly XY[], a: XY, b: XY, r: number, v: readonly number[] = []): { pts: XY[], v: number[] }[] | undefined {
  if (pts.length === 1) return away(pts[0], a, b) < r ? [] : undefined
  const out: { pts: XY[], v: number[] }[] = []
  let cur: { pts: XY[], v: number[] } | undefined = { pts: [pts[0]], v: v.length ? [v[0]] : [] }, hit = false
  const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r, y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r
  const push = (p: XY, i: number) => { cur!.pts.push(p); if (v.length) cur!.v.push(v[i]) }
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i]
    const far = p[0] < x0 && q[0] < x0 || p[0] > x1 && q[0] > x1 || p[1] < y0 && q[1] < y0 || p[1] > y1 && q[1] > y1
    const w = far ? undefined : within(p, q, a, b, r)
    if (!w) { cur ??= { pts: [p], v: v.length ? [v[i - 1]] : [] }; push(q, i); continue }
    hit = true
    if (w[0] > 0) { cur ??= { pts: [p], v: v.length ? [v[i - 1]] : [] }; push(mix(p, q, w[0]), i) }
    if (cur && (cur.pts.length > 1)) out.push(cur)
    cur = w[1] < 1 ? { pts: [mix(p, q, w[1]), q], v: v.length ? [v[i], v[i]] : [] } : undefined
  }
  if (!hit) return
  if (cur && cur.pts.length > 1) out.push(cur)
  return out
}

export const length = (p: readonly XY[]) => p.reduce((s, q, i) => i ? s + dist(p[i - 1], q) : 0, 0)

/** Distance from p to a path. */
export function to(p: XY, path: readonly XY[]): number {
  if (path.length === 1) return dist(p, path[0])
  let d = Infinity
  for (let i = 1; i < path.length; i++) d = Math.min(d, away(p, path[i - 1], path[i]))
  return d
}

/** Whether p is inside a polygon. */
export function inside(p: XY, poly: readonly XY[]): boolean {
  let on = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j]
    if ((ay > p[1]) !== (by > p[1]) && p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax) on = !on
  }
  return on
}
