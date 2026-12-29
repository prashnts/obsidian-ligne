// Excalidraw elements made and changed by the ink layer. Everything is plain Excalidraw: a drawing
// opens the same without this plugin.
import type { XY } from '../core/geom.ts'
import { bump } from '../make.ts'
import { cut, inside, length, to } from './cut.ts'
import { boxOfEl, cornersOf, middle, pointsOf, turn } from './marks.ts'
import { FLAT, WIRE, widest } from './stroke.ts'
import { nib, nibPressures, rounded } from './trace.ts'
import { boxOf, grow, has, join, meet, EMPTY, type Box } from './view.ts'

const ID = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
export const newId = () => Array.from({ length: 21 }, () => ID[Math.random() * 64 | 0]).join('')
const nonce = () => Math.random() * 2 ** 31 | 0
export const isInk = (e: any) => e.type === 'freedraw'

/** Fields every element has; `like`: one made by the host's Excalidraw, for those a fork adds. */
export const blank = (like: any = {}) => ({ angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
  strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, frameId: null, roundness: null, link: null, locked: false,
  ...like, groupIds: [], boundElements: null, index: null, id: newId(), seed: nonce(), version: 1, versionNonce: nonce(),
  isDeleted: false, updated: Date.now() })

/** width: scene units; px: the line keeps this width on the screen; low: a marker's, it goes under lines. */
export interface Look { color: string, width: number, alpha: number, px?: number, low?: boolean }

const placed = (pts: XY[]) => {
  const [x, y] = pts[0], b = boxOf(pts)
  return { x, y, width: b[2] - b[0], height: b[3] - b[1], points: pts.map((p): XY => [p[0] - x, p[1] - y]) }
}

/** A stroke through scene points, drawn at zoom z. `fat`: the width at each point, 0 .. 1, for a nib. */
export function stroke(like: any, pts: readonly XY[], o: Look, z: number, fat?: number[]): any {
  let p = rounded(pts, z)
  // a dot: three points, as Excalidraw draws two with the wrong width
  if (length(p) < .02) p = [p[0], [p[0][0] + .01, p[0][1]], [p[0][0] + .02, p[0][1]]]
  const at = placed(p)
  at.points = rounded(at.points, z)
  return { ...blank(like), type: 'freedraw', ...at, strokeColor: o.color, opacity: Math.round(o.alpha * 100), simulatePressure: false,
    lastCommittedPoint: null, ...(o.px || o.low ? { customData: { ink: { ...(o.px ? { px: o.px } : {}), ...(o.low ? { low: true } : {}) } } } : {}),
    ...(fat && p.length === fat.length ? { strokeWidth: nib(o.width), pressures: nibPressures(fat) }
      : { strokeWidth: o.width / WIRE, pressures: p.map(() => FLAT), strokeOptions: { variability: 'constant', streamline: 0 } }) }
}

/** A filled area with the given outline. */
export function area(like: any, pts: readonly XY[], o: Look, z: number): any {
  const p = rounded(pts, z)
  if (p[0][0] !== p.at(-1)![0] || p[0][1] !== p.at(-1)![1]) p.push([...p[0]])
  return { ...blank(like), type: 'line', ...placed(p), strokeColor: 'transparent', backgroundColor: o.color, opacity: Math.round(o.alpha * 100),
    strokeWidth: 1, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null, lastCommittedPoint: null, polygon: true }
}

const filled = (e: any) => e.backgroundColor && e.backgroundColor !== 'transparent'
/** Pictures lie lowest, then fills, then markers, then lines and writing: Concepts' own layers. */
export const FILL = 1, MARKER = 2
const layer = (e: any) => e.type === 'image' ? 0 : filled(e) ? FILL : isInk(e) && (e.customData?.ink?.low || e.opacity < 100) ? MARKER : 3
const boxes = new WeakMap<any, { v: number, box: Box }>()
const boxAt = (e: any): Box => {
  let k = boxes.get(e)
  if (!k || k.v !== e.version) boxes.set(e, k = { v: e.version, box: boxOfEl(e) })
  return k.box
}
/** Where a fill or a marker goes: on what it lies on of its own layer and lower ones, under the rest, which is `over`. */
export function under(els: readonly any[], box: Box, mine = MARKER): { at: number, over: any[] } {
  const over: any[] = []
  let at = els.length
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i]
    if (e.isDeleted || !meet(boxAt(e), box)) continue
    if (layer(e) <= mine) return { at: i + 1, over }
    over.push(e); at = i
  }
  return { at, over }
}

