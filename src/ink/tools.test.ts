import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PREFS, SLOTS, prefs } from './tools.ts'

const at = (p: ReturnType<typeof prefs>, id: string) => p.slots.find(s => s.id === id)!
const was = (pen: number) => ({ tool: 'nib', slots: SLOTS.map(s => s.id === 'pen' ? { ...s, width: pen, sizes: [.5, 1, 1.5, 7], color: '#bb3e45' } : s) })

test('saved tools: the first, too thick pen gives way, a chosen weight stays', () => {
  assert.equal(at(prefs(null), 'pen').width, .5)
  const p = prefs(was(1))
  assert.deepEqual([at(p, 'pen').width, at(p, 'pen').color, p.tool, p.v], [.5, '#bb3e45', 'nib', PREFS.v])
  assert.equal(at(prefs(was(1.5)), 'pen').width, 1.5)
  // chosen since: 1 stays 1
  assert.equal(at(prefs({ ...was(1), v: 2 }), 'pen').width, 1)
})
