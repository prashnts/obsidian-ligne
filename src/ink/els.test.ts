import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from '../core/geom.ts'
import { FILL, area, blank, boxOfAll, caught, copies, isInk, moveAll, moveEl, newId, pick, stroke, swap, together, under, wipe } from './els.ts'
import { boxOfEl, pointsOf } from './marks.ts'
import { FLAT, WIRE, isWire, widest } from './stroke.ts'

const look = { color: '#474444', width: 2, alpha: 1 }
const ink = (pts: XY[], o = {}) => stroke({}, pts, { ...look, ...o }, 1)
const box = (type: string, x: number, y: number, w: number, h: number, o = {}): any => ({ ...blank(), type, x, y, width: w, height: h, ...o })
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`)

test('a stroke is a plain freedraw element, as wide in old and new Excalidraws', () => {
  const e = ink([[10, 10], [20, 15], [30, 10]])
  assert.deepEqual([e.type, e.x, e.y, e.width, e.height], ['freedraw', 10, 10, 20, 5])
  assert.deepEqual(e.points, [[0, 0], [10, 5], [20, 0]]); assert.deepEqual(e.pressures, [FLAT, FLAT, FLAT])
  near(widest(e), 2); near(e.strokeWidth, 2 / WIRE); assert.ok(isWire(e) && e.strokeOptions.variability === 'constant')
  const n = stroke({}, [[0, 0], [5, 0], [9, 0]], look, 1, [1, .5, 0])
  assert.ok(!isWire(n) && !n.strokeOptions); near(widest(n), 2, .01)
  assert.equal(ink([[5, 5]]).points.length, 3)                 // a dot
  assert.equal(new Set(Array.from({ length: 500 }, newId)).size, 500)
})

test('a marker goes under the writing, over the picture and older markers', () => {
  const img = box('image', 0, 0, 100, 100), old = ink([[0, 50], [100, 50]], { alpha: .3 }), pen = ink([[10, 50], [90, 52]]), far = ink([[500, 500], [510, 510]])
  assert.equal(under([img, old, pen, far], [20, 40, 60, 60]).at, 2)
  assert.equal(under([pen, img], [20, 40, 60, 60]).at, 2)         // the picture hides that ink anyway
  assert.equal(under([far, pen], [20, 40, 60, 60]).at, 1)
  assert.equal(under([far, pen], [900, 900, 950, 950]).at, 2)
  assert.deepEqual(under([img, old, pen, far], [20, 40, 60, 60]).over, [pen])
  const full = ink([[0, 50], [100, 50]], { low: true })          // a marker at 100 % is still one
  assert.equal(under([full, pen], [20, 40, 60, 60]).at, 1)
  assert.equal(under([img, old, pen], [20, 40, 60, 60], FILL).at, 1) // a fill: under the markers too
})

test('the rubber cuts strokes, leaves the rest and what is locked', () => {
  const a = ink([[0, 0], [100, 0]]), b = ink([[0, 30], [100, 30]]), c = { ...ink([[50, -20], [50, 20]]), locked: true }
  const w = wipe([a, b, c], [50, -5], [50, 5], 4)
  assert.deepEqual([...w.keys()], [a.id])
  const [l, r] = w.get(a.id)!
  assert.equal(l.id, a.id); assert.notEqual(r.id, a.id); assert.equal(l.pressures.length, l.points.length)
  near(pointsOf(l).at(-1)![0], 45.5, 1e-3); near(pointsOf(r)[0][0], 54.5, 1e-3)
  assert.equal(swap([a, b], w).length, 3)
  assert.deepEqual(wipe([a], [50, 0], [50, 0], 4, true).get(a.id), [])
  // a turned stroke is cut where it is seen
  const t = { ...a, angle: Math.PI / 2 }, v = wipe([t], [50, -30], [50, -30], 3).get(a.id)!
  assert.equal(v.length, 2); assert.equal(v[0].angle, 0); near(pointsOf(v[0])[0][0], 50)
})

test('picking: what is on top, lines near by, things in a shape before the shape', () => {
  const r = box('rectangle', 0, 0, 100, 100), t = box('text', 40, 40, 20, 10), l = ink([[0, 80], [100, 80]])
  assert.equal(pick([t, r], [50, 45], 3), t); assert.equal(pick([t, r], [20, 20], 3), r); assert.equal(pick([l, r], [50, 82], 3), l)
  assert.equal(pick([r], [300, 20], 3), undefined); assert.equal(pick([{ ...r, locked: true }], [20, 20], 3), undefined)
})

test('a lasso takes what is mostly inside', () => {
  const a = ink([[10, 10], [20, 20], [30, 10]]), b = ink([[10, 10], [300, 10], [600, 10]]), i = box('image', 5, 5, 40, 40)
  assert.deepEqual(caught([a, b, i], [[0, 0], [50, 0], [50, 50], [0, 50]]), [a.id, i.id])
})

test('moving: turned and scaled about a point, ink keeps its look', () => {
  const a = ink([[0, 0], [10, 0]]), m = moveEl(a, { c: [0, 0], a: Math.PI / 2, k: 2, d: [5, 0] }), p = pointsOf(m)
  near(p[0][0], 5); near(p[0][1], 0); near(p[1][0], 5); near(p[1][1], 20); near(widest(m), 4)
  const t = moveEl(box('text', 0, 0, 40, 20, { fontSize: 16 }), { c: [0, 0], a: 0, k: 1.5, d: [0, 0] })
  assert.deepEqual([t.x, t.y, t.width, t.height, t.fontSize], [0, 0, 60, 30, 24])
  near(boxOfAll([a])[1], -1)
})

test('groups and labels go together; arrows stay tied', () => {
  const r = box('rectangle', 0, 0, 100, 50, { groupIds: ['g'] }), t = box('text', 10, 10, 20, 10, { containerId: r.id }), s = box('ellipse', 200, 0, 20, 20, { groupIds: ['g'] })
  const arrow = box('arrow', 100, 25, 200, 0, { points: [[0, 0], [200, 0]], startBinding: { elementId: r.id }, endBinding: null })
  const ids = together([r, t, s, arrow], [t.id])
  assert.deepEqual([...ids].sort(), [r.id, t.id].sort()); assert.equal(together([r, t, s], [s.id]).size, 3)
  const m = moveAll([r, t, s, arrow], ids, { c: [0, 0], a: 0, k: 1, d: [0, 40] })
  assert.equal(m.size, 3); assert.deepEqual(pointsOf(m.get(arrow.id)![0]), [[100, 65], [300, 25]])
  const [c, d] = copies([r, t], [10, 10])
  assert.equal(d.containerId, c.id); assert.notEqual(c.id, r.id); assert.notEqual(c.groupIds[0], 'g'); assert.equal(d.id.length, 8)
})

test('an area closes itself', () => {
  const e = area({}, [[0, 0], [10, 0], [10, 10]], look, 1)
  assert.deepEqual(e.points.at(-1), [0, 0]); assert.equal(e.backgroundColor, look.color); assert.ok(!isInk(e)); assert.deepEqual(boxOfEl(e), [0, 0, 10, 10])
})

test('round things are picked where they are, not in the corners of their box; locked ones only when asked for', () => {
  const o = { angle: 0, strokeWidth: 1, isDeleted: false, backgroundColor: 'transparent' }
  const ring = { ...o, id: 'ring', type: 'ellipse', x: 0, y: 0, width: 100, height: 100 }, disc = { ...o, id: 'disc', type: 'ellipse', x: 85, y: 40, width: 100, height: 100, backgroundColor: '#fff' }
  // on the ring, and in the disc's box but not in the disc
  assert.equal(pick([ring, disc], [99.8, 45.6], 5)?.id, 'ring'); assert.equal(pick([ring, disc], [135, 90], 5)?.id, 'disc'); assert.equal(pick([ring], [8, 8], 5), undefined)
  const wide = { ...o, id: 'wide', type: 'ellipse', x: 0, y: 0, width: 200, height: 40, angle: Math.PI / 2 }
  assert.equal(pick([wide], [100, -78], 4)?.id, 'wide'); assert.equal(pick([wide], [3, 20], 4), undefined)
  const shut = { ...disc, id: 'shut', locked: true }
  assert.equal(pick([ring, shut], [135, 90], 5), undefined); assert.equal(pick([ring, shut], [135, 90], 5, true)?.id, 'shut')
})
