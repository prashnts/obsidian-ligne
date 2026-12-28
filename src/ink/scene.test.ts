import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Scene } from './scene.ts'

const el = (id: string) => ({ id, version: 1, isDeleted: false })
function app(ids: string[]) {
  let els: any[] = ids.map(el)
  const steps: string[] = []
  const show = () => els.map(e => e.id + (e.isDeleted ? '-' : '')).join(' ')
  return { steps, show, set: (x: any[]) => { els = x }, api: { getSceneElements: () => els.filter(e => !e.isDeleted), getSceneElementsIncludingDeleted: () => els,
    updateScene: (s: any) => { els = s.elements; steps.push(show()) }, getAppState: () => ({}), onChange: () => () => {}, setActiveTool() {} } as any }
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

test('changes show at once, reach Excalidraw one by one, and never while the pen is down', async () => {
  const a = app(['a']); let pen = true, seen = 0
  const s = new Scene(a.api, () => seen++, () => pen)
  s.change(els => [...els, el('b')]); s.change(els => [...els, el('c')])
  assert.deepEqual(s.els.map(e => e.id), ['a', 'b', 'c']); assert.equal(seen, 3)
  await wait(150); assert.deepEqual(a.steps, [])
  pen = false; await s.settle()
  assert.deepEqual(a.steps, ['a b', 'a b c']); assert.ok(s.settled)
})

test('what is taken out stays in its place, deleted; a changed element gets a newer version', () => {
  const a = app(['a', 'b', 'c']), s = new Scene(a.api, () => {}, () => false)
  s.change(els => els.filter(e => e.id !== 'b')); s.change(els => els.map(e => e.id === 'c' ? { ...e, x: 1 } : e)); s.flush()
  assert.deepEqual(a.steps, ['a b- c'])
  assert.equal(a.api.getSceneElements()[1].version, 2)
})

test('a change from elsewhere comes under those still waiting', () => {
  const a = app(['a']), s = new Scene(a.api, () => {}, () => true)
  s.change(els => [...els, el('mine')]); a.set([el('a'), el('theirs')]); s.refresh()
  assert.deepEqual(s.els.map(e => e.id), ['a', 'theirs', 'mine'])
  s.flush(); assert.equal(a.show(), 'a theirs mine')
})
