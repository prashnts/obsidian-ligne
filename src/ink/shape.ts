// What a stroke was meant to be: a line, legs at angles, a polygon, an ellipse, an arrow. Tuned on real
// strokes made with a Pencil on a drawing at 20 to 50 %: circles that are nearly triangles, boxes with one
// round corner, small hooks where the pen lands and lifts, arrows drawn with their head in one go.
//
// A stroke is resampled evenly and cut at its corners. What tells a polygon from a round thing is where it
// turns: at its corners, or all along. Legs then get the line that fits them best, legs that run nearly the
// same way or square to each other are made to, and corners are where those lines cross.
import { dist, type XY } from '../core/geom.ts'

const PI = Math.PI
const SMALL = 36                                   // px: anything smaller is writing
const LEVEL = 4 * PI / 180                         // legs this near level or upright are,
const LEVEL_BOX = 8 * PI / 180                     // and the sides of a box
const ALIKE = 7 * PI / 180                         // legs this near parallel or square to each other are
const MOST = 14                                    // corners, at most

export type Shape = { kind: 'line' | 'path' | 'polygon' | 'ellipse' | 'arrow', pts: XY[] }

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

/** How far p is from the segment a b. */
const off = (p: XY, a: XY, b: XY) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}
const offPath = (p: XY, path: readonly XY[]) => { let d = Infinity; for (let i = 1; i < path.length; i++) d = Math.min(d, off(p, path[i - 1], path[i])); return d }

/** Which points a path needs to stay within tol. */
function needed(p: readonly XY[], tol: number): number[] {
  const keep = new Set([0, p.length - 1]), todo: [number, number][] = [[0, p.length - 1]]
  for (let s; s = todo.pop();) {
    let far = tol, at = 0
    for (let i = s[0] + 1; i < s[1]; i++) { const d = off(p[i], p[s[0]], p[s[1]]); if (d > far) { far = d; at = i } }
    if (at) { keep.add(at); todo.push([s[0], at], [at, s[1]]) }
  }
  return [...keep].sort((a, b) => a - b)
}
/** The corners of a path: points it needs to stay within tol. */
export const corners = (p: readonly XY[], tol: number): XY[] => needed(p, tol).map(i => p[i])

const lengthOf = (p: readonly XY[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(p[i - 1], p[i]); return l }
/** n + 1 points at even distances along p. */
function evenly(p: readonly XY[], n: number): XY[] {
  const step = lengthOf(p) / n, out: XY[] = [p[0]]
  let left = step
  for (let i = 1, a = p[0]; i < p.length && out.length < n;) {
    const d = dist(a, p[i])
    if (d < left) { left -= d; a = p[i++]; continue }
    a = [a[0] + (p[i][0] - a[0]) * left / d, a[1] + (p[i][1] - a[1]) * left / d]
    out.push(a); left = step
  }
  out.push(p.at(-1)!)
  return out
}
/** An angle within half a turn, or a quarter. */
const within = (a: number, by = 2 * PI) => a - Math.round(a / by) * by
const way = (a: XY, b: XY) => Math.atan2(b[1] - a[1], b[0] - a[0])
const rms = (v: readonly number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length)
const extent = (p: readonly XY[]) => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) }

/** The line through points that fits them best: its middle and its direction. */
function through(p: readonly XY[]): { m: XY, a: number } {
  const n = p.length, m: XY = [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n]
  let xx = 0, xy = 0, yy = 0
  for (const [x, y] of p) { xx += (x - m[0]) ** 2; yy += (y - m[1]) ** 2; xy += (x - m[0]) * (y - m[1]) }
  const a = Math.atan2(2 * xy, xx - yy) / 2, b = way(p[0], p[n - 1])
  return { m, a: Math.cos(a - b) < 0 ? a + PI : a }
}
const cross = (m: XY, a: number, n: XY, b: number): XY | undefined => {
  const d = Math.sin(b - a)
  if (Math.abs(d) < .17) return
  const t = ((n[0] - m[0]) * Math.sin(b) - (n[1] - m[1]) * Math.cos(b)) / d
  return [m[0] + Math.cos(a) * t, m[1] + Math.sin(a) * t]
}

