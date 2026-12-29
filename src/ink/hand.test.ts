import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from '../core/geom.ts'
import { Hand, type Kind } from './hand.ts'

/** A hand on a table: plays touches, writes down what comes out. The view's zoom and offset add up. */
function table(o: { fingers?: boolean, hold?: boolean, grab?: boolean } = {}) {
  const log: string[] = [], cam = { x: 0, y: 0, k: 1, a: 0 }, before = { x: 0, y: 0, k: 1, a: 0 }
  let now = 0, timers: { at: number, f: () => void }[] = []
  const hand = new Hand({
    start: () => log.push('start'), move: () => log.push('move'), end: () => log.push('end'), drop: () => log.push('drop'),
    camera: (a, b, k, turn) => { cam.x += b[0] - a[0]; cam.y += b[1] - a[1]; cam.k *= k; cam.a += turn; log.push('camera') },
    glide: v => { if (v) log.push(`glide ${v.map(Math.round)}`); else if (log.at(-1) !== 'still') { log.push('still'); Object.assign(before, cam) } },
    back: () => { Object.assign(cam, before); log.push('back') },
    tap: n => log.push('tap ' + n), hold: () => { log.push('hold'); return !!o.hold }, forget: () => log.push('forget'), grab: () => !!o.grab,
    drag: (_a, _b, done) => log.push(done ? 'dropped' : 'drag'),
  }, (ms, f) => { const x = { at: now + ms, f }; timers.push(x); return () => { timers = timers.filter(y => y !== x) } })
  hand.fingers = !!o.fingers
  const pass = (t: number) => { now = t; for (const x of timers.filter(y => y.at <= t)) { timers = timers.filter(y => y !== x); x.f() } }
  const kind = (id: number): Kind => id === 0 ? 'pen' : 'touch'
  return {
    log, cam, hand,
    down: (id: number, at: XY, t: number, r?: number) => { pass(t); hand.down({ id, kind: kind(id), at, t, r }) },
    move: (id: number, at: XY, t: number) => { pass(t); hand.move({ id, kind: kind(id), at, t }) },
    up: (id: number, at: XY, t: number) => { pass(t); hand.up({ id, kind: kind(id), at, t }) },
    pass, count: (s: string) => log.filter(x => x === s).length,
  }
}

test('the pen draws, and the palm that comes while it does changes nothing', () => {
  const h = table()
  h.down(0, [300, 300], 0)
  for (let i = 1; i < 30; i++) {
    h.move(0, [300 + i * 5, 300], i * 8)
    if (i === 5) h.down(1, [430, 480], 41)
    if (i === 6) h.down(2, [470, 520], 49)
    if (i > 6) { h.move(1, [430 + i * 3, 480], i * 8 + 1); h.move(2, [470 + i * 3, 520], i * 8 + 2) }
  }
  h.up(0, [450, 300], 240)
  assert.deepEqual([h.count('start'), h.count('move'), h.count('end'), h.count('drop'), h.count('camera')], [1, 29, 1, 0, 0])
  // it stays a palm until it lifts, and the next stroke starts at once though it is there
  h.move(1, [600, 480], 260); h.down(0, [320, 330], 300); h.up(0, [330, 330], 340)
  assert.equal(h.count('camera'), 0); assert.equal(h.count('end'), 2)
})

test('a palm that lands and slides before the pen: the view goes back', () => {
  const h = table()
  h.down(1, [450, 500], 0)
  h.move(1, [450, 520], 60); h.move(1, [452, 535], 120)
  assert.notEqual(h.cam.y, 0)
  h.down(0, [300, 300], 180)
  assert.equal(h.cam.y, 0); assert.ok(h.log.includes('back')); assert.equal(h.log.at(-1), 'start')
  h.move(1, [452, 600], 200)
  assert.equal(h.cam.y, 0)
})

test('one finger pans, after a few px, and the view glides on when thrown', () => {
  const h = table()
  h.down(1, [100, 100], 0); h.move(1, [103, 100], 10)
  assert.equal(h.count('camera'), 0)
  for (let i = 1; i <= 10; i++) h.move(1, [103 + i * 16, 100], 10 + i * 8)
  h.up(1, [263, 100], 92)
  assert.ok(h.cam.x > 130 && h.cam.x <= 163); assert.equal(h.log.at(-1), 'glide 2,0')
  // held still before it lifts: no gliding
  h.down(1, [100, 100], 2000); h.move(1, [180, 100], 2010); h.up(1, [180, 100], 2200)
  assert.equal(h.log.at(-1), 'still')
})

