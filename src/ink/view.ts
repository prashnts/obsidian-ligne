// The camera over the scene, in Excalidraw's own terms, and turned: screen = turned(scene + scroll) * zoom.
import type { XY } from '../core/geom.ts'

/** x, y: Excalidraw's scrollX, scrollY; z: its zoom; a: how far the paper is turned (radians, clockwise).
 *  Screen points are px from the layer's corner. */
export interface Cam { x: number, y: number, z: number, a?: number }
/** x0, y0, x1, y1. */
export type Box = [number, number, number, number]

export const ZOOM: [number, number] = [.02, 60]
const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v))

/** p turned about (0, 0) by a. */
export const spin = (p: XY, a = 0): XY => {
  if (!a) return [p[0], p[1]]
  const c = Math.cos(a), s = Math.sin(a)
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]
}
/** The upright box around b turned by a. */
export function spinBox(b: Box, a = 0): Box {
  if (!a || b[0] === -Infinity || b[0] > b[2]) return b
  const [x, y] = spin([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], a), w = (b[2] - b[0]) / 2, h = (b[3] - b[1]) / 2
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), W = w * c + h * s, H = w * s + h * c
  return [x - W, y - H, x + W, y + H]
}

export const toScene = (c: Cam, p: XY): XY => { const q = spin(p, -(c.a ?? 0)); return [q[0] / c.z - c.x, q[1] / c.z - c.y] }
export const toScreen = (c: Cam, p: XY): XY => { const q = spin([p[0] + c.x, p[1] + c.y], c.a); return [q[0] * c.z, q[1] * c.z] }

/** The scene point under `from` goes under `to`, the zoom multiplied by k, the paper turned by `turn`. */
export function moved(c: Cam, from: XY, to: XY, k = 1, turn = 0): Cam {
  const z = clamp(c.z * k, ZOOM), s = toScene(c, from), t = (c.a ?? 0) + turn, a = Math.atan2(Math.sin(t), Math.cos(t)), q = spin(to, -a)
  return { x: q[0] / z - s[0], y: q[1] / z - s[1], z, a: Math.abs(a) < 1e-9 ? 0 : a }
}

/** The same view with the paper upright, about the middle of a w × h px window. */
export const upright = (c: Cam, w: number, h: number) => moved(c, [w / 2, h / 2], [w / 2, h / 2], 1, -(c.a ?? 0))

/** What a w × h px window shows of the scene (the box around it, if the paper is turned). */
export const seen = (c: Cam, w: number, h: number): Box => boxOf([toScene(c, [0, 0]), toScene(c, [w, 0]), toScene(c, [w, h]), toScene(c, [0, h])])

/** The camera that shows all of `b` in a w × h px window, `pad` px kept free, no closer than `max`. */
export function fit(b: Box, w: number, h: number, pad = 24, max = 1): Cam {
  const bw = Math.max(b[2] - b[0], 1), bh = Math.max(b[3] - b[1], 1)
  const z = clamp(Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh, max), ZOOM)
  return { x: (w / z - b[0] - b[2]) / 2, y: (h / z - b[1] - b[3]) / 2, z, a: 0 }
}

export const EMPTY: Box = [Infinity, Infinity, -Infinity, -Infinity]
export const isEmpty = (b: Box) => b[0] > b[2] || b[1] > b[3]
export const join = (a: Box, b: Box): Box =>
  [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
export const meet = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
export const grow = (b: Box, d: number): Box => [b[0] - d, b[1] - d, b[2] + d, b[3] + d]
export const has = (b: Box, p: XY) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]
export function boxOf(pts: readonly (readonly number[])[]): Box {
  let [a, b, c, d] = EMPTY
  for (const p of pts) {
    if (p[0] < a) a = p[0]
    if (p[0] > c) c = p[0]
    if (p[1] < b) b = p[1]
    if (p[1] > d) d = p[1]
  }
  return [a, b, c, d]
}