/** What a stroke was meant to be, undefined if it is none of it. px: a screen px in the scene. */
export function shaped(p: readonly XY[], px: number): Shape | undefined {
  if (p.length < 3) return
  const size = extent(p) / px, len = lengthOf(p) / px
  if (size < SMALL || len > 14 * size) return
  const at = p.map(([x, y]): XY => [x / px, y / px]), r = evenly(at, Math.min(400, Math.max(40, Math.round(len / 2.5))))
  const s = arrow(evenly(at, Math.min(1200, Math.round(len))), size) ?? closed(r, size, len) ?? open(unhooked(r, size), size)
  return s && { kind: s.kind, pts: s.pts.map(([x, y]) => [x * px, y * px]) }
}

/** Less the small hooks at its ends, where the pen landed or lifted on the move. */
function unhooked(r: XY[], size: number): XY[] {
  const short = Math.max(5, .065 * size)
  for (let side = 0; side < 2; side++) {
    for (let again = 0; again < 2; again++) {
      const at = needed(r, Math.max(2, .018 * size)), i = at[1]
      if (at.length < 3 || lengthOf(r.slice(0, i + 1)) > short || Math.abs(within(way(r[i], r[at[2]]) - way(r[0], r[i]))) < .6) break
      r = r.slice(i)
    }
    r = r.slice().reverse()
  }
  return r
}

/** A path cut at its corners into legs that are straight, or undefined. ring: its end is its start. */
function legs(r: readonly XY[], size: number, ring: boolean): { pts: XY[], miss: number } | undefined {
  let at = needed(r, Math.max(3.2, .045 * size))
  const reach = (i: number, j: number) => dist(r[i], r[j])
  // a round corner comes out as two: the short leg between goes, if the legs beside it meet near it
  for (let i = 1; i < at.length - 2; i++) {
    const [a, b, c, d] = [at[i - 1], at[i], at[i + 1], at[i + 2]], l = reach(b, c)
    if (l > .22 * size || l > .4 * Math.min(reach(a, b), reach(c, d))) continue
    const x = cross(r[a], way(r[a], r[b]), r[d], way(r[c], r[d]))
    const mid: XY = [(r[b][0] + r[c][0]) / 2, (r[b][1] + r[c][1]) / 2]
    if (x && dist(x, mid) < l) { at = [...at.slice(0, i), Math.round((b + c) / 2), ...at.slice(i + 2)]; i-- }
  }
  const n = at.length - 1
  if (n < 2 || n > MOST) return
  // it turns at its corners, not along its legs
  const w = (i: number) => Math.min(Math.round(r.length * .05), Math.floor((at[i + 1] - at[i]) * .3))
  let sharp = 0, soft = 0
  const fits: { m: XY, a: number, l: number }[] = []
  for (let i = 0; i < n; i++) {
    const g = w(i), a = at[i] + g, b = at[i + 1] - g, h = Math.max(1, Math.floor((b - a) / 3))
    if (b - a < 2) { fits.push({ m: [(r[at[i]][0] + r[at[i + 1]][0]) / 2, (r[at[i]][1] + r[at[i + 1]][1]) / 2], a: way(r[at[i]], r[at[i + 1]]), l: reach(at[i], at[i + 1]) }); continue }
    const l = reach(at[i], at[i + 1])
    // a wobble on a short leg is no bend
    soft += Math.abs(within(way(r[b - h], r[b]) - way(r[a], r[a + h]))) * Math.min(1, l / (.25 * size))
    fits.push({ ...through(r.slice(a, b + 1)), l })
  }
  for (let i = ring ? 0 : 1; i < n; i++) {
    const turn = Math.abs(within(fits[i].a - fits[(i + n - 1) % n].a))
    if (turn < .42) return
    sharp += turn
  }
  if (sharp < 2.2 * soft || fits.some(f => f.l < Math.max(6, .06 * size))) return
  tidy(fits, ring)
  const out: XY[] = []
  const foot = (p: XY, f: { m: XY, a: number }): XY => { const t = (p[0] - f.m[0]) * Math.cos(f.a) + (p[1] - f.m[1]) * Math.sin(f.a); return [f.m[0] + Math.cos(f.a) * t, f.m[1] + Math.sin(f.a) * t] }
  if (!ring) out.push(foot(r[0], fits[0]))
  for (let i = ring ? 0 : 1; i < n; i++) {
    const f = fits[(i + n - 1) % n], g = fits[i], c = r[at[i]], x = cross(f.m, f.a, g.m, g.a)
    out.push(x && dist(x, c) < .2 * size ? x : c)
  }
  out.push(ring ? [...out[0]] : foot(r.at(-1)!, fits[n - 1]))
  // and it is where it was drawn
  const far = r.map(q => offPath(q, out)), miss = rms(far)
  return far.sort((a, b) => a - b)[Math.floor(far.length * .95)] < Math.max(4.5, .065 * size) ? { pts: out, miss } : undefined
}