/** What a rubber of radius r, going from a to b, does to the strokes: what is left of each it touches. */
export function wipe(els: readonly any[], a: XY, b: XY, r: number, whole = false): Map<string, any[]> {
  const out = new Map<string, any[]>(), path = grow(boxOf([a, b]), r)
  for (const e of els) {
    if (e.isDeleted || e.locked || !isInk(e)) continue
    const w = widest(e), reach = r + Math.min(w / 2, r) * .5, p = pointsOf(e)
    if (!meet(grow(boxOf(p), reach - r), path)) continue
    const left = cut(p, a, b, reach, e.pressures?.length === p.length ? e.pressures : [])
    if (!left) continue
    out.set(e.id, whole ? [] : left.filter(k => length(k.pts) > w * .3).map((k, i) => bump(e, { ...placed(k.pts), angle: 0,
      pressures: k.v, ...(i ? { id: newId(), index: null, seed: nonce() } : {}) })))
  }
  return out
}

/** els with some replaced by others, in their place. */
export const swap = (els: readonly any[], by: Map<string, any[]>) => els.flatMap(e => by.get(e.id) ?? [e])

/** Ids with those that go along: the rest of a group, the text in a shape, the shape of a text. */
export function together(els: readonly any[], ids: Iterable<string>): Set<string> {
  const out = new Set(ids), groups = new Set<string>()
  for (const e of els) if (out.has(e.id) && e.groupIds?.length) groups.add(e.groupIds.at(-1))
  for (const e of els) if (e.groupIds?.length && groups.has(e.groupIds.at(-1))) out.add(e.id)
  for (const e of els) if (e.containerId && (out.has(e.id) || out.has(e.containerId))) { out.add(e.id); out.add(e.containerId) }
  return out
}

/** How far p is outside a round thing (inside: less than 0), about; other things: undefined. */
function off(e: any, p: XY): number | undefined {
  if (e.type !== 'ellipse' && e.customData?.ink?.lens?.as !== 'view') return
  const a = Math.abs(e.width) / 2 || 1, b = Math.abs(e.height) / 2 || 1, c: XY = [e.x + e.width / 2, e.y + e.height / 2], [q] = turn([p], c, -(e.angle || 0)), x = q[0] - c[0], y = q[1] - c[1]
  const k = Math.hypot(x / a, y / b)
  return k ? Math.hypot(x, y) * (1 - 1 / k) : -Math.min(a, b)
}
/** A magnifier's line: it goes where its ends go. */
const tied = (e: any) => e.customData?.ink?.lens?.as === 'lead'

/** The topmost element at p, tol: how near a line must be. Outlines give way to what is on or in them.
 *  locked: among those that are locked, else among the others. */
export function pick(els: readonly any[], p: XY, tol: number, locked = false): any {
  let around: any
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i]
    if (e.isDeleted || !!e.locked !== locked || tied(e)) continue
    if (e.points) {
      const pts = pointsOf(e), w = isInk(e) ? widest(e) / 2 : e.strokeWidth / 2
      if (!has(grow(boxOf(pts), w + tol), p)) continue
      if (to(p, pts) < w + tol || filled(e) && inside(p, pts)) return e
      continue
    }
    if (!has(grow(boxOfEl(e), tol), p)) continue
    const c = cornersOf(e), o = off(e, p), on = o === undefined ? to(p, [...c, c[0]]) < tol : Math.abs(o) < tol
    if (e.type === 'frame' || e.type === 'magicframe') { if (on) around ??= e; continue }
    if (!on && (o === undefined ? !inside(p, c) : o > 0)) continue
    if (e.type === 'text' || e.type === 'image' || filled(e) || on) return e
    around ??= e
  }
  return around
}

