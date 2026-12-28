// What lies over a marker or a fill while it is drawn. The live canvas is on top of the drawing, so that is
// painted into the stroke there, as see-through as the stroke (P the drawing, M what is over it, a the
// stroke's opacity: a(M + (1 - m)C) + (1 - a)P is just what comes out when the stroke lies in between).
// So it looks from the first moment as it will once it is kept.
import { drawMarks, type Mark } from './raster.ts'
import { meet } from './view.ts'

const spare: HTMLCanvasElement[] = []

export class Above {
  private c?: HTMLCanvasElement
  private has = new Set<Mark>()
  private at = ''

  /** Paints `marks` (top first) over what is on the canvas, and only there. org: where scene (0, 0) is, s: px a unit, turned by a. */
  paint(live: CanvasRenderingContext2D, marks: readonly Mark[], org: readonly [number, number], s: number, a: number, dpr: number) {
    const { width: w, height: h } = live.canvas, at = [...org, s, a, w, h].join(' ')
    // a stroke only grows, so mostly there are only more of them; they go on top, unless one that is there lies over them
    const more = marks.filter(m => !this.has.has(m)).reverse(), rank = new Map(marks.map((m, i) => [m, i]))
    const afresh = at !== this.at || [...this.has].some(m => !rank.has(m) || more.some(n => rank.get(m)! < rank.get(n)! && !(n.look && n.look === m.look) && meet(m.box, n.box)))
    if (afresh) { this.at = at; this.has.clear(); this.c?.getContext('2d')!.reset() }
    if (afresh ? marks.length : more.length) {
      const c = this.c ??= spare.pop() ?? document.createElement('canvas')
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      drawMarks(c.getContext('2d')!, afresh ? [...marks].reverse() : more, s, ...org, a, dpr)
      this.has = new Set(marks)
    }
    if (!this.has.size) return
    live.save(); live.setTransform(1, 0, 0, 1, 0, 0); live.globalAlpha = 1; live.globalCompositeOperation = 'source-atop'
    live.drawImage(this.c!, 0, 0); live.restore()
  }

  free() {
    const c = this.c
    this.c = undefined; this.at = ''; this.has.clear()
    if (!c) return
    if (spare.length < 2) { c.getContext('2d')!.reset(); spare.push(c) } else c.width = c.height = 0
  }
}
