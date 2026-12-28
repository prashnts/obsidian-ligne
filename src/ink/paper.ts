// Paper: its colour and the grid on it. Grids thin out and fill in with the zoom, so that there are
// always a few lines to a finger's width, never a grey wash.
import type { XY } from '../core/geom.ts'
import { seen, toScreen, type Cam } from './view.ts'

export const GRIDS = ['none', 'squares', 'dots', 'graph', 'lines', 'iso'] as const
export type GridKind = typeof GRIDS[number]
/** size: scene units between lines at 100 %. */
export interface Grid { kind: GridKind, size: number }

const FINEST = 11                                  // px between lines, at least

/** The spacing drawn at zoom z, and how many of its lines make a bold one. */
export function spacing(g: Grid, z: number): { step: number, bold: number } {
  let step = g.size, up = false
  while (step * z < FINEST) { step *= up ? 2 : 5; up = !up }                       // 5, 10, 50, 100 …
  while (step * z >= FINEST * 11) step /= 5
  return { step, bold: g.kind === 'graph' ? 5 : 0 }
}

const dark = (c: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c.length === 4 ? c.replace(/([0-9a-f])/gi, '$1$1') : c)
  return m ? .3 * parseInt(m[1], 16) + .59 * parseInt(m[2], 16) + .11 * parseInt(m[3], 16) < 110 : false
}

/** Draws w × h px of paper (dpr device px each) for the camera. */
export function drawPaper(c: CanvasRenderingContext2D, w: number, h: number, dpr: number, cam: Cam, color: string, g: Grid) {
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = color
  c.fillRect(0, 0, w * dpr, h * dpr)
  if (g.kind === 'none') return
  const { step, bold } = spacing(g, cam.z), [x0, y0, x1, y1] = seen(cam, w, h), S = cam.z * dpr
  // fine lines fade in as they come far enough apart
  const near = Math.min(1, (step * cam.z / FINEST - 1) * 1.2 + .35), ink = dark(color) ? '255,255,255' : '74,140,184'
  const soft = dark(color) ? .16 : .3
  /** A scene point in device px; upright lines lie on whole ones. */
  const at = (x: number, y: number): XY => { const p = toScreen(cam, [x, y]); return [p[0] * dpr, p[1] * dpr] }
  const put = (x: number, y: number): XY => { const p = at(x, y); return cam.a ? p : [Math.round(p[0]) + .5, Math.round(p[1]) + .5] }
  const line = (a: XY, b: XY) => { c.moveTo(...a); c.lineTo(...b) }, e = 2 / S, thin = Math.max(1, Math.round(dpr / 3))
  /** Level or upright lines, every one that `pick` takes. */
  const rows = (a: number, pick: (i: number) => boolean, up = false) => {
    c.beginPath()
    if (up) { for (let i = Math.ceil(x0 / step); i * step <= x1; i++) if (pick(i)) line(put(i * step, y0 - e), put(i * step, y1 + e)) }
    else for (let i = Math.ceil(y0 / step); i * step <= y1; i++) if (pick(i)) line(put(x0 - e, i * step), put(x1 + e, i * step))
    c.strokeStyle = `rgba(${ink},${a})`
    c.stroke()
  }
  c.lineWidth = thin; c.lineCap = 'butt'
  if (g.kind === 'dots') {
    // rows of dots are dashed lines
    const u = step * S, r = Math.max(2, 1.35 * dpr)
    if (u < 2 * r) return
    c.beginPath()
    for (let i = Math.ceil(y0 / step) - 1; (i - 1) * step <= y1; i++) line(at(Math.floor(x0 / step) * step, i * step), at(x1 + step, i * step))
    c.setLineDash([0, u]); c.lineCap = 'round'; c.lineWidth = r
    c.strokeStyle = `rgba(${dark(color) ? '255,255,255' : '90,110,125'},${.45 * near + .1})`
    c.stroke()
    c.setLineDash([]); c.lineCap = 'butt'
    return
  }
  if (g.kind === 'iso') {
    // upright lines and both slopes of 30°, through the same points
    const dx = step * Math.sqrt(3) / 2, slope = Math.tan(Math.PI / 6)
    c.beginPath()
    for (let i = Math.ceil(x0 / dx); i * dx <= x1; i++) line(put(i * dx, y0 - e), put(i * dx, y1 + e))
    for (const s of [slope, -slope]) {
      // y = s x + k step
      const ks = [y0 - s * x0, y0 - s * x1, y1 - s * x0, y1 - s * x1]
      for (let k = Math.ceil(Math.min(...ks) / step); k * step <= Math.max(...ks); k++) line(at(x0, s * x0 + k * step), at(x1, s * x1 + k * step))
    }
    c.strokeStyle = `rgba(${ink},${soft * near})`
    c.stroke()
    return
  }
  const minor = (i: number) => !bold || i % bold !== 0
  rows((g.kind === 'lines' ? soft * 1.3 : soft) * near, minor)
  if (g.kind !== 'lines') rows(soft * near, minor, true)
  if (bold) { const major = (i: number) => i % bold === 0; rows(soft * 1.9, major); rows(soft * 1.9, major, true) }
}

/** The grid's point nearest p. */
export function onGrid(p: XY, g: Grid, z: number): XY {
  if (g.kind === 'none') return p
  const { step } = spacing(g, z)
  if (g.kind !== 'iso') return [Math.round(p[0] / step) * step, Math.round(p[1] / step) * step]
  const dx = step * Math.sqrt(3) / 2, i0 = Math.round(p[0] / dx)
  let best: XY = p, d = Infinity
  for (const i of [i0 - 1, i0, i0 + 1]) {
    const lift = i % 2 ? step / 2 : 0, y = Math.round((p[1] - lift) / step) * step + lift, e = Math.hypot(p[0] - i * dx, p[1] - y)
    if (e < d) { d = e; best = [i * dx, y] }
  }
  return best
}
