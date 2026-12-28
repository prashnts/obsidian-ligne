// Pictures: crop, grey, levels, and taking a plain background out. The crop is Excalidraw's own; the
// others make a new picture and keep what was done beside it, so that it can be changed again.
import type { XY } from '../core/geom.ts'
import { turn } from './marks.ts'
import type { Box } from './view.ts'

/** What was done to the picture `from`. */
export interface Edit { from: string, grey: boolean, black: number, white: number, cut?: { reach: number, at: XY[] } }
export const plain = (from: string): Edit => ({ from, grey: false, black: 0, white: 1 })
export const editOf = (e: any): Edit => e.customData?.ink?.from ? { ...plain(''), ...e.customData.ink } : plain(e.fileId)
export const untouched = (o: Edit) => !o.grey && !o.cut && o.black <= 0 && o.white >= 1

/** Grey, and the tones between black and white spread over the whole range. */
export function tones(d: Uint8ClampedArray, o: Pick<Edit, 'grey' | 'black' | 'white'>) {
  const lo = o.black * 255, k = 255 / Math.max(1, o.white * 255 - lo), map = Uint8ClampedArray.from({ length: 256 }, (_, v) => (v - lo) * k)
  for (let i = 0; i < d.length; i += 4) {
    if (o.grey) d[i] = d[i + 1] = d[i + 2] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114
    d[i] = map[d[i]]; d[i + 1] = map[d[i + 1]]; d[i + 2] = map[d[i + 2]]
  }
}

/** Takes the background out: what can be reached from the picture's edge, and from the points `at`
 *  (0 .. 1), over colours like the one it starts on. reach: how unlike they may be, 0 .. 1.
 *  Returns how much of the picture went. */
export function cutout(d: Uint8ClampedArray, w: number, h: number, reach: number, at: readonly XY[] = []): number {
  const far = 12 + reach * 150, step = 5 + reach * 40, from = new Int32Array(w * h).fill(-1), list = new Int32Array(w * h)
  let n = 0
  const off = (i: number, r: number, g: number, b: number) => Math.hypot(d[4 * i] - r, d[4 * i + 1] - g, d[4 * i + 2] - b)
  const refs: [number, number, number][] = [], start = (i: number, k: number) => { if (from[i] < 0) { from[i] = k; list[n++] = i } }
  // the colour most of the edge has: its median
  const rim: number[] = []
  for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) rim.push(y * w, y * w + w - 1)
  const seenAt = rim.filter(i => d[4 * i + 3] > 8), med = (c: number) => seenAt.map(i => d[4 * i + c]).sort((a, b) => a - b)[seenAt.length >> 1] ?? 0
  refs.push([med(0), med(1), med(2)])
  for (const i of rim) if (d[4 * i + 3] <= 8 || off(i, ...refs[0]) < far) start(i, 0)
  for (const [u, v] of at) {
    const i = Math.min(h - 1, Math.max(0, v * h | 0)) * w + Math.min(w - 1, Math.max(0, u * w | 0))
    refs.push([d[4 * i], d[4 * i + 1], d[4 * i + 2]]); start(i, refs.length - 1)
  }
  for (let q = 0; q < n; q++) {
    const i = list[q], k = from[i], x = i % w, r = refs[k], a = 4 * i, clear = d[a + 3] <= 8
    const next = (j: number) => {
      if (from[j] >= 0) return
      if (d[4 * j + 3] > 8 && (off(j, ...r) > far || !clear && off(j, d[a], d[a + 1], d[a + 2]) > step)) return
      from[j] = k; list[n++] = j
    }
    if (x) next(i - 1)
    if (x < w - 1) next(i + 1)
    if (i >= w) next(i - w)
    if (i < w * (h - 1)) next(i + w)
  }
  // the seam: a pixel there is a mix of both sides, so it goes in part and loses the background's tint
  const seam: [number, number, number][] = []
  for (let i = 0; i < w * h; i++) {
    if (from[i] >= 0) continue
    const x = i % w
    let k = -1
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < w * h ? i + w : -1]) if (j >= 0 && from[j] >= 0) k = from[j]
    if (k >= 0) seam.push([i, k, Math.min(1, Math.max(.15, off(i, ...refs[k]) / (far * 1.6)))])
  }
  for (const [i, k, a] of seam) {
    if (a >= 1) continue
    for (let c = 0; c < 3; c++) d[4 * i + c] = (d[4 * i + c] - (1 - a) * refs[k][c]) / a
    d[4 * i + 3] *= a
  }
  for (let q = 0; q < n; q++) d[4 * list[q] + 3] = 0
  return n / (w * h)
}

