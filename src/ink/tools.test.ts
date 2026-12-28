import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PREFS, SLOTS, drew, prefs } from './tools.ts'

const at = (p: ReturnType<typeof prefs>, id: string) => p.slots.find(s => s.id === id)!
const was = (pen: number) => ({ tool: 'nib', slots: SLOTS.map(({ px, ...s }) => s.id === 'pen' ? { ...s, width: pen, sizes: [.5, 1, 1.5, 7], color: '#bb3e45' } : { ...s, color: s.id === 'marker' ? '#6dc1b3' : '#474444' }) })

test('saved tools: first defaults give way, a chosen weight stays, lines keep their width', () => {
  assert.deepEqual([at(prefs(null), 'pen').width, at(prefs(null), 'pen').px], [1, true])
  const p = prefs(was(.5))
  assert.deepEqual([at(p, 'pen').width, at(p, 'pen').px, p.tool, p.v], [1, true, 'nib', PREFS.v])
  assert.equal(at(prefs(was(1.5)), 'pen').width, 1.5)
  assert.equal(at(prefs({ ...was(.5), v: 3 }), 'pen').width, .5)
  assert.equal(at(prefs({ v: 3, slots: [{ ...at(p, 'pen'), px: false }] }), 'pen').px, false)
})

test('one colour for all tools: the pen\'s to begin with, the others\' beside it', () => {
  const p = prefs(was(1))
  assert.deepEqual([p.color, p.near], ['#bb3e45', ['#bb3e45', '#474444', '#6dc1b3', '#ffce2b']])
  assert.ok(p.slots.every(s => !('color' in s)))
  assert.equal(prefs({ v: 4, slots: SLOTS, color: '#123456' }).color, '#123456')
})

test('a colour drawn with takes the place of the oldest; the others stay where they are', () => {
  let p: any = { near: ['a', 'b', 'c', 'd'], last: ['b', 'a'] }
  p = { ...p, ...drew(p, 'x') }; assert.deepEqual(p.near, ['a', 'b', 'x', 'd'])
  p = { ...p, ...drew(p, 'y') }; assert.deepEqual(p.near, ['a', 'b', 'x', 'y'])
  p = { ...p, ...drew(p, 'b') }; assert.deepEqual(p.near, ['a', 'b', 'x', 'y'])
  p = { ...p, ...drew(p, 'z') }; assert.deepEqual([p.near, p.last.slice(0, 3)], [['z', 'b', 'x', 'y'], ['z', 'b', 'y']])
})
