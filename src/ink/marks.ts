// The scene's elements as marks for the renderer. Ink is drawn here; everything else (shapes, arrows,
// text) is drawn the way Excalidraw draws it, from its own SVG export of that one element.
import { dist, type XY } from '../core/geom.ts'
import type { Mark } from './raster.ts'
import { isWire, lineOf, outline, pxOf, traceLine, traceShape, widest } from './stroke.ts'
import { EMPTY, boxOf, grow, join, type Box } from './view.ts'

export interface Source {
  files(): Record<string, { dataURL: string, mimeType?: string }>
  svg(els: readonly any[]): Promise<SVGSVGElement>
}

export const middle = (b: Box): XY => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
export const turn = (p: readonly XY[], c: XY, a: number): XY[] => {
  const s = Math.sin(a), k = Math.cos(a)
  return p.map(([x, y]) => [c[0] + (x - c[0]) * k - (y - c[1]) * s, c[1] + (x - c[0]) * s + (y - c[1]) * k])
}

/** Scene points of a line-like element, turned as it is. */
export function pointsOf(e: any): XY[] {
  const p: XY[] = e.points.map((q: XY) => [q[0] + e.x, q[1] + e.y])
  return e.angle ? turn(p, middle(boxOf(p)), e.angle) : p
}

/** An element's four corners in the scene, turned as it is. */
export function cornersOf(e: any): XY[] {
  const b: Box = [Math.min(e.x, e.x + e.width), Math.min(e.y, e.y + e.height), Math.max(e.x, e.x + e.width), Math.max(e.y, e.y + e.height)]
  return turn([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], middle(b), e.angle || 0)
}

/** An element's box in the scene, turned as it is, lines without their width. */
export const boxOfEl = (e: any): Box => boxOf(e.points ? pointsOf(e) : cornersOf(e))

/** A freedraw element's ink. */
export function inkMark(e: any): Mark {
  const w = widest(e), alpha = e.opacity / 100, wire = isWire(e), at = e.angle ? { ...e, x: 0, y: 0, points: pointsOf(e) } : e
  const b = boxOf(at.points), box = grow([b[0] + at.x, b[1] + at.y, b[2] + at.x, b[3] + at.y], w / 2)
  let pts: XY[] | undefined
  return {
    id: e.id, box, cost: e.points.length * (wire ? 1 : 3),
    look: alpha === 1 ? `${e.strokeColor} ${wire ? pxOf(e) ? pxOf(e) + 'px' : w : 0}` : '', wire: wire ? pxOf(e) : undefined,
    ink: { color: e.strokeColor, width: wire ? w : 0, alpha },
    trace(c, ox, oy, skip) {
      pts ??= wire ? lineOf(at) : outline(at)
      wire ? traceLine(c, pts, ox - at.x, oy - at.y, skip) : traceShape(c, pts, ox - at.x, oy - at.y)
    },
  }
}

/** An area with nothing but a colour, as the fill tool makes them: the same as Excalidraw's own picture of it. */
const isArea = (e: any) => e.type === 'line' && e.strokeColor === 'transparent' && e.fillStyle === 'solid' && !e.roughness && !e.roundness && !e.startArrowhead && !e.endArrowhead
  && e.points.length > 3 && dist(e.points[0], e.points.at(-1)) < .01 && e.backgroundColor !== 'transparent'
function areaMark(e: any): Mark {
  const pts = pointsOf(e)
  return { id: e.id, box: boxOf(pts), cost: pts.length, look: '', ink: { color: e.backgroundColor, width: 0, alpha: e.opacity / 100, odd: true },
    trace(c, ox, oy) { pts.forEach(([x, y], i) => i ? c.lineTo(x - ox, y - oy) : c.moveTo(x - ox, y - oy)); c.closePath() } }
}

export const all = (marks: readonly Mark[]) => marks.reduce((b, m) => join(b, m.box), EMPTY)

/** Pictures by file, ready to draw. A big one is costly to draw small, so a copy at the size it is
 *  shown at is kept. */
class Pictures {
  private of = new Map<string, { img: HTMLImageElement, ok: boolean, small?: HTMLCanvasElement, wait: Set<() => void> }>()

