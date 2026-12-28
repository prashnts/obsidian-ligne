import assert from 'node:assert/strict'
import { test } from 'node:test'
import { onGrid, spacing, type Grid } from './paper.ts'

test('a grid keeps its lines a readable distance apart at any zoom', () => {
  const g: Grid = { kind: 'squares', size: 20 }
  for (let z = .02; z < 60; z *= 1.07) {
    const px = spacing(g, z).step * z
    assert.ok(px >= 11 && px < 125, `${px} px at ${z}`)
  }
  assert.equal(spacing(g, 1).step, 20); assert.equal(spacing(g, .3).step, 100)
})

test('points on the grid', () => {
  assert.deepEqual(onGrid([31, 9], { kind: 'dots', size: 20 }, 1), [40, 0])
  assert.deepEqual(onGrid([31, 9], { kind: 'none', size: 20 }, 1), [31, 9])
  const [x, y] = onGrid([18, 11], { kind: 'iso', size: 20 }, 1)
  assert.ok(Math.abs(x - 17.3205) < 1e-3 && y === 10)
})
