import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from '../core/geom.ts'
import { corners, level, shaped } from './shape.ts'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)

/** Strokes drawn with a Pencil on real drawings, in screen px. */
const DRAWN: Record<string, string> = {
  ring: '0,0 0.9,-1.8 0.7,-2.3 -3.3,-2.3 -7.2,-0.8 -11.7,2 -17.2,7.3 -19.2,10.7 -20.2,15 -20.3,18.5 -19.7,20.6 -18.2,23.2 -16,25.6 -10.9,27.9 -7.2,28.3 -3.9,27.9 0.7,25.2 3.9,22.3 7.9,18.3 9.6,15.6 9.6,12.7 8.2,9.6 0.3,-0.3 -3.7,-2.6 -7.1,-2.6 -10.3,-1.5 -16.7,4 -19.6,7.3 -21.7,10.7',
  round: '0,0 -0.2,-1 -1.2,-1.8 -4.5,-2.3 -19,-2.3 -23.2,-1.9 -28.6,0 -32.5,2.5 -41.2,6.7 -45,9 -53.7,17.7 -60.7,23.5 -63.6,27.1 -72,43.4 -74.6,52.3 -75,56.3 -75,68 -74,72 -71.3,75.6 -66.8,80 -63.7,82.7 -58,86.3 -43.3,91.3 -27.3,94.7 -8,95 3.3,92.9 8.7,91.2 14.7,88.2 18.3,85.7 20.1,83.9 27.3,74 28.5,71.7 29.7,65.7 31,49.9 31,44.1 29.4,38.3 27.2,33.7 22.7,29.4 16.7,21.7 14.2,19.3 8.2,12.2 -6.5,-2.2 -10.9,-4.2 -14,-4.9 -22.7,-5.3 -30.5,-3.3 -38.3,0.7',
  coarse: '0,0 -0.6,-1.5 -3.7,-2.7 -6.7,-3.3 -13.4,-3.2 -16.4,-1.5 -18.9,0.9 -22.1,6.7 -22.6,8.6 -22.6,12.3 -20.6,17.2 -17.3,21 -10.1,25.3 -5.5,25.3 -0.4,22.9 3.7,19.9 6.2,17.2 8,12.7 7.9,6.7 6.9,3 5.6,0.7 2.7,-0.3 -6.3,-1',
  big: '0,0 -2,-3 -3.3,-8.8 -4.9,-10.1 -8.5,-11.5 -16.7,-12.7 -30.3,-12.6 -43.8,-10.3 -57,-5.7 -65.8,-0.5 -84.3,13.7 -91.8,21.8 -98.7,32.3 -104.1,42.8 -103.3,40.7 -109.7,56.4 -113.9,74.3 -114.3,91.3 -111,103.8 -102.3,118 -92.9,127.7 -79.9,136.7 -46.3,152.7 -33.2,155.7 -17.2,155.8 22,146.3 32.2,139.8 43.9,128.7 51.3,118 61.3,92.9 64.7,79.7 64.8,66.8 55.7,40 51.2,30.2 24.4,1.4 18.7,-3 9.7,-5.8 0.7,-6.9 -5.8,-8.8 -11.7,-9 -21,-5.8 -36.7,3.7',
  flat: '0,0 2.7,-2.3 -2.9,-3.3 -12.5,-3.3 -13,-3.2 -15.7,0.2 -15.9,1.1 -14.6,2.2 -9,3.9 12.7,6 23.7,6 31.3,5 35.3,5 42.7,3.3 44.5,2.5 45.3,1.5 43.6,-0.8 40,-3.6 35.8,-5.2 29.3,-6.3 22.1,-7 -2.5,-7 -11.6,-4.9 -13.7,-4',
  box: '0,0 -0.4,-1.4 25.9,4.5 24.9,5 23.2,10.3 18.4,19.6 16.1,26 10.3,38.3 7.8,48.5 5.3,53.4 0.8,58.6 -16,54.8 -18.5,52.6 -20,49.4 -19.9,47.1 -14.3,23.3 -9.2,9.8 -4.4,-4.8',
  slanted: '0,0 15.7,0 32,2.2 54.1,2.7 53.3,5.9 44.9,26.1 34.6,44.3 23.1,69.4 20.2,69 10.5,70.8 -8.5,71.5 -12.7,71.6 -29.6,69.9 -31.4,69.9 -32.8,70.9 -33.1,70.2 -32.7,69 -29.4,62.6 -26.5,55.2 -23.7,43 -23.3,36.8 -21.9,31.2 -15.6,20.7 -7.8,4.3 -7,3.6 -3.4,2.6',
  housing: '0,0 -0.2,-0.9 0.9,-1.3 27.3,-1.7 31.8,-1 38.3,-1 46.7,-2 52.3,-1.9 56.3,1.5 66,6.9 67.9,8.4 71.8,13.6 77.4,16.9 79.4,23 80,32 77.1,47.3 76.3,59.3 76.3,66.2 75.7,72.7 76.3,101.1 76,104.6 70,104.7 65.7,104 50.7,104 30.8,104.7 18.5,106.1 16.8,106.6 16,106.3 14,68.4 14,62.7 15,56.4 15,50.1 15.7,44 15.7,37.3 15,31.7 15.3,25 10.6,19.1 4.9,13.5 -4.2,7.4 -7.6,5.7 -11.4,1.8 -11.4,1.4 -8.8,1.3 5.3,-2.6 7.7,-2.6 9.7,-1.7',
  cap: '0,0 -0.9,0.1 -1.2,0.6 -1.4,4.9 -1,13.2 -1.4,37.1 -1,61.1 -3.5,79.6 -3.6,84.4 -8,103.5 -8.3,106.5 -7.5,106.1 -7.1,106.5 -1.5,115 0.5,119.1 3.6,121.2 7.1,116.7 18.4,104.9 20.2,95.4 20.8,88.9 21.1,74.5 23.7,62.7 23.9,55.7 23.2,41.4 20.3,20.3 21,-2.2 20.8,-1',
  corner: '0,0 -0.8,-0.1 -1.1,0.6 -3.7,11.5 -4.9,25.6 -3.3,43.5 -3.9,59.6 -2.5,70.3 -3,74 -0.1,78.8 10.9,81.3 31.6,80.6 48.9,81.6 58.2,80.9 81,77.1 96.2,76.5',
  legs: '0,0 -1.2,-1.4 13.2,-2.7 27,-2.6 47.1,-1.4 46.5,-0.9 46.2,0.3 47.8,12.6 51.6,26.7 51.6,35.3 53.3,45.6 52.9,55.7 53.7,63.5',
  step: '0,0 0.5,-2.3 14.9,0 41.3,0.7 56.9,-2.5 71.1,-7.4 75,-12.2 90.5,-43.3 105.1,-115.9 107.5,-122.6 111.6,-126.2 115.4,-128.4 119.9,-129.3 149.3,-131 201.7,-130.7',
  tray: '0,0 0.6,-1.3 -14,11.1 -15.1,13.2 -14.8,14.1 -10.3,15.5 18,16.7 32.5,18.8 43.6,18 49.4,19.2 62.5,19.7 63.8,19.3 65.5,19.4 68.9,20.5 83.6,10.1 90.4,3.9 95.8,-1.9 95.7,-2.3 94.5,-2.6 86.7,-1.7 76.5,-1.6',
  curved: '0,0 -0.3,1.7 0.4,4.7 5.1,12.7 10.3,18.5 14.3,21.6 18.8,24.2 26.7,26.7 54.2,30 68.8,33.5 68.3,30.5 66.5,29 66,29.3 68.9,32.2 69,33.5 68.3,35',
  arrow: '0,0 0,-1.6 1,-2.3 13.2,-3.9 36.9,-5.2 56.4,-5.3 77.3,-6.4 76.5,-6.9 69.6,-8.1 61.4,-10.5 65.3,-8.3 70.8,-6.2 71.5,-5.5 64,-2.3',
  hook: '0,0 -0.4,-0.8 -4.6,-2.6 -9.3,-5.9 -11.8,-8.3 -19.6,-19 -21.7,-23.9 -22.4,-32 -21.2,-40 -20.1,-42.1 -9.5,-53.7 -6.4,-58 -6.9,-58.6 -8.8,-58.4 -11.8,-56.7 -11.2,-56.6 -7.1,-58.2 -6.3,-57.8 -5.9,-53.4 -6.8,-49.6',
  arc: '0,0 8.8,-0.2 14.3,-1.5 58.5,-18.7 72.1,-26.2 88.5,-37 100.5,-47.2 118.7,-65.9 144.3,-100.1 151.5,-123.6 157.4,-138.6 160.8,-154.6 160.4,-191.3 159.5,-200.4 152.1,-223 140.5,-244.5 135.6,-251.5 99.2,-283.1 66.8,-303.8 50.5,-309.4 39,-317.6 24.8,-323.3 21.2,-326.2 16.9,-331.8',
  bend: '0,0 -0.3,-0.8 0.1,20.6 3.3,33.6 12.8,55.3 21.2,68.2 35.3,84.1 49.9,96.5 72.2,110.3 87.3,117.7 108,124.7 132.1,130.2 158.2,135.3 172.3,137 250.7,140.9 278.3,141 302.3,139.5 310.1,137.7 316.3,135',
  cog: '0,0 -0.6,-0.8 -1.3,-0.9 -1,1.3 2,3.1 2,4.1 -6.6,7.5 -3.7,8.4 -1.5,9.8 -6,10.3 -10.1,11.9 -9.5,12.5 -2.3,15.2 -4.2,16.2 -6.1,18.7 -7.4,20.8 -7.5,22.4 -5.3,22.4 -1.6,19.4 -0.6,19.3 1.8,27.1 3.3,24 4.5,23.1 5.8,24.2 8,27.6 9,28.3 9.9,27.9 12.7,22.8 13.4,22.2 14.7,26.6 15.9,28.5 19.2,22 19.7,21.8 23,23.6 25.2,23.4 25.3,20.1 24.3,17.3 28.5,16.1 29,15.3 25.2,12.2 23.5,10.1 23.7,9.1 26.3,6.3 27,4 26.4,2.5 22.1,2 22.3,0.5 21.8,-0.3 17.5,-0.1 16.8,-1 15.4,-5.2 13.7,-5.7 11.7,-4.6 7.1,1.6 6.9,-1.4 5.6,-1.7 2.3,-0.1 -0.3,2.7',
  elbow: '0,0 -1.5,-0.4 17.6,-5.2 29.1,-8.8 28.3,-8.2 27.5,-4.3 31.2,12.8 31.7,19.6 34.3,30.1 38,38',
}
const drawn = (n: string, k = 1) => DRAWN[n].split(' ').map((p): XY => { const [x, y] = p.split(',').map(Number); return [x * k, y * k] })
const kind = (n: string) => { const s = shaped(drawn(n), 1); return s ? s.kind + (s.kind === 'polygon' ? s.pts.length - 1 : s.kind === 'path' ? s.pts.length : '') : 'as drawn' }
/** Directions of the legs, degrees, 0 .. 180. */
const ways = (p: XY[]) => p.slice(1).map((b, i) => ((Math.atan2(b[1] - p[i][1], b[0] - p[i][0]) * 180 / Math.PI) + 360) % 180)

