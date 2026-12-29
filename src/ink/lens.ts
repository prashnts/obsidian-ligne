// A magnifier: a ring around a part of the drawing and, where there is room, that part again, larger and as
// light as wanted, to draw on. Four plain Excalidraw elements: the ring, a line, a disc of paper and a round
// picture on it. The ring moved: the picture shows what is in it now. The picture moved: what was drawn on it
// goes along, the ring stays.
import { dist, type XY } from '../core/geom.ts'
import { bump } from '../make.ts'
import { blank, caught, newId } from './els.ts'
import { boxOfEl, middle } from './marks.ts'
import { boxOf, type Box } from './view.ts'

export type Part = 'ring' | 'lead' | 'disc' | 'view'
export const partOf = (e: any): { id: string, as: Part } | undefined => e?.customData?.ink?.lens

/** What it looks at: r around c. Where it shows it: R around C. a: how far the picture is turned. */
export interface Round { c: XY, r: number, C: XY, R: number, a?: number }
export interface Lens extends Round { id: string, ring: any, disc: any, view: any, lead?: any }

/** The circle a hand drew around something; tapped: a small one there. z: the zoom. */
export function ringOf(pts: readonly XY[], z: number): { c: XY, r: number } {
  const [x, y, X, Y] = boxOf(pts), r = Math.max(X - x, Y - y) / 2
  return r * z < 8 ? { c: pts[0] as XY, r: 36 / z } : { c: [(x + X) / 2, (y + Y) / 2], r }
}

/** The line from the ring to the disc; they touch: a speck, as Excalidraw drops lines without length. */
export function leadOf({ c, r, C, R }: Round): [XY, XY] {
  const d = dist(c, C) || 1, u: XY = [(C[0] - c[0]) / d, (C[1] - c[1]) / d], gap = Math.max(.5, d - r - R)
  return [[c[0] + u[0] * r, c[1] + u[1] * r], [c[0] + u[0] * (r + gap), c[1] + u[1] * (r + gap)]]
}
const along = ([a, b]: [XY, XY]) => ({ x: a[0], y: a[1], width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]), points: [[0, 0], [b[0] - a[0], b[1] - a[1]]] })

/** Its elements, bottom first. px: lines this wide on the screen, z: the zoom now; light: 0 .. 1. */
export function lens(like: any, at: Round, o: { color: string, px: number, z: number, paper: string, fileId: string, light: number }): any[] {
  const id = newId(), group = [newId()], round = (c: XY, r: number) => ({ x: c[0] - r, y: c[1] - r, width: 2 * r, height: 2 * r })
  const base = (as: Part) => ({ ...blank(like), strokeColor: o.color, strokeWidth: o.px / o.z, customData: { ink: { px: o.px, lens: { id, as } } } })
  return [
    { ...base('ring'), type: 'ellipse', ...round(at.c, at.r) },
    { ...base('lead'), type: 'line', ...along(leadOf(at)), startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null, lastCommittedPoint: null },
    { ...base('disc'), type: 'ellipse', ...round(at.C, at.R), backgroundColor: o.paper, groupIds: group },
    { ...base('view'), type: 'image', ...round(at.C, at.R), strokeColor: 'transparent', groupIds: group, opacity: Math.round(o.light * 100),
      fileId: o.fileId, status: 'saved', scale: [1, 1], crop: null, customData: { ink: { lens: { id, as: 'view' } } } },
  ]
}

/** The magnifiers of a drawing that still have all they need. */
export function lenses(els: readonly any[]): Lens[] {
  const by = new Map<string, any>()
  for (const e of els) { const p = partOf(e); if (p && !e.isDeleted) by.set(p.id, { ...by.get(p.id), [p.as]: e }) }
  return [...by].filter(([, p]) => p.ring && p.disc && p.view).map(([id, p]) => {
    const half = (e: any) => (e.width + e.height) / 4
    return { id, ...p, c: middle(boxOfEl(p.ring)), r: half(p.ring), C: middle(boxOfEl(p.disc)), R: half(p.disc), a: p.view.angle || 0 }
  })
}

/** What was drawn on it: over the picture, and mostly inside. */
export function onIt(els: readonly any[], l: Lens): string[] {
  const from = els.findIndex(e => e.id === l.view.id), rim = Array.from({ length: 48 }, (_, i): XY => [l.C[0] + l.R * Math.cos(i * Math.PI / 24), l.C[1] + l.R * Math.sin(i * Math.PI / 24)])
  return from < 0 ? [] : caught(els.slice(from + 1), rim).filter(id => ![l.ring, l.disc, l.lead].some(e => e?.id === id))
}

/** The lines put right after some of the elements moved. */
export function led(els: readonly any[], ids: ReadonlySet<string>): readonly any[] {
  const to = new Map<string, any>()
  for (const l of lenses(els)) if (l.lead && [l.ring, l.disc].some(e => ids.has(e.id))) to.set(l.lead.id, bump(l.lead, { ...along(leadOf(l)), angle: 0 }))
  return to.size ? els.map(e => to.get(e.id) ?? e) : els
}

/** Ids, with all the parts of the magnifiers among them. */
export function whole(els: readonly any[], ids: Iterable<string>): Set<string> {
  const out = new Set(ids), of = new Set(els.filter(e => out.has(e.id)).map(e => partOf(e)?.id).filter(Boolean))
  for (const e of els) if (of.has(partOf(e)?.id)) out.add(e.id)
  return out
}

/** Where the larger one goes, screen px: near the ring (r around c), where the least is drawn, in full sight if
 *  that can be. full: how much is drawn (0 .. 1) in a circle; free: the box to stay in. */
export function room(c: XY, r: number, free: Box, full: (c: XY, r: number) => number): { C: XY, R: number } {
  const w = free[2] - free[0], h = free[3] - free[1], R = Math.max(1.5 * r, Math.min(Math.max(2.6 * r, 95), .3 * Math.min(w, h)))
  let best: XY = [c[0] + r + R + 24, c[1]], cost = Infinity
  for (const gap of [24, 70, 140, 240]) for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, d = r + R + gap, C: XY = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]
    const out = Math.max(0, free[0] + R - C[0]) + Math.max(0, C[0] + R - free[2]) + Math.max(0, free[1] + R - C[1]) + Math.max(0, C[1] + R - free[3])
    const k = full(C, R) + gap / 1200 + out / R * 3
    if (k < cost) { cost = k; best = C }
  }
  return { C: best, R }
}