  /** The picture, if it is there; else `then` is called when it is. */
  get(id: string, file: { dataURL: string } | undefined, then: () => void): HTMLImageElement | undefined {
    let p = this.of.get(id)
    if (!p && file?.dataURL) {
      const img = new Image(), made = { img, ok: false as boolean, wait: new Set<() => void>() }
      this.of.set(id, p = made)
      img.onload = () => { made.ok = img.naturalWidth > 0; const w = [...made.wait]; made.wait.clear(); w.forEach(f => f()) }
      img.src = file.dataURL
    }
    if (p && !p.ok) p.wait.add(then)
    return p?.ok ? p.img : undefined
  }

  /** The picture, or a smaller copy with at least `w` px across. */
  at(id: string, w: number): { src: CanvasImageSource, w: number, h: number } {
    const p = this.of.get(id)!, W = p.img.naturalWidth, H = p.img.naturalHeight
    let to = W
    while (to / 2 >= w && to > 256) to /= 2
    if (to === W) return { src: p.img, w: W, h: H }
    const cw = Math.ceil(to), ch = Math.max(1, Math.round(H * to / W))
    if (p.small?.width !== cw) {
      const c = p.small ??= document.createElement('canvas')
      c.width = cw; c.height = ch
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(p.img, 0, 0, cw, ch)
    }
    return { src: p.small!, w: cw, h: ch }
  }

  /** The picture once it is loaded. */
  load(id: string, file: { dataURL: string } | undefined): Promise<HTMLImageElement> {
    return new Promise(done => { const now = this.get(id, file, () => done(this.of.get(id)!.img)); if (now) done(now) })
  }
}

/** Drawing steps read from an SVG that Excalidraw exported: groups, paths, text; what else is in it
 *  (fonts, metadata) is left out. */