test('drawn by hand: round things are round', () => {
  for (const n of ['ring', 'round', 'coarse', 'big', 'flat']) assert.equal(kind(n), 'ellipse', n)
  // the three that were meant as circles are
  for (const n of ['round', 'coarse', 'big']) {
    const p = shaped(drawn(n), 1)!.pts, w = Math.max(...p.map(q => q[0])) - Math.min(...p.map(q => q[0])), h = Math.max(...p.map(q => q[1])) - Math.min(...p.map(q => q[1]))
    near(w / h, 1, .01, n)
  }
})

test('drawn by hand: things with corners keep their angles', () => {
  assert.deepEqual(['box', 'slanted', 'housing'].map(kind), ['polygon4', 'polygon4', 'polygon6'])
  assert.deepEqual(['corner', 'legs', 'step', 'elbow', 'tray'].map(kind), ['path3', 'path3', 'path4', 'path3', 'path5'])
  // a slanted box: its sides run in two directions, not square and not made so
  const [a, b, c, d] = ways(shaped(drawn('slanted'), 1)!.pts)
  near(a, c, .01); near(b, d, .01); assert.ok(Math.abs(Math.abs(a - b) - 90) > 15)
  // a round corner is a corner, and square
  const [u, v] = ways(shaped(drawn('corner'), 1)!.pts); near(Math.abs(u - v), 90, .01)
  // a leg that leans stays leaning
  const [, w] = ways(shaped(drawn('legs'), 1)!.pts); assert.ok(Math.abs(w - 90) > 4, String(w))
})