/** Whether any of it lets the paper through. */
export function seeThrough(d: Uint8ClampedArray): boolean {
  for (let i = 3; i < d.length; i += 28) if (d[i] < 250) return true
  return false
}

/** A picture being cropped, in its own upright frame around c: all of it, and what stays. */
export interface Crop { c: XY, a: number, full: Box, keep: Box }

export function cropOf(e: any): Crop {
  const w = e.width, h = e.height, k = e.crop, keep: Box = [-w / 2, -h / 2, w / 2, h / 2], c: XY = [e.x + w / 2, e.y + h / 2], a = e.angle || 0
  if (!k) return { c, a, full: [...keep], keep }
  const W = w * k.naturalWidth / k.width, H = h * k.naturalHeight / k.height, [fx, fy] = e.scale ?? [1, 1]
  const l = (fx < 0 ? k.naturalWidth - k.x - k.width : k.x) / k.naturalWidth * W, t = (fy < 0 ? k.naturalHeight - k.y - k.height : k.y) / k.naturalHeight * H
  return { c, a, full: [keep[0] - l, keep[1] - t, keep[0] - l + W, keep[1] - t + H], keep }
}

/** The element cropped to what stays; what is left does not move. natural: the picture's size, px. */
export function cropped(e: any, { c, a, full, keep }: Crop, natural: XY): any {
  const W = full[2] - full[0], H = full[3] - full[1], w = keep[2] - keep[0], h = keep[3] - keep[1], [fx, fy] = e.scale ?? [1, 1]
  const [m] = turn([[(keep[0] + keep[2]) / 2, (keep[1] + keep[3]) / 2]], [0, 0], a), x = c[0] + m[0] - w / 2, y = c[1] + m[1] - h / 2
  const l = fx < 0 ? full[2] - keep[2] : keep[0] - full[0], t = fy < 0 ? full[3] - keep[3] : keep[1] - full[1]
  const all = w > W * .999 && h > H * .999
  return { x, y, width: w, height: h, crop: all ? null : { x: l / W * natural[0], y: t / H * natural[1], width: w / W * natural[0], height: h / H * natural[1],
    naturalWidth: natural[0], naturalHeight: natural[1] } }
}

/** The crop with a side or corner pulled to p (its own frame), never outside the picture. how: which
 *  sides move, as [x, y] of -1, 0, 1; [0, 0] moves the window. */
export function pulled(k: Crop, how: XY, p: XY, was: XY, least: number): Crop {
  const [x, y, X, Y] = k.keep, f = k.full, in_ = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
  if (!how[0] && !how[1]) {
    const dx = in_(p[0] - was[0], f[0] - x, f[2] - X), dy = in_(p[1] - was[1], f[1] - y, f[3] - Y)
    return { ...k, keep: [x + dx, y + dy, X + dx, Y + dy] }
  }
  return { ...k, keep: [how[0] < 0 ? in_(p[0], f[0], X - least) : x, how[1] < 0 ? in_(p[1], f[1], Y - least) : y,
    how[0] > 0 ? in_(p[0], x + least, f[2]) : X, how[1] > 0 ? in_(p[1], y + least, f[3]) : Y] }
}
