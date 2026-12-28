// Guides while things are moved: their sides and middle line up with those of the others.
import type { XY } from '../core/geom.ts'
import type { Box } from './view.ts'

/** Moves box by at most tol each way so that it lines up; the lines to show for it. */
export function lineUp(box: Box, others: readonly Box[], tol: number): { d: XY, lines: [XY, XY][] } {
  const d: XY = [0, 0], lines: [XY, XY][] = []
  for (const i of [0, 1] as const) {
    const j = 1 - i, mine = [(box[i] + box[i + 2]) / 2, box[i], box[i + 2]]
    let best = tol, at = NaN
    // a middle goes with a middle, a side with any side
    others.forEach(o => mine.forEach((v, m) => (m ? [o[i], o[i + 2]] : [(o[i] + o[i + 2]) / 2]).forEach(u => {
      if (Math.abs(u - v) < best - 1e-9) { best = Math.abs(u - v); d[i] = u - v; at = u }
    })))
    if (Number.isNaN(at)) continue
    const on = others.filter(o => [o[i], o[i + 2], (o[i] + o[i + 2]) / 2].some(u => Math.abs(u - at) < 1e-6))
    const from = Math.min(box[j], ...on.map(o => o[j])), to = Math.max(box[j + 2], ...on.map(o => o[j + 2]))
    lines.push(i ? [[from, at], [to, at]] : [[at, from], [at, to]])
  }
  return { d, lines }
}
