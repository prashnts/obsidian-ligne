import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dist, type XY } from '../core/geom.ts'
import { cut, inside, length, to, within } from './cut.ts'
import { SPAN, widthAt } from './stroke.ts'
import { Trace, corners, level, nib, nibPressures, rounded, shaped } from './trace.ts'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)
/** A pen going along f for ms, its samples 240 a second in thirds of a px. */
const draw = (f: (t: number) => XY, ms: number, z = 1) => {
  const at = (t: number): XY => { const p = f(t); return [Math.round(p[0] * z * 3) / 3 / z, Math.round(p[1] * z * 3) / 3 / z] }
  const tr = new Trace(at(0), 0)
  for (let t = 1000 / 240; t <= ms; t += 1000 / 240) tr.add(at(t), t, z)
  return tr
}

test('a stroke is truer than its samples', () => {
  const f = (t: number): XY => [Math.cos(t / 60) * 6 + t / 20, Math.sin(t / 60) * 6], l = draw(f, 600).line()
  const truth = Array.from({ length: 2400 }, (_, i) => f(i / 4))
  const rms = Math.sqrt(l.reduce((s, p) => s + to(p, truth) ** 2, 0) / l.length)
  assert.ok(rms < .09, `rms ${rms}`)
  assert.ok(l.length < 200)
})

test('it does not change behind the pen, and starts and ends on it', () => {
  const f = (t: number): XY => [t / 5, Math.sin(t / 30) * 8], a = draw(f, 300), then = a.line()
  for (let t = 301; t < 400; t += 4) a.add(f(t), t, 1)
  const now = a.line()
  then.slice(0, -2).forEach((p, i) => near(dist(p, now[i]), 0, 1e-9, `point ${i}`))
  assert.deepEqual(now.at(-1), a.end); near(dist(now[0], f(0)), 0, .25)
  assert.deepEqual(new Trace([3, 4], 0).line(), [[3, 4]])
})

test('the same hand at any zoom gives the same number of points', () => {
  const f = (t: number): XY => [t / 5, Math.sin(t / 30) * 8]
  const a = draw(f, 400).line().length, b = draw(t => f(t).map(v => v / .3) as XY, 400, .3).line().length
  near(a, b, 3)
})

test('a nib thins when it goes faster, within what Excalidraw can draw', () => {
  const slow = draw(t => [t / 20, 0], 600), fast = draw(t => [t * 3, 0], 100), n = slow.line().length, m = fast.line().length
  const a = slow.widths(n), b = fast.widths(m)
  assert.equal(a.length, n); assert.ok(a.at(-1)! > .9 && b.at(-1)! < .3)
  near(widthAt(nibPressures([1])[0]) * nib(4), 4, .01); near(widthAt(nibPressures([0])[0]) * nib(4), 4 * SPAN[0] / SPAN[1], .01)
})

test('numbers in the file are short, but fine enough for the zoom', () => {
  assert.deepEqual(rounded([[1.23456789, 2]], .3), [[1.23, 2]])
  assert.deepEqual(rounded([[1.23456789, 2]], 20), [[1.235, 2]])
})

const wobble = (p: XY, i: number, by = 1.5): XY => [p[0] + Math.sin(i * 1.7) * by, p[1] + Math.cos(i * 2.3) * by]
const along = (path: XY[], n = 40) => path.slice(1).flatMap((b, i) => Array.from({ length: n }, (_, k): XY =>
  [path[i][0] + (b[0] - path[i][0]) * k / n, path[i][1] + (b[1] - path[i][1]) * k / n])).concat([path.at(-1)!]).map((p, i) => wobble(p, i))

test('held: a line, level when nearly level', () => {
  const s = shaped(along([[0, 0], [200, 6]]), 1)!
  assert.equal(s.kind, 'line'); near(s.pts[1][1], s.pts[0][1], 1e-6)
  const t = shaped(along([[0, 0], [200, 60]]), 1)!
  near(t.pts[1][1], 60, 3)
})

