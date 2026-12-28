import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getStroke } from 'perfect-freehand'
import type { XY } from '../core/geom.ts'
import { FLAT, SPAN, WIRE, isWire, lineOf, outline, pressureFor, smooth, traceLine, widest, widthAt, type Ink, type Pen } from './stroke.ts'

let seed = 7
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
/** A made-up scribble: a walk that turns, with sharp corners now and then. */
const scribble = (n: number, step: number): XY[] => {
  let x = 0, y = 0, a = rnd() * 6
  return Array.from({ length: n }, () => {
    const p: XY = [x, y]
    a += (rnd() - .5) * .9 + (rnd() < .06 ? Math.PI * .8 : 0)
    x += Math.cos(a) * step * rnd() * 2; y += Math.sin(a) * step * rnd() * 2
    return p
  })
}
/** What Excalidraw asks perfect-freehand for. */
const theirs = (e: Ink) => getStroke(e.simulatePressure ? e.points as any : e.points.map((p, i) => [...p, e.pressures![i]]), {
  simulatePressure: e.simulatePressure, size: e.strokeWidth * 4.25, thinning: .6, smoothing: .5, streamline: .5,
  easing: t => Math.sin(t * Math.PI / 2), last: true })

test('pressure strokes have the outline Excalidraw gives them', () => {
  for (let k = 0; k < 300; k++) {
    const points = scribble(1 + rnd() * 60 | 0, [.3, 2, 9][k % 3]), sim = k % 4 === 0
    const e: Ink = { points, pressures: sim ? [] : points.map(() => k % 5 ? rnd() : FLAT), simulatePressure: sim,
      strokeWidth: [.35, 1, 4, 14][k % 4 + (k % 7 === 0 ? 0 : 0)] }
    const a = outline(e), b = theirs(e) as XY[]
    assert.equal(a.length, b.length, `stroke ${k}: ${points.length} points`)
    a.forEach((p, i) => assert.ok(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 1e-6, `stroke ${k}, point ${i}`))
  }
})

test('widths: the flat pressure is as wide as a constant stroke, and pressures give back their width', () => {
  assert.ok(Math.abs(widthAt(FLAT) - WIRE) < .001)
  for (const w of [2.7, 4, 6, 8]) assert.ok(Math.abs(widthAt(pressureFor(w)) - w) < 1e-9)
  assert.ok(Math.abs(pressureFor(1)) < 1e-9 && Math.abs(pressureFor(99) - 1) < 1e-9)      // out of reach: the nearest
  assert.equal(widest({ points: [[0, 0]], pressures: [0, 1], strokeWidth: 2 }), SPAN[1] * 2)
  assert.ok(isWire({ points: [], strokeWidth: 1, strokeOptions: { variability: 'constant' } }))
  assert.ok(isWire({ points: [], pressures: [FLAT, FLAT], strokeWidth: 1 }))
  assert.ok(!isWire({ points: [], pressures: [FLAT, .5], strokeWidth: 1 }) && !isWire({ points: [], pressures: [], strokeWidth: 1 }))
})

test('the line of a stroke starts and ends on its first and last points', () => {
  const pts = scribble(40, 4), l = lineOf({ points: pts, strokeWidth: 1, strokeOptions: { variability: 'constant', streamline: .2 } })
  assert.deepEqual(l[0], pts[0]); assert.deepEqual(l.at(-1), pts.at(-1))
  assert.deepEqual(smooth([[0, 0], [10, 0], [20, 0]], .5), [[0, 0], [5, 0], [12.5, 0]])
  assert.deepEqual(smooth([[1, 1], [1, 1]], .5, true), [[1, 1]])
})

test('a traced line keeps its ends whatever is skipped, and a point becomes a dot', () => {
  const log: number[][] = [], pen: Pen = { moveTo: (...a) => log.push(a), lineTo: (...a) => log.push(a),
    quadraticCurveTo: (...a) => log.push(a), closePath() {} }
  traceLine(pen, [[5, 5], [6, 5], [7, 5], [8, 5], [30, 5]], 5, 5, 10)
  assert.deepEqual(log[0], [0, 0]); assert.deepEqual(log.at(-1)!.slice(-2), [25, 0]); assert.equal(log.length, 2)
  log.length = 0; traceLine(pen, [[3, 4]]); assert.deepEqual(log, [[3, 4], [3, 4]])
})