test('drawn by hand: an arrow in one go gets a head, curves and cogs stay as they are', () => {
  for (const n of ['curved', 'arrow', 'hook']) assert.equal(kind(n), 'arrow', n)
  const p = shaped(drawn('arrow'), 1)!.pts
  assert.equal(p.length, 5); assert.deepEqual(p[1], p[3])
  for (const n of ['arc', 'bend', 'cog']) assert.equal(kind(n), 'as drawn', n)
})

test('the same at any zoom', () => {
  for (const n of Object.keys(DRAWN)) assert.equal(shaped(drawn(n, 4), 4)?.kind, shaped(drawn(n), 1)?.kind, n)
})

const wobble = (p: XY, i: number, by = 1.5): XY => [p[0] + Math.sin(i * 1.7) * by, p[1] + Math.cos(i * 2.3) * by]
const along = (path: XY[], n = 40) => path.slice(1).flatMap((b, i) => Array.from({ length: n }, (_, k): XY =>
  [path[i][0] + (b[0] - path[i][0]) * k / n, path[i][1] + (b[1] - path[i][1]) * k / n])).concat([path.at(-1)!]).map((p, i) => wobble(p, i))

test('held: a line, level when nearly level', () => {
  const s = shaped(along([[0, 0], [200, 6]]), 1)!
  assert.equal(s.kind, 'line'); near(s.pts[1][1], s.pts[0][1], 1e-6)
  const t = shaped(along([[0, 0], [200, 60]]), 1)!
  near(t.pts[1][1], 60, 3)
})

