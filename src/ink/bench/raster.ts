// Speed of the renderer on real drawings: bench.html?n=900,2000 (needs <n>.json scenes beside it).
import { Raster, TILE } from '../raster.ts'
import { all, inkMark } from '../marks.ts'
import { fit, moved, type Cam } from '../view.ts'

const q = new URLSearchParams(location.search), W = +(q.get('w') ?? 669), H = +(q.get('h') ?? 951), dpr = +(q.get('dpr') ?? 3)
const now = () => performance.now(), r1 = (v: number) => Math.round(v * 10) / 10
const canvases = new Set<HTMLCanvasElement>()
/** Waits until everything asked of the canvases is really drawn. */
const settle = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, 1, 1)
const tick = () => new Promise<void>(r => { const m = new MessageChannel(); m.port1.onmessage = () => r(); m.port2.postMessage(0) })
const mid = (a: number[]) => { const s = a.slice().sort((x, y) => x - y); return `${r1(s[s.length >> 1])} (${r1(s.at(-1)!)})` }

async function run(n: string) {
  const out: Record<string, any> = { n }
  const els = (await (await fetch(n + '.json')).json()).elements.filter((e: any) => e.type === 'freedraw')
  let t = now()
  const marks = els.map(inkMark)
  out.strokes = marks.length; out.marks = r1(now() - t)
  const front = document.createElement('canvas'); front.width = W * dpr; front.height = H * dpr; document.body.append(front)
  front.style.cssText = `width:${W}px;height:${H}px`
  const c = front.getContext('2d')!, made: HTMLCanvasElement[] = []
  const ras = new Raster(() => { const x = document.createElement('canvas'); made.push(x); return x })
  ras.resize(front.width, front.height)
  t = now(); ras.set(marks); out.group = r1(now() - t); out.runs = (ras as any).runs.length
  let cam: Cam = fit(all(marks), W, H, 10)
  const flush = () => { const j = (ras as any).job?.c as HTMLCanvasElement | undefined; if (j) settle(j); for (const x of [...(ras as any).tiles.values()].slice(-2)) if (x.c) settle(x.c) }
  /** Until all on the screen is sharp: total ms, slices, the longest slice. */
  const sharpen = (ahead = false) => {
    const t0 = now(), each: number[] = []
    while (ras.busy(ahead) && each.length < 4000) { const a = now(); ras.work(6, ahead); flush(); each.push(now() - a) }
    ras.frame(c, cam, dpr); settle(front)
    return `${r1(now() - t0)} in ${each.length}, longest ${r1(Math.max(0, ...each))}`
  }
  ras.frame(c, cam, dpr)
  out.first = sharpen(); out.around = sharpen(true)
  // pans, a frame each, nothing drawn ahead
  let ms: number[] = []
  for (let i = 0; i < 40; i++) { const a = now(); cam = moved(cam, [0, 0], [i % 2 ? 9 : -9, 7]); ras.frame(c, cam, dpr); settle(front); ms.push(now() - a); await tick() }
  out.pan = mid(ms)
  sharpen(true)
  // pinch in 4x with the renderer at work, as in use
  ms = []
  for (let i = 0; i < 60; i++) { const a = now(); cam = moved(cam, [W / 2, H / 2], [W / 2, H / 2], 4 ** (1 / 60)); ras.frame(c, cam, dpr, true); ras.work(4, false); settle(front); flush(); ms.push(now() - a); await tick() }
  out.pinchIn = mid(ms)
  let a = now(); ras.frame(c, cam, dpr); out.sharpIn = sharpen(); sharpen(true)
  ms = []
  for (let i = 0; i < 60; i++) { a = now(); cam = moved(cam, [W / 2, H / 2], [W / 2, H / 2], 4 ** (-1 / 60)); ras.frame(c, cam, dpr, true); ras.work(4, false); settle(front); flush(); ms.push(now() - a); await tick() }
  out.pinchOut = mid(ms)
  ras.frame(c, cam, dpr); out.sharpOut = sharpen(); out.rest = sharpen(true)
  // a new stroke; one taken out of the middle
  let list = marks
  ms = []
  for (let i = 0; i < 20; i++) { a = now(); list = [...list, { ...marks[i * 7], id: 'n' + i }]; ras.set(list); ras.frame(c, cam, dpr); settle(front); ms.push(now() - a) }
  out.add = mid(ms)
  ms = []
  for (let i = 0; i < 20; i++) { a = now(); list = list.filter((_: any, k: number) => k !== (list.length >> 1) + i); ras.set(list); while (ras.busy(false)) ras.work(6, false); ras.frame(c, cam, dpr); settle(front); ms.push(now() - a) }
  out.erase = mid(ms)
  out.MB = r1(made.reduce((s, x) => s + x.width * x.height * 4, 0) / 1e6); out.tiles = `${made.filter(x => x.width === TILE).length}`
  if (q.has('shot')) out.shot = front.toDataURL('image/png')
  ras.destroy(); front.remove()
  return out
}

const all_: any[] = []
for (const n of (q.get('n') ?? '900').split(',')) {
  const o = await run(n)
  all_.push(o)
  if (o.shot) { fetch('/shot-' + n + '.png', { method: 'POST', body: o.shot }).catch(() => {}); delete o.shot }
  console.log('BENCH ' + JSON.stringify(o))
}
fetch('/raster', { method: 'POST', body: JSON.stringify(all_) }).catch(() => {})
document.title = 'done'