/** Directions that are nearly the same, or square, are made so; those nearly level or upright, level. */
function tidy(fits: { a: number, l: number }[], ring: boolean) {
  const box = ring && fits.length === 4 && fits.every((f, i) => Math.abs(within(f.a - fits[(i + 1) % 4].a - PI / 2, PI)) < .27)
  // a slanted box: opposite sides run the same way
  if (ring && fits.length === 4 && !box && [0, 1].every(i => Math.abs(within(fits[i + 2].a - fits[i].a, PI)) < .2)) for (const [f, g] of [[fits[0], fits[2]], [fits[1], fits[3]]]) {
    const d = within(g.a - f.a, PI), w = g.l / (f.l + g.l)
    f.a += d * w; g.a -= d * (1 - w)
  }
  const near = box ? .3 : ALIKE, by = PI / 2
  const groups: { t: number, w: number, of: typeof fits }[] = []
  // longest first: short legs follow the long ones
  for (const f of [...fits].sort((a, b) => b.l - a.l)) {
    const g = groups.find(g => Math.abs(within(f.a - g.t, by)) < near)
    if (g) { g.t += within(f.a - g.t, by) * f.l / (g.w + f.l); g.w += f.l; g.of.push(f) }
    else groups.push({ t: f.a, w: f.l, of: [f] })
  }
  for (const g of groups) {
    const t = Math.abs(within(g.t, by)) < (box ? LEVEL_BOX : LEVEL) ? g.t - within(g.t, by) : g.t
    for (const f of g.of) f.a = t + Math.round((f.a - t) / by) * by
  }
}

/** How often a stroke crosses itself: writing does, shapes do not. */
function crossings(r: readonly XY[]): number {
  const p = corners(r, 1), side = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  let n = 0
  for (let i = 1; i < p.length; i++) for (let j = i + 2; j < p.length; j++)
    if (side(p[i - 1], p[i], p[j - 1]) * side(p[i - 1], p[i], p[j]) < 0 && side(p[j - 1], p[j], p[i - 1]) * side(p[j - 1], p[j], p[i]) < 0) n++
  return n
}

function open(r: XY[], size: number): Shape | undefined {
  const a = r[0], b = r.at(-1)!, chord = dist(a, b), bow = Math.max(...r.map(q => off(q, a, b)))
  if (chord > .8 * size && bow < Math.max(3, .055 * chord) && lengthOf(r) < 1.08 * chord + 3) return { kind: 'line', pts: [a, level(a, b)] }
  const l = crossings(r) ? undefined : legs(r, size, false)
  return l && { kind: 'path', pts: l.pts }
}