type Step = (c: CanvasRenderingContext2D, wire?: number) => void
export function steps(svg: SVGSVGElement): Step[] {
  const out: Step[] = []
  const num = (n: Element, k: string, d = 0) => { const v = parseFloat(n.getAttribute(k) ?? ''); return isNaN(v) ? d : v }
  const up = (n: Element, k: string, d: string) => n.closest(`[${k}]`)?.getAttribute(k) ?? d
  const paint = (n: Element, k: string, d = '') => { const v = n.getAttribute(k) ?? d; return v === 'none' || v === 'transparent' ? '' : v }
  const walk = (n: Element, alpha: number) => {
    const tag = n.tagName.toLowerCase(), t = (n as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix
    if (/^(defs|metadata|style|mask|clippath|symbol|title|filter|use|foreignobject)$/.test(tag)) return
    const a = alpha * Math.min(num(n, 'opacity', 1), num(n, 'stroke-opacity', 1), num(n, 'fill-opacity', 1))
    const step = (f: Step) => out.push((c, wire) => { c.save(); if (t) c.transform(t.a, t.b, t.c, t.d, t.e, t.f); c.globalAlpha *= a; f(c, wire); c.restore() })
    if (tag === 'g' || tag === 'a') {
      // the gap an arrow leaves for its label: a mask with a black box in it
      const id = /#([^"')]+)/.exec(n.getAttribute('mask') ?? '')?.[1]
      const gaps = id ? [...svg.querySelectorAll('mask')].filter(m => m.id === id).flatMap(m => [...m.querySelectorAll('rect')])
        .filter(r => /^#0{3}(0{3})?$/.test(r.getAttribute('fill') ?? '')) : []
      const holes = gaps.map(r => { const p = new Path2D(); p.rect(-1e6, -1e6, 2e6, 2e6); p.rect(num(r, 'x'), num(r, 'y'), num(r, 'width'), num(r, 'height')); return p })
      out.push(c => { c.save(); if (t) c.transform(t.a, t.b, t.c, t.d, t.e, t.f); holes.forEach(h => c.clip(h, 'evenodd')) })
      for (const k of n.children) walk(k, a)
      out.push(c => c.restore())
    } else if (tag === 'path' || tag === 'rect') {
      const d = n.getAttribute('d'), p = tag === 'path' ? new Path2D(d ?? '') : new Path2D()
      if (tag === 'rect') p.roundRect(num(n, 'x'), num(n, 'y'), num(n, 'width'), num(n, 'height'), num(n, 'rx'))
      const fill = paint(n, 'fill'), line = paint(n, 'stroke'), w = num(n, 'stroke-width', 1)
      const dash = (n.getAttribute('stroke-dasharray') ?? '').split(/[ ,]+/).filter(Boolean).map(Number), shift = num(n, 'stroke-dashoffset')
      const rule = up(n, 'fill-rule', 'nonzero') as CanvasFillRule
      const cap = up(n, 'stroke-linecap', 'butt') as CanvasLineCap, bend = up(n, 'stroke-linejoin', 'miter') as CanvasLineJoin
      step((c, wire) => {
        if (fill) { c.fillStyle = fill; c.fill(p, rule) }
        if (line && w) { c.strokeStyle = line; c.lineWidth = wire ?? w; c.lineCap = cap; c.lineJoin = bend; c.setLineDash(dash); c.lineDashOffset = shift; c.stroke(p) }
      })
    } else if (tag === 'text') {
      const text = n.textContent ?? '', x = num(n, 'x'), y = num(n, 'y'), fill = n.getAttribute('fill') ?? '#000'
      const font = `${n.getAttribute('font-size') ?? '16px'} ${n.getAttribute('font-family') ?? 'sans-serif'}`
      const side = ({ middle: 'center', end: 'right' }[n.getAttribute('text-anchor') ?? ''] ?? 'left') as CanvasTextAlign
      const dir = (n.getAttribute('direction') ?? 'ltr') as CanvasDirection
      step(c => { c.font = font; c.fillStyle = fill; c.direction = dir; c.textAlign = side; c.textBaseline = 'alphabetic'; c.fillText(text, x, y) })
    }
  }
  for (const k of svg.children) walk(k, 1)
  return out
}

interface Kept { mark: Mark | null, version: number, e: any, was: any[], label?: number, svg?: Drawn }
/** Excalidraw's drawing of an element, and where its corner is from the element's x, y. */
interface Drawn { play: Step[], dx: number, dy: number, of: string }
/** What the look of a stroke hangs on: Excalidraw also gives new versions for other reasons. */
const looks = (e: any) => [e.points, e.pressures, e.x, e.y, e.angle, e.strokeColor, e.strokeWidth, e.opacity, e.simulatePressure,
  e.strokeOptions?.variability, e.strokeOptions?.streamline, pxOf(e)]

export class Marks {
  readonly pictures = new Pictures()
  private of = new Map<string, Kept>()

  /** changed: a mark now draws something else (its picture arrived). */
  constructor(private src: Source, private changed: (m: Mark) => void) {}

  /** The marks of a scene, bottom first. An element that looks the same keeps its mark. */
  list(els: readonly any[]): Mark[] {
    const out: Mark[] = [], next = new Map<string, Kept>(), labels = new Map<string, any>(), arrows = new Set<string>()
    for (const e of els) if (e.type === 'arrow' && !e.isDeleted) arrows.add(e.id)
    if (arrows.size) for (const e of els) if (e.type === 'text' && !e.isDeleted && arrows.has(e.containerId)) labels.set(e.containerId, e)
    for (const e of els) {
      if (e.isDeleted || e.type === 'text' && arrows.has(e.containerId)) continue            // an arrow draws its label
      const label = labels.get(e.id)
      let k = this.of.get(e.id)
      if (!k || k.version !== e.version || k.label !== label?.version) {
        const was = e.type === 'freedraw' ? looks(e) : []
        if (k?.was.length && was.length && k.was.every((v, i) => v === was[i])) k = { ...k, version: e.version, e }
        else {
          const made: Kept = { mark: null, version: e.version, e, was, label: label?.version, svg: k?.svg }
          made.mark = this.make(e, made, label)
          k = made
        }
      }
      next.set(e.id, k)
      if (k.mark) out.push(k.mark)
    }
    this.of = next
    return out
  }

  mark(id: string) { return this.of.get(id)?.mark ?? undefined }

  /** All that is written is drawn again (a font arrived). */
  letters() { for (const k of this.of.values()) if (k.mark && (k.e.type === 'text' || k.label !== undefined)) this.changed(k.mark) }

  private make(e: any, k: Kept, label?: any): Mark | null {
    switch (e.type) {
      case 'freedraw': return e.points.length ? inkMark(e) : null
      case 'line': return isArea(e) ? areaMark(e) : this.other(e, k, label)
      case 'image': return this.image(e)
      case 'frame': case 'magicframe': return frame(e)
      case 'selection': return null
      default: return this.other(e, k, label)
    }
  }

  private image(e: any): Mark {
    const box = boxOfEl(e), c = middle(box), [fx, fy] = e.scale ?? [1, 1], w = e.width, h = e.height, crop = e.crop
    const mark: Mark = { id: e.id, box, look: '', cost: 400, paint: (g, px) => {
      const ok = this.pictures.get(e.fileId, this.src.files()[e.fileId], () => this.changed(mark))
      g.translate(c[0] - box[0], c[1] - box[1])
      if (e.angle) g.rotate(e.angle)
      g.scale(fx, fy)
      g.translate(-w / 2, -h / 2)
      g.globalAlpha = e.opacity / 100
      if (e.roundness) { g.beginPath(); g.roundRect(0, 0, w, h, corner(e)); g.clip() }
      if (!ok) { g.fillStyle = 'rgba(128,140,150,.12)'; g.fillRect(0, 0, w, h); return }
      const p = this.pictures.at(e.fileId, w / px / (crop ? crop.width / crop.naturalWidth : 1))
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium'
      if (crop) {
        const kx = p.w / crop.naturalWidth, ky = p.h / crop.naturalHeight
        g.drawImage(p.src, crop.x * kx, crop.y * ky, crop.width * kx, crop.height * ky, 0, 0, w, h)
      } else g.drawImage(p.src, 0, 0, w, h)
    } }
    return mark
  }

  /** The element a mark stands for. */
  el(id: string) { return this.of.get(id)?.e }

  /** Whether what this element looks like is on the screen as soon as its mark is. */
  ready(id: string) { return !this.of.get(id)?.mark?.late }

  /** Shapes, lines, arrows, text: Excalidraw's own drawing of it, as soon as it comes. One that only
   *  moved keeps the drawing it has. */
  private other(e: any, k: Kept, label?: any): Mark {
    const box = grow(label ? join(boxOfEl(e), boxOfEl(label)) : boxOfEl(e), 3 * (e.strokeWidth ?? 1) + 24)
    const mark: Mark = { id: e.id, box, look: '', cost: 60, wire: pxOf(e), paint: (g, _, wire) => {
      if (!k.svg) return
      g.translate(e.x + k.svg.dx - box[0], e.y + k.svg.dy - box[1])
      k.svg.play.forEach(s => s(g, wire))
    } }
    const of = JSON.stringify([shape(e), label && { ...shape(label), x: label.x - e.x, y: label.y - e.y }])
    if (k.svg?.of === of) return mark
    k.svg = undefined; mark.late = true
    this.src.svg(label ? [e, label] : [e]).then(svg => {
      // an export is moved to (0, 0): the first thing placed in it stands at the element's x, y
      const first = [...svg.querySelectorAll('[transform]')].find(n => !n.closest('defs, mask'))
      const at = /translate\(\s*(-?[\d.e+-]+)[ ,]+(-?[\d.e+-]+)/.exec(first?.getAttribute('transform') ?? '')
      k.svg = { play: steps(svg), dx: -(at ? +at[1] : 0), dy: -(at ? +at[2] : 0), of }
      mark.late = false
      this.changed(mark)
    }).catch(err => { mark.late = false; console.warn('ink: not drawn', e.type, err) })
    return mark
  }
}

/** An element without what does not show, or only says where it is. */
const shape = ({ x, y, version, versionNonce, updated, index, boundElements, groupIds, customData, ...e }: any) => e

/** Excalidraw's corner radius for a picture. */
function corner(e: any) {
  const s = Math.min(e.width, e.height)
  return e.roundness.type === 3 ? Math.min(s * .25, e.roundness.value ?? 32) : s * .25
}

function frame(e: any): Mark {
  const box = grow(boxOfEl(e), 40)
  return { id: e.id, box, look: '', cost: 20, paint: (g, px) => {
    g.translate(e.x - box[0], e.y - box[1])
    g.strokeStyle = '#bbb'; g.lineWidth = 3 * px
    g.beginPath(); g.roundRect(0, 0, e.width, e.height, 18 * px); g.stroke()
    g.fillStyle = '#999'; g.font = `${36 * px}px sans-serif`; g.textBaseline = 'alphabetic'; g.fillText(e.name ?? 'Frame', 0, -14 * px)
  } }
}