test('two fingers zoom about their middle; lifting one makes no jump', () => {
  const h = table()
  h.down(1, [200, 300], 0); h.down(2, [300, 300], 20)
  for (let i = 1; i <= 20; i++) { h.move(1, [200 - i * 5, 300], 20 + i * 8); h.move(2, [300 + i * 5, 300], 22 + i * 8) }
  assert.ok(h.cam.k > 2.4 && h.cam.k < 3, `zoom ${h.cam.k}`)
  assert.ok(Math.abs(h.cam.x) < 6, `drift ${h.cam.x}`)
  const { ...then } = h.cam
  h.up(1, [100, 300], 200); h.move(2, [408, 304], 210); h.up(2, [408, 304], 215)
  assert.deepEqual(h.cam, then); assert.equal(h.log.at(-1), 'still')
})

test('two fingers side by side pan without zooming', () => {
  const h = table()
  h.down(1, [200, 300], 0); h.down(2, [260, 300], 15)
  for (let i = 1; i <= 20; i++) { h.move(1, [200, 300 + i * 6], 20 + i * 8); h.move(2, [260 + i % 3, 300 + i * 6], 22 + i * 8) }
  assert.equal(h.cam.k, 1); assert.ok(h.cam.y > 100)
})

test('the other hand zooms while the pen draws, and the stroke goes on', () => {
  const h = table()
  h.down(1, [560, 700], 0)                                  // the palm, right of and below the pen
  h.down(0, [400, 400], 100); h.move(0, [404, 400], 110)
  h.down(2, [120, 420], 300); h.down(3, [200, 520], 330)
  for (let i = 1; i <= 12; i++) {
    h.move(2, [120 - i * 4, 420 - i * 4], 330 + i * 8); h.move(3, [200 + i * 2, 520 + i * 4], 331 + i * 8); h.move(0, [404 + i, 400], 332 + i * 8)
  }
  assert.ok(h.cam.k > 1.3, `zoom ${h.cam.k}`)
  h.up(2, [70, 370], 450); h.up(3, [230, 570], 460); h.up(0, [420, 400], 500)
  assert.deepEqual([h.count('start'), h.count('end'), h.count('drop')], [1, 1, 0])
})

test('a finger of the other hand alone, or a thumb on the edge, does nothing while drawing', () => {
  const h = table()
  h.down(2, [4, 500], 0)                                    // holds the device
  h.down(0, [300, 300], 2000); h.down(3, [80, 300], 2100); h.move(3, [140, 380], 2150); h.up(0, [310, 300], 2300)
  assert.equal(h.count('camera'), 0)
  // the thumb still there, another finger pans later: a pan, no zoom
  h.up(3, [140, 380], 2400); h.down(4, [300, 500], 4000); h.move(4, [300, 540], 4020); h.move(4, [300, 580], 4040)
  assert.equal(h.cam.k, 1); assert.ok(h.cam.y > 30)
})

test('taps: two fingers, quick and still, and not just after the pen', () => {
  const h = table()
  h.down(1, [200, 300], 1000); h.down(2, [280, 310], 1030); h.up(1, [201, 300], 1120); h.up(2, [280, 311], 1140)
  assert.equal(h.log.at(-1), 'tap 2')
  h.down(0, [300, 300], 3000); h.up(0, [310, 300], 3100)
  h.down(1, [400, 400], 3300); h.down(2, [440, 430], 3310); h.up(1, [400, 400], 3380); h.up(2, [440, 430], 3390)
  assert.equal(h.count('tap 2'), 1)
  h.down(1, [200, 300], 6000); h.up(1, [200, 300], 6500)
  assert.equal(h.count('tap 1'), 0)
})

test('a small slip during a tap does not move the view', () => {
  const h = table()
  h.down(1, [200, 300], 1000); h.down(2, [280, 310], 1020); h.move(1, [205, 300], 1050); h.move(1, [207, 301], 1060)
  h.up(1, [207, 301], 1100); h.up(2, [280, 310], 1110)
  assert.equal(h.cam.x, 0); assert.equal(h.log.at(-1), 'tap 2')
})

