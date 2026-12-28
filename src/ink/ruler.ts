// A ruler on the screen: the pen follows its edge. A finger in its middle moves it, near an end turns it.
import type { XY } from '../core/geom.ts'

export interface Ruler { c: XY, a: number, raw: number }
export const HALF = 34                             // half its width, px
const NEAR = 22                                    // px outside its edge in which the pen is caught
const SNAP = Math.PI / 12, HOLD = .022             // it rests at every 15 degrees

const own = (r: Ruler, p: XY): XY => {
  const x = p[0] - r.c[0], y = p[1] - r.c[1], c = Math.cos(r.a), s = Math.sin(r.a)
  return [x * c + y * s, y * c - x * s]
}
const back = (r: Ruler, [u, v]: XY): XY => [r.c[0] + u * Math.cos(r.a) - v * Math.sin(r.a), r.c[1] + u * Math.sin(r.a) + v * Math.cos(r.a)]

export const onRuler = (r: Ruler, p: XY) => Math.abs(own(r, p)[1]) < HALF

/** The edge (-1, 1) a stroke from p follows; 0: none. */
export function edgeAt(r: Ruler, p: XY): -1 | 0 | 1 {
  const v = own(r, p)[1]
  return Math.abs(v) > HALF + NEAR ? 0 : v < 0 ? -1 : 1
}
/** p on that edge, a line `off` px away from it (half its width, so that it lies beside the ruler). */
export const along = (r: Ruler, edge: number, p: XY, off = 0): XY => back(r, [own(r, p)[0], edge * (HALF + off)])

/** The ruler pulled by a finger, `reach`: how far from the middle it still moves whole. */
export function pull(r: Ruler, from: XY, to: XY, reach: number): Ruler {
  const u = own(r, from)[0]
  if (Math.abs(u) < reach) return { ...r, c: [r.c[0] + to[0] - from[0], r.c[1] + to[1] - from[1]] }
  const at = (p: XY) => Math.atan2(p[1] - r.c[1], p[0] - r.c[0]), d = at(to) - at(from)
  const raw = r.raw + Math.atan2(Math.sin(d), Math.cos(d)), rest = Math.round(raw / SNAP) * SNAP
  return { ...r, raw, a: Math.abs(raw - rest) < HOLD ? rest : raw }
}

/** Its angle as one reads it: 0 .. 179 degrees, counting up from the right. */
export const degrees = (r: Ruler) => { const d = Math.round(-r.a * 1800 / Math.PI) / 10 % 180; return (d < 0 ? d + 180 : d) % 180 }