/** What a lasso takes: strokes mostly inside it, other things whose middle and most corners are. */
export function caught(els: readonly any[], lasso: readonly XY[], locked = false): string[] {
  const box = boxOf(lasso)
  return els.filter(e => {
    if (e.isDeleted || !!e.locked !== locked || tied(e) || !meet(boxOfEl(e), box)) return false
    const p = e.points ? pointsOf(e) : [...cornersOf(e), middle(boxOfEl(e))]
    const step = Math.max(1, Math.floor(p.length / 40)), some = p.filter((_, i) => i % step === 0)
    return some.filter(q => inside(q, lasso)).length >= some.length * .6
  }).map(e => e.id)
}

export const boxOfAll = (els: readonly any[]): Box =>
  els.reduce((b, e) => join(b, isInk(e) ? grow(boxOfEl(e), widest(e) / 2) : boxOfEl(e)), EMPTY)

/** A move: about c by angle a and k times larger, then by d. */
export interface Move { c: XY, a: number, k: number, d: XY }
export const STAY: Move = { c: [0, 0], a: 0, k: 1, d: [0, 0] }
export const go = (m: Move, p: XY): XY => {
  const [q] = turn([p], m.c, m.a)
  return [m.c[0] + (q[0] - m.c[0]) * m.k + m.d[0], m.c[1] + (q[1] - m.c[1]) * m.k + m.d[1]]
}

/** An element moved. Ink keeps its look: its width goes along with its size. */
export function moveEl(e: any, m: Move): any {
  const { k } = m, angle = ((e.angle || 0) + m.a) % (2 * Math.PI)
  if (e.points) {
    const b = boxOf(e.points), c0: XY = [e.x + (b[0] + b[2]) / 2, e.y + (b[1] + b[3]) / 2], c = go(m, c0)
    return { ...e, x: c[0] - (c0[0] - e.x) * k, y: c[1] - (c0[1] - e.y) * k, width: e.width * k, height: e.height * k, angle,
      points: k === 1 ? e.points : e.points.map((p: XY) => [p[0] * k, p[1] * k]), ...(isInk(e) ? { strokeWidth: e.strokeWidth * k } : {}) }
  }
  const c = go(m, [e.x + e.width / 2, e.y + e.height / 2]), w = e.width * k, h = e.height * k
  return { ...e, x: c[0] - w / 2, y: c[1] - h / 2, width: w, height: h, angle, ...(e.type === 'text' ? { fontSize: e.fontSize * k } : {}) }
}

/** Those with the given ids moved; arrows left behind stay tied to what they point at. */
export function moveAll(els: readonly any[], ids: Set<string>, m: Move): Map<string, any[]> {
  const out = new Map<string, any[]>()
  for (const e of els) {
    if (ids.has(e.id)) { out.set(e.id, [bump(moveEl(e, m))]); continue }
    if (e.type !== 'arrow' || e.angle) continue
    const a = ids.has(e.startBinding?.elementId), b = ids.has(e.endBinding?.elementId)
    if (!a && !b) continue
    const p = pointsOf(e)
    if (a) p[0] = go(m, p[0])
    if (b) p[p.length - 1] = go(m, p.at(-1)!)
    out.set(e.id, [bump(e, placed(p))])
  }
  return out
}

/** Copies, tied to each other as the originals are, moved by d. */
export function copies(els: readonly any[], d: XY): any[] {
  const ids = new Map(els.map(e => [e.id, e.type === 'text' ? newId().slice(0, 8).replace(/[-_]/g, 'x') : newId()])), groups = new Map<string, string>()
  const group = (g: string) => { if (!groups.has(g)) groups.set(g, newId()); return groups.get(g)! }
  const tie = (b: any) => b && ids.has(b.elementId) ? { ...b, elementId: ids.get(b.elementId) } : null
  return els.map(e => ({ ...e, id: ids.get(e.id), index: null, seed: nonce(), version: 1, versionNonce: nonce(), updated: Date.now(),
    x: e.x + d[0], y: e.y + d[1], groupIds: (e.groupIds ?? []).map(group),
    ...(e.containerId ? { containerId: ids.get(e.containerId) ?? null } : {}),
    boundElements: e.boundElements?.filter((b: any) => ids.has(b.id)).map((b: any) => ({ ...b, id: ids.get(b.id) })) ?? null,
    ...(e.type === 'arrow' ? { startBinding: tie(e.startBinding), endBinding: tie(e.endBinding) } : {}) }))
}
