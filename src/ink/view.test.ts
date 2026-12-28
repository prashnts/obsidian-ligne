import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from '../core/geom.ts'
import { boxOf, fit, join, meet, moved, seen, toScene, toScreen, type Cam } from './view.ts'

const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} ≠ ${b}`))

test('screen and scene are each other\'s inverse', () => {
  const c: Cam = { x: 120, y: -40, z: .3 }
  near(toScene(c, toScreen(c, [17, 9])), [17, 9])
})

test('the point under the fingers stays under them', () => {
  const c: Cam = { x: 5, y: 7, z: 1.5 }, from: XY = [100, 80], to: XY = [130, 60], d = moved(c, from, to, 2)
  near(toScene(d, to), toScene(c, from)); assert.equal(d.z, 3)
  // at the end of the zoom range too
  const e = moved(c, from, from, 1e6)
  near(toScene(e, from), toScene(c, from)); assert.equal(e.z, 60)
})

test('fit shows the whole box, centred', () => {
  const b = boxOf([[0, 0], [1000, 100]]), c = fit(b, 500, 400, 0), s = seen(c, 500, 400)
  near(s, [0, -350, 1000, 450])
  assert.equal(fit([0, 0, 10, 10], 500, 400).z, 1)       // small drawings are not blown up
})

test('boxes', () => {
  assert.deepEqual(join([0, 0, 1, 1], [5, -1, 6, 0]), [0, -1, 6, 1])
  assert.ok(meet([0, 0, 2, 2], [1, 1, 3, 3]) && !meet([0, 0, 1, 1], [2, 0, 3, 1]))
})