function closed(r: XY[], size: number, len: number): Shape | undefined {
  const n = r.length - 1
  if (dist(r[0], r[n]) > Math.max(16, .24 * len) || len < 1.9 * size) return
  let ring = once(r, size)
  if (!ring) return
  ring = evenly([...ring, ring[0]], ring.length).slice(0, -1)
  const m = ring.length, c: XY = [ring.reduce((s, q) => s + q[0], 0) / m, ring.reduce((s, q) => s + q[1], 0) / m]
  // cut at the point farthest from the middle, a corner; then at the one between the longest legs
  let k = 0
  for (let i = 1; i < m; i++) if (dist(ring[i], c) > dist(ring[k], c)) k = i
  const from = (i: number) => [...ring.slice(i), ...ring.slice(0, i + 1)], at = needed(from(k), Math.max(3.2, .045 * size)), l0 = at.slice(1).map((j, i) => j - at[i])
  let best = 0
  l0.forEach((l, i) => { const q = (n: number) => Math.min(l0[n], l0[(n + l0.length - 1) % l0.length]); if (q(i) > q(best)) best = i })
  const turned = from((k + at[best]) % m), e = ellipse(ring, r), l = crossings(turned) ? undefined : legs(turned, size, true)
  // many short sides are a circle drawn with corners: they must fit far better to count
  const poly = l && l.pts.length > 3 && area(l.pts) > .03 * size * size ? l : undefined, sides = poly ? poly.pts.length - 1 : 0
  if (poly && (!e || poly.miss < (sides > 5 ? .25 : sides > 4 ? .45 : .85) * e.miss)) return { kind: 'polygon', pts: poly.pts }
  return e && { kind: 'ellipse', pts: e.pts }
}
const area = (p: readonly XY[]) => { let a = 0; for (let i = 1; i < p.length; i++) a += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]; return Math.abs(a) / 2 }

/** Once around: a stroke closed again before its end has ends that overlap or stick out. */
function once(r: XY[], size: number): XY[] | undefined {
  const n = r.length - 1, near = Math.max(10, .13 * size)
  let best: [number, number] | undefined, bd = Infinity
  // the longest loop whose ends are near each other, with little left over
  const most = Math.floor(n * .3)
  for (let i = 0; i <= most; i++) for (let j = n; j >= n - most; j--) {
    const d = dist(r[i], r[j]), cost = d + (i + n - j) / n * size * .35
    if (d < near && cost < bd) { bd = cost; best = [i, j] }
  }
  if (!best) return dist(r[0], r[n]) < .3 * size ? r.slice() : undefined
  const [i, j] = best, ring = r.slice(i, j + 1), path = [...ring, ring[0]]
  // what is left over runs along it, or it is something else
  return [...r.slice(0, i), ...r.slice(j + 1)].every(q => offPath(q, path) < near) ? ring : undefined
}

