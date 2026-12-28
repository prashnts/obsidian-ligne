import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lineUp } from './lineup.ts'
import { cropOf, cropped, cutout, pulled, tones } from './picture.ts'
import { along, degrees, edgeAt, HALF, pull, type Ruler } from './ruler.ts'

const paint = (w: number, h: number, f: (x: number, y: number) => number[]) => {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...f(x, y), 255].slice(0, 4), 4 * (y * w + x))
  return d
}

test('a plain background goes, an uneven one too; the thing and its holes stay', () => {
  // a dark ring on paper that gets darker to the right
  const ring = (x: number, y: number) => { const r = Math.hypot(x - 50, y - 50); return r > 20 && r < 35 ? [40, 50, 60] : [235 - x * .4, 232 - x * .4, 225 - x * .4] }
  const d = paint(100, 100, ring), a = (x: number, y: number) => d[4 * (y * 100 + x) + 3]
  const went = cutout(d, 100, 100, .25)
  assert.equal(a(2, 2), 0); assert.equal(a(97, 50), 0); assert.equal(a(50, 22), 255); assert.equal(a(50, 50), 255)
  assert.ok(Math.abs(went - (1 - Math.PI * 35 ** 2 / 1e4)) < .02, String(went))
  // touching the hole takes it out as well
  cutout(d, 100, 100, .25, [[.5, .5]])
  assert.equal(a(50, 50), 0); assert.equal(a(50, 22), 255)
})

test('a soft edge keeps no rim of the background', () => {
  const d = paint(40, 40, x => { const k = Math.min(1, Math.max(0, (x - 19) / 3)); return [255 - 235 * k, 255 - 235 * k, 255 - 235 * k] })
  cutout(d, 40, 40, .2)
  for (let x = 0; x < 40; x++) { const i = 4 * (20 * 40 + x); if (d[i + 3] > 200) assert.ok(d[i] < 190, `${x}: ${d[i]}`) }
})

test('tones: grey and levels', () => {
  const d = paint(1, 1, () => [200, 100, 50])
  tones(d, { grey: true, black: 0, white: 1 })
  assert.equal(d[0], d[1]); assert.equal(d[1], d[2])
  const p = paint(2, 1, x => x ? [204, 204, 204] : [51, 51, 51])
  tones(p, { grey: false, black: .2, white: .8 })
  assert.deepEqual([p[0], p[4]], [0, 255])
})

test('a crop leaves what stays where it was, turned and mirrored too', () => {
  for (const angle of [0, .7]) for (const scale of [[1, 1], [-1, 1], [1, -1]]) {
    const e = { x: 100, y: 50, width: 400, height: 200, angle, scale, crop: null }, k = cropOf(e)
    const k2 = pulled(pulled(k, [-1, -1], [-150, -60], [0, 0], 5), [1, 0], [120, 0], [0, 0], 5)
    const f = { ...e, ...cropped(e, k2, [800, 400]) }, again = cropOf(f)
    assert.ok(Math.abs(f.width - 270) < 1e-9 && Math.abs(f.height - 160) < 1e-9)
    assert.equal(Math.round(f.crop.width), 540)
    // the whole picture is still where it was
    const mid = (q: typeof k) => { const m = [(q.full[0] + q.full[2]) / 2, (q.full[1] + q.full[3]) / 2]; return [q.c[0] + m[0] * Math.cos(angle) - m[1] * Math.sin(angle), q.c[1] + m[0] * Math.sin(angle) + m[1] * Math.cos(angle)] }
    mid(again).forEach((v, i) => assert.ok(Math.abs(v - mid(k)[i]) < 1e-6))
    // and undone by pulling it out again
    assert.equal(cropped(f, pulled(pulled(again, [-1, -1], [-999, -999], [0, 0], 5), [1, 1], [999, 999], [0, 0], 5), [800, 400]).crop, null)
  }
})

test('the ruler: strokes follow its edge, it turns at its ends and rests at 15 degrees', () => {
  const r: Ruler = { c: [300, 300], a: 0, raw: 0 }
  assert.equal(edgeAt(r, [100, 300 - HALF - 10]), -1); assert.equal(edgeAt(r, [100, 300 + 5]), 1); assert.equal(edgeAt(r, [100, 300 - HALF - 40]), 0)
  assert.deepEqual(along(r, -1, [120, 240]), [120, 300 - HALF])
  assert.deepEqual(pull(r, [310, 300], [330, 340], 100).c, [320, 340])
  const t = pull(r, [500, 300], [493, 247], 100)
  assert.ok(Math.abs(t.a + Math.PI / 12) < 1e-9); assert.equal(degrees(t), 15)
  const p = along(t, 1, [400, 300]), q = along(t, 1, [600, 200])
  assert.ok(Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) - t.a) < 1e-9)
})

test('things line up by their sides and middles', () => {
  const g = lineUp([103, 200, 143, 240], [[100, 0, 180, 40], [300, 197, 340, 237]], 5)
  assert.deepEqual(g.d, [-3, -3]); assert.equal(g.lines.length, 2)
  assert.deepEqual(lineUp([120, 200, 160, 240], [[100, 0, 180, 40]], 5).d, [0, 0])   // already in the middle
  assert.equal(lineUp([50, 300, 60, 310], [[100, 0, 180, 40]], 5).lines.length, 0)
})
