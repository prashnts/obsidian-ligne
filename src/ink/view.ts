// The camera over the scene, in Excalidraw's own terms: screen = (scene + scroll) * zoom.
import type { XY } from '../core/geom.ts'

/** x, y: Excalidraw's scrollX, scrollY; z: its zoom. Screen points are px from the layer's corner. */
export interface Cam { x: number, y: number, z: number }
/** x0, y0, x1, y1. */
export type Box = [number, number, number, number]

export const ZOOM: [number, number] = [.02, 60]
const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v))

export const toScene = (c: Cam, p: XY): XY => [p[0] / c.z - c.x, p[1] / c.z - c.y]
export const toScreen = (c: Cam, p: XY): XY => [(p[0] + c.x) * c.z, (p[1] + c.y) * c.z]

/** The scene point under `from` goes under `to`, the zoom multiplied by k. */
export function moved(c: Cam, from: XY, to: XY, k = 1): Cam {
  const z = clamp(c.z * k, ZOOM), s = toScene(c, from)
  return { x: to[0] / z - s[0], y: to[1] / z - s[1], z }
}

/** What a w × h px window shows of the scene. */
export function seen(c: Cam, w: number, h: number): Box {
  const [x0, y0] = toScene(c, [0, 0]), [x1, y1] = toScene(c, [w, h])
  return [x0, y0, x1, y1]
}

/** The camera that shows all of `b` in a w × h px window, `pad` px kept free, no closer than `max`. */
export function fit(b: Box, w: number, h: number, pad = 24, max = 1): Cam {
  const bw = Math.max(b[2] - b[0], 1), bh = Math.max(b[3] - b[1], 1)
  const z = clamp(Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh, max), ZOOM)
  return { x: (w / z - b[0] - b[2]) / 2, y: (h / z - b[1] - b[3]) / 2, z }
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
