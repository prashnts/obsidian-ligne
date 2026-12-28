// The drawing as the ink layer shows it: Excalidraw's scene, with changes it has not been given yet.
// A change is on the screen at once; Excalidraw gets it when the pen rests, one at a time, so that
// each is one step of its own undo and none of its work falls into a stroke.
import type { Api } from '../tool.ts'
import { bump } from '../make.ts'

export type Change = (els: readonly any[]) => readonly any[]

export class Scene {
  /** What to draw, bottom first. */
  els: readonly any[] = []
  private base: readonly any[] = []
  private todo: Change[] = []
  private timer: any
  private done: (() => void)[] = []

  /** seen: there is something new to draw; busy: the pen is down. */
  constructor(private api: Api, private seen: () => void, private busy: () => boolean) { this.refresh() }

  /** Excalidraw's scene changed (undo, another device, our own changes). */
  refresh() {
    const now = this.api.getSceneElements()
    if (now === this.base) return
    this.base = now
    this.els = this.todo.reduce((els: readonly any[], f) => f(els), now)
    this.seen()
  }

  change(f: Change) {
    this.els = f(this.els)
    this.todo.push(f)
    this.seen()
    this.pump(60)
  }

  /** Whether Excalidraw has everything. */
  get settled() { return !this.todo.length }

  /** Resolves once it has. */
  settle(): Promise<void> {
    if (this.settled) return Promise.resolve()
    return new Promise(r => { this.done.push(r); this.pump(0) })
  }

  /** Everything at once, now (the drawing is being closed): a single undo step. */
  flush() {
    clearTimeout(this.timer); this.timer = undefined
    if (!this.todo.length) return
    const all = this.todo
    this.todo = []
    this.give(els => all.reduce((x, f) => f(x), els))
    this.done.splice(0).forEach(f => f())
  }

  private pump(ms: number) {
    if (this.timer !== undefined && ms) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.busy()) return this.pump(60)
      const f = this.todo.shift()
      if (f) this.give(f)
      // Excalidraw closes an undo step when it has drawn: not two in one go
      if (this.todo.length) this.pump(24)
      else this.done.splice(0).forEach(g => g())
    }, ms)
  }

  private give(f: Change) {
    const api = this.api as Api & { getSceneElementsIncludingDeleted?(): readonly any[] }
    const now = api.getSceneElementsIncludingDeleted?.() ?? api.getSceneElements(), live = now.filter(e => !e.isDeleted)
    const next = f(live), have = new Map(now.map(e => [e.id, e])), kept = new Set(next.map(e => e.id))
    // what is gone stays in its place, deleted, so that undo brings it back there
    const after = new Map<string, any[]>()
    let last = ''
    for (const e of now) {
      if (kept.has(e.id)) { last = e.id; continue }
      const g = e.isDeleted ? e : bump(e, { isDeleted: true })
      after.has(last) ? after.get(last)!.push(g) : after.set(last, [g])
    }
    const out = [...after.get('') ?? []]
    for (const e of next) {
      const was = have.get(e.id)
      out.push(was && was !== e && e.version <= was.version ? bump({ ...e, version: was.version }) : e, ...after.get(e.id) ?? [])
    }
    this.api.updateScene({ elements: out, captureUpdate: 'IMMEDIATELY' })
    this.refresh()
  }
}