test('held: boxes, triangles, circles, legs; handwriting stays', () => {
  const box = shaped(along([[0, 0], [160, 5], [158, 90], [-4, 88], [2, 3]]), 1)!
  assert.equal(box.kind, 'polygon'); assert.equal(box.pts.length, 5)
  box.pts.slice(1).forEach((b, i) => near(Math.min(Math.abs(b[0] - box.pts[i][0]), Math.abs(b[1] - box.pts[i][1])), 0, 1e-6, 'level'))
  const tri = shaped(along([[0, 0], [100, 80], [-60, 90], [1, 2]]), 1)!
  assert.equal(tri.kind, 'polygon'); assert.equal(tri.pts.length, 4)
  const ring = shaped(Array.from({ length: 90 }, (_, i) => wobble([Math.cos(i / 14) * 60, Math.sin(i / 14) * 57], i)), 1)!
  assert.equal(ring.kind, 'ellipse')
  const w = Math.max(...ring.pts.map(p => p[0])) - Math.min(...ring.pts.map(p => p[0])), h = Math.max(...ring.pts.map(p => p[1])) - Math.min(...ring.pts.map(p => p[1]))
  near(w, h, .5, 'round')
  const oval = shaped(Array.from({ length: 90 }, (_, i) => wobble([Math.cos(i / 14) * 90, Math.sin(i / 14) * 40], i)), 1)!
  assert.equal(oval.kind, 'ellipse')
  const legs = shaped(along([[0, 0], [100, 4], [103, 80], [200, 82]]), 1)!
  assert.equal(legs.kind, 'path'); assert.equal(legs.pts.length, 4); near(legs.pts[0][1], legs.pts[1][1], 1e-6)
  const loops = Array.from({ length: 200 }, (_, i): XY => [i * .6 + Math.sin(i / 5) * 12, Math.cos(i / 5) * 12])
  assert.equal(shaped(loops, 1), undefined)
  assert.equal(shaped([[0, 0], [1, 1], [2, 0]], 1), undefined)
})

test('corners and level', () => {
  assert.deepEqual(corners([[0, 0], [5, .1], [10, 0], [10, 10]], 1), [[0, 0], [10, 0], [10, 10]])
  const p = level([0, 0], [100, 2]); near(p[1], 0, 1e-9); assert.deepEqual(level([0, 0], [100, 30]), [100, 30])
})

test('the eraser leaves what it did not touch', () => {
  const line: XY[] = [[0, 0], [100, 0]], w = within([0, 0], [100, 0], [50, -10], [50, 10], 5)!
  near(w[0], .45, 1e-6); near(w[1], .55, 1e-6)
  const c = cut(line, [50, -10], [50, 10], 5, [.2, .8])!
  assert.equal(c.length, 2); near(c[0].pts[1][0], 45, 1e-4); near(c[1].pts[0][0], 55, 1e-4)
  assert.deepEqual(c.map(x => x.v.length), [2, 2])
  assert.equal(cut(line, [50, 20], [50, 40], 5), undefined)
  assert.deepEqual(cut(line, [0, 0], [100, 0], 5), [])                    // all of it
  const end = cut(line, [100, 0], [100, 0], 10)!
  assert.equal(end.length, 1); near(end[0].pts.at(-1)![0], 90, 1e-4)
  // a crossing between two far points, and a stroke that crosses twice
  const u = cut([[0, 0], [100, 0], [100, 40], [0, 40]], [50, -10], [50, 60], 4)!
  assert.equal(u.length, 3); near(u.reduce((s, x) => s + length(x.pts), 0), 240 - 16, .01)
  assert.deepEqual(cut([[3, 3]], [0, 0], [6, 6], 1), []); assert.equal(cut([[3, 9]], [0, 0], [6, 0], 1), undefined)
})

test('inside a lasso', () => {
  const l: XY[] = [[0, 0], [10, 0], [10, 10], [5, 4], [0, 10]]
  assert.ok(inside([2, 5], l) && !inside([5, 8], l) && !inside([12, 5], l))
})