test('a resting finger takes something up and drags it', () => {
  const h = table({ hold: true })
  h.down(1, [200, 300], 0); h.pass(450); h.move(1, [220, 300], 460); h.up(1, [220, 300], 500)
  assert.deepEqual(h.log, ['hold', 'drag', 'dropped'])
})

test('a finger that rests on the paper begins something; the pen may go on with it, unless the finger was its own palm', () => {
  // the other hand, left of the pen: it stays taken up, and the pen starts
  const h = table({ hold: true })
  h.down(1, [100, 400], 0); h.pass(460); assert.deepEqual(h.log, ['hold'])
  h.down(0, [400, 300], 700); assert.deepEqual(h.log, ['hold', 'dropped', 'start'])
  // right below the pen, still: its palm
  const p = table({ hold: true })
  p.down(1, [450, 420], 0); p.pass(460); p.down(0, [330, 330], 700); assert.deepEqual(p.log, ['hold', 'dropped', 'forget', 'start'])
  // there too, but it had moved the thing: it meant it
  const q = table({ hold: true })
  q.down(1, [450, 420], 0); q.pass(460); q.move(1, [480, 430], 500); q.down(0, [330, 330], 700); assert.ok(!q.log.includes('forget'))
})

test('a finger on something that is taken up moves that, not the view', () => {
  const h = table({ grab: true })
  h.down(1, [200, 300], 0); h.move(1, [220, 300], 40); h.move(1, [230, 300], 50); h.up(1, [230, 300], 90)
  assert.deepEqual(h.log, ['drag', 'drag', 'dropped'])
})

test('big contacts are palms', () => {
  const h = table()
  h.down(1, [400, 600], 0, 60); h.move(1, [400, 500], 50); h.up(1, [400, 500], 100)
  assert.deepEqual(h.log, [])
})

test('fingers that draw: a second one turns the start of a stroke into a pinch', () => {
  const h = table({ fingers: true })
  h.down(1, [200, 300], 0); h.move(1, [202, 300], 20); h.down(2, [300, 300], 60)
  for (let i = 1; i < 10; i++) h.move(2, [300 + i * 10, 300], 60 + i * 8)
  assert.ok(h.log.includes('drop') && h.cam.k > 1.3)
  h.up(1, [202, 300], 200); h.up(2, [390, 300], 210)
  h.down(1, [200, 300], 900); h.move(1, [260, 300], 1300); h.up(1, [260, 300], 1400)
  assert.equal(h.log.at(-1), 'end')
})

test('a left hand is learned', () => {
  const h = table()
  for (let k = 0; k < 14; k++) { h.down(1, [180, 520], k * 1000); h.down(0, [330, 330], k * 1000 + 150); h.up(0, [350, 330], k * 1000 + 400); h.up(1, [180, 520], k * 1000 + 450) }
  // two contacts of the left palm, sliding along with the pen
  h.down(0, [330, 330], 20000); h.down(1, [180, 520], 20050); h.down(2, [140, 560], 20080)
  for (let i = 1; i < 20; i++) { h.move(0, [330 + i * 4, 330], 20080 + i * 8); h.move(1, [180 + i * 4, 520], 20081 + i * 8); h.move(2, [140 + i * 4, 560], 20082 + i * 8) }
  assert.equal(h.count('camera'), 0)
})

test('two fingers that twist turn the paper, a crooked pinch does not', () => {
  const twist = (deg: number, k: number) => {
    const h = table()
    h.down(1, [100, 200], 0); h.down(2, [200, 200], 10)
    for (let i = 1; i <= 30; i++) {
      const a = deg * Math.PI / 180 * i / 30, r = 50 * (1 + (k - 1) * i / 30)
      h.move(1, [150 - r * Math.cos(a), 200 - r * Math.sin(a)], 20 + i * 10); h.move(2, [150 + r * Math.cos(a), 200 + r * Math.sin(a)], 21 + i * 10)
    }
    return h.cam
  }
  const t = twist(60, 1)
  assert.ok(t.a > .75 && t.a < 1.05, String(t.a)); assert.ok(Math.abs(t.k - 1) < .02)
  assert.equal(twist(9, 2).a, 0); assert.ok(twist(9, 2).k > 1.6)
  assert.ok(twist(-60, 2).a < -.7)
})
