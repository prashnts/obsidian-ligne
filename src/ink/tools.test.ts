import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PREFS, SLOTS, prefs } from './tools.ts'

const at = (p: ReturnType<typeof prefs>, id: string) => p.slots.find(s => s.id === id)!
const was = (pen: number) => ({ tool: 'nib', slots: SLOTS.map(({ px, ...s }) => s.id === 'pen' ? { ...s, width: pen, sizes: [.5, 1, 1.5, 7], color: '#bb3e45' } : s) })

test('saved tools: first defaults give way, a chosen weight stays, lines keep their width', () => {
  assert.deepEqual([at(prefs(null), 'pen').width, at(prefs(null), 'pen').px], [1, true])
  const p = prefs(was(.5))
  assert.deepEqual([at(p, 'pen').width, at(p, 'pen').px, at(p, 'pen').color, p.tool, p.v], [1, true, '#bb3e45', 'nib', PREFS.v])
  assert.equal(at(prefs(was(1.5)), 'pen').width, 1.5)
  assert.equal(at(prefs({ ...was(.5), v: 3 }), 'pen').width, .5)
  assert.equal(at(prefs({ v: 3, slots: [{ ...at(p, 'pen'), px: false }] }), 'pen').px, false)
})
