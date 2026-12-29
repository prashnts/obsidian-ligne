import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dist, type XY } from '../core/geom.ts'
import { leadOf, led, lens, lenses, onIt, partOf, ringOf, room, whole } from './lens.ts'

const at = { c: [0, 0] as XY, r: 20, C: [200, 0] as XY, R: 60 }, look = { color: '#474444', px: 1, z: .5, paper: '#ffffff', fileId: 'f', light: .4 }
const near = (a: number, b: number, msg = '') => assert.ok(Math.abs(a - b) < 1e-6, `${msg} ${a} ≠ ${b}`)
const ink = (id: string, p: XY[]) => ({ id, type: 'freedraw', x: p[0][0], y: p[0][1], width: 0, height: 0, angle: 0, strokeWidth: 1, points: p.map(q => [q[0] - p[0][0], q[1] - p[0][1]]) })

test('a circle drawn by hand is one, a tap makes a small one', () => {
  const { c, r } = ringOf([[0, 0], [60, 10], [100, 50], [50, 90], [4, 40]], 1); assert.deepEqual([c, r], [[50, 45], 50])
  assert.deepEqual(ringOf([[7, 8]], .5), { c: [7, 8], r: 72 })
})

test('its parts are plain elements, and are found again', () => {
  const els = lens({}, at, look), [l] = lenses(els)
  assert.deepEqual(els.map(e => e.type), ['ellipse', 'line', 'ellipse', 'image']); assert.equal(els[3].opacity, 40); assert.equal(els[2].groupIds[0], els[3].groupIds[0]); assert.deepEqual(els[0].groupIds, [])
  assert.deepEqual([l.c, l.r, l.C, l.R], [at.c, at.r, at.C, at.R]); near(els[0].strokeWidth, 2)
  assert.equal(whole(els, [els[2].id]).size, 4); assert.equal(lenses(els.slice(1)).length, 0)
})

test('the line runs from rim to rim, also after one of them moved; it never has no length', () => {
  const els = lens({}, at, look), moved = els.map((e, i) => i === 0 ? { ...e, x: e.x + 30, y: e.y - 90 } : e), out = led(moved, new Set([els[0].id])), l = out.find(e => partOf(e)?.as === 'lead')!
  const a: XY = [l.x, l.y], b: XY = [l.x + l.points[1][0], l.y + l.points[1][1]]
  near(dist(a, [30, -90]), 20); near(dist(b, [200, 0]), 60); assert.ok(l.version > els[1].version)
  assert.equal(led(els, new Set(['other'])), els)
  assert.ok(dist(...leadOf({ ...at, C: [30, 0] })) >= .5)
})

test('what was drawn on it: over it and inside', () => {
  const els = lens({}, at, look), on = ink('on', [[180, 0], [200, 10], [220, 0]]), out = ink('out', [[230, 0], [300, 0], [360, 0]]), below = ink('below', [[190, 0], [210, 0]])
  assert.deepEqual(onIt([below, ...els, on, out], lenses(els)[0]), ['on'])
})

test('it goes where there is room', () => {
  const free: [number, number, number, number] = [50, 0, 650, 900]
  // the right half of the screen is full: not there
  const { C, R } = room([330, 450], 40, free, ([x], r) => x + r > 340 ? 1 : 0)
  assert.ok(C[0] + R <= 340 && C[0] - R >= 50, String(C)); assert.ok(dist(C, [330, 450]) > R + 40); assert.ok(R >= 95)
})