/** The ellipse with the area and the spread of a ring, if the stroke r is near it. */
function ellipse(ring: readonly XY[], r: readonly XY[]): { pts: XY[], miss: number } | undefined {
  let A = 0, cx = 0, cy = 0, xx = 0, yy = 0, xy = 0
  const o = ring[0], n = ring.length
  for (let i = 0; i < n; i++) {
    const [x, y] = [ring[i][0] - o[0], ring[i][1] - o[1]], q = ring[(i + 1) % n], [X, Y] = [q[0] - o[0], q[1] - o[1]], k = x * Y - X * y
    A += k / 2; cx += (x + X) * k / 6; cy += (y + Y) * k / 6
    xx += (x * x + x * X + X * X) * k / 12; yy += (y * y + y * Y + Y * Y) * k / 12; xy += (x * Y + 2 * x * y + 2 * X * Y + X * y) * k / 24
  }
  if (Math.abs(A) < 60) return
  cx /= A; cy /= A; xx = xx / A - cx * cx; yy = yy / A - cy * cy; xy = xy / A - cx * cy
  const d = Math.hypot((xx - yy) / 2, xy), mid = (xx + yy) / 2
  if (mid - d <= 0) return
  let a = 2 * Math.sqrt(mid + d), b = 2 * Math.sqrt(mid - d), t = Math.atan2(2 * xy, xx - yy) / 2
  if (b < 3) return
  // a cog or a flower is longer all around
  const h = ((a - b) / (a + b)) ** 2
  if (lengthOf([...ring, ring[0]]) > 1.13 * PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h)))) return
  if (a / b < 1.18) a = b = Math.sqrt(a * b)
  // nearly level or upright: it is
  const lie = Math.round(t / (PI / 2)) * PI / 2
  if (Math.abs(t - lie) < 12 * PI / 180) t = lie
  const c: XY = [cx + o[0], cy + o[1]], cos = Math.cos(t), sin = Math.sin(t)
  const local = (q: XY): XY => [((q[0] - c[0]) * cos + (q[1] - c[1]) * sin) / a, (-(q[0] - c[0]) * sin + (q[1] - c[1]) * cos) / b]
  // misses in px (about), against its size: a flat one may miss more of its short radius
  const far = r.map(q => { const l = local(q), h = Math.hypot(...l); return Math.abs(h - 1) * Math.hypot(l[0] * a, l[1] * b) / (h || 1) }), miss = rms(far)
  if (far.sort((x, y) => x - y)[Math.floor(far.length * .85)] > .13 * Math.sqrt(a * b) + 1.5) return
  const l = local(r[0]), from = Math.atan2(l[1], l[0])
  // the way round it was drawn
  const s = Math.sign(A)
  return { miss, pts: Array.from({ length: 73 }, (_, i): XY => {
    const u = from + s * i * PI / 36, x = Math.cos(u) * a, y = Math.sin(u) * b
    return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]
  }) }
}

/** An arrow drawn in one go: a shaft, and from its tip a short way back on one side, to the tip, and back on the
 *  other. r: finely sampled. */
function arrow(r: readonly XY[], size: number): Shape | undefined {
  const at = needed(r, Math.max(1.2, .008 * size)), n = at.length - 1
  for (let k = 1; k < n; k++) {
    const i = at[k], tip = r[i], shaft = i / r.length * lengthOf(r), head = r.slice(i), far = head.map(q => dist(q, tip)), wide = Math.max(...far)
    // from the tip on all stays near it
    if (wide < 3 || wide > .34 * shaft || wide > 60) continue
    const a = way(r[Math.max(0, i - Math.max(4, Math.round(.08 * i)))], tip), cos = Math.cos(a), sin = Math.sin(a)
    const local = head.map((q): XY => [(q[0] - tip[0]) * cos + (q[1] - tip[1]) * sin, (q[1] - tip[1]) * cos - (q[0] - tip[0]) * sin])
    if (Math.max(...local.map(q => q[0])) > .6 * wide) continue
    // back, near the tip again, back once more: on the other side
    const b1 = far.findIndex((d, j) => d > .45 * wide && (far[j + 1] ?? 0) < d)
    if (b1 < 0) continue
    let t2 = b1
    for (let j = b1; j < far.length; j++) if (far[j] < far[t2]) t2 = j
    const [one, two] = [local.slice(0, t2 + 1), local.slice(t2)].map(l => l.reduce((m, q) => Math.hypot(...q) > Math.hypot(...m) ? q : m))
    if (far[t2] > .6 * wide || Math.hypot(...two) < .3 * wide || one[0] > .1 * wide || two[0] > .35 * wide || one[1] * two[1] >= 0) continue
    const stem = unhooked(r.slice(0, i + 1), size), s0 = stem[0], chord = dist(s0, tip), bow = Math.max(...stem.map(q => off(q, s0, tip)))
    if (crossings(stem) || lengthOf(stem) > 2.5 * chord) continue
    const straight = bow < Math.max(3, .06 * chord), end = straight ? level(s0, tip) : tip
    const to = straight ? way(s0, end) : a, l = Math.min(22, Math.max(8, wide, .05 * shaft))
    const barb = (w: number): XY => [end[0] - Math.cos(to + w) * l, end[1] - Math.sin(to + w) * l]
    return { kind: 'arrow', pts: [...straight ? [s0] : stem.slice(0, -1), end, barb(.45), end, barb(-.45)] }
  }
}