test('held: boxes, triangles, circles, legs; handwriting stays', () => {
  const box = shaped(along([[0, 0], [160, 5], [158, 90], [-4, 88], [2, 3]]), 1)!
  assert.equal(box.kind, 'polygon'); assert.equal(box.pts.length, 5)
  box.pts.slice(1).forEach((b, i) => near(Math.min(Math.abs(b[0] - box.pts[i][0]), Math.abs(b[1] - box.pts[i][1])), 0, 1e-6, 'level'))
  const tri = shaped(along([[0, 0], [100, 80], [-60, 90], [1, 2]]), 1)!
  assert.equal(tri.kind, 'polygon'); assert.equal(tri.pts.length, 4)
  const ring = shaped(Array.from({ length: 90 }, (_, i) => wobble([Math.cos(i / 14) * 60, Math.sin(i / 14) * 57], i)), 1)!
  assert.equal(ring.kind, 'ellipse')
  const w = Math.max(...ring.pts.map(p => p[0])) - Math.min(...ring.pts.map(p => p[0])), h = Math.max(...ring.pts.map(p => p[1])) - Math.min(...ring.pts.map(p => p[1]))
  near(w, h, .5, 'round')
  const oval = shaped(Array.from({ length: 90 }, (_, i) => wobble([Math.cos(i / 14) * 90, Math.sin(i / 14) * 40], i)), 1)!
  assert.equal(oval.kind, 'ellipse')
  const legs = shaped(along([[0, 0], [100, 4], [103, 80], [200, 82]]), 1)!
  assert.equal(legs.kind, 'path'); assert.equal(legs.pts.length, 4); near(legs.pts[0][1], legs.pts[1][1], 1e-6)
  const loops = Array.from({ length: 200 }, (_, i): XY => [i * .6 + Math.sin(i / 5) * 12, Math.cos(i / 5) * 12])
  assert.equal(shaped(loops, 1), undefined)
  assert.equal(shaped([[0, 0], [1, 1], [2, 0]], 1), undefined)
})

test('corners and level', () => {
  assert.deepEqual(corners([[0, 0], [5, .1], [10, 0], [10, 10]], 1), [[0, 0], [10, 0], [10, 10]])
  const p = level([0, 0], [100, 2]); near(p[1], 0, 1e-9); assert.deepEqual(level([0, 0], [100, 30]), [100, 30])
})
