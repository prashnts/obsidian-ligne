// The tools on the bar and what they start with: the user's own wheel, weights and palettes from Concepts.
import type { Grid } from './paper.ts'

export type Kind = 'pen' | 'nib' | 'marker' | 'fill' | 'rubber' | 'select' | 'lens' | 'shape' | 'text'
export const SHAPES = ['arrow', 'line', 'box', 'ellipse', 'diamond'] as const
export type ShapeKind = typeof SHAPES[number]

export interface Slot {
  id: string
  kind: Kind
  name: string
  /** Scene units, or screen px if `px`. */
  width: number
  /** Lines keep their width on the screen, whatever the zoom. */
  px?: boolean
  alpha: number
  /** Weights one tap away. */
  sizes: number[]
  shape?: ShapeKind
  /** Rubber: takes whole strokes. */
  whole?: boolean
}
/** A tool in the colour it draws with now. */
export type Drawn = Slot & { color: string }
/** Kinds that take the colour. */
export const COLOURED: Kind[] = ['pen', 'nib', 'marker', 'fill', 'shape', 'text']

const INK = '#474444'
export const SLOTS: Slot[] = [
  { id: 'pen', kind: 'pen', name: 'Pen', width: 1, px: true, alpha: 1, sizes: [.5, 1, 1.5, 3] },
  { id: 'nib', kind: 'nib', name: 'Fountain pen', width: 3, alpha: 1, sizes: [2, 3, 5, 10] },
  { id: 'marker', kind: 'marker', name: 'Marker', width: 8, alpha: .33, sizes: [3.6, 8, 27, 100] },
  { id: 'light', kind: 'marker', name: 'Highlighter', width: 20, alpha: .5, sizes: [10, 20, 30, 40] },
  { id: 'fill', kind: 'fill', name: 'Fill', width: 1, alpha: .5, sizes: [] },
  { id: 'rubber', kind: 'rubber', name: 'Eraser', width: 9, alpha: 1, sizes: [3.6, 9, 40, 50] },
  { id: 'select', kind: 'select', name: 'Select', width: 0, alpha: 1, sizes: [] },
  // alpha: how light the view is
  { id: 'lens', kind: 'lens', name: 'Magnifier', width: 0, alpha: .5, sizes: [] },
  { id: 'shape', kind: 'shape', name: 'Shapes', width: 1, px: true, alpha: 1, sizes: [.5, 1, 1.5, 3], shape: 'arrow' },
  { id: 'text', kind: 'text', name: 'Text', width: 20, alpha: 1, sizes: [12, 16, 20, 28] },
]

export const PALETTES: string[][] = [
  ['#5a6edc', '#71c047', '#ffe446', '#8bbfd3', '#fac141', '#d6dcde', '#6d7881', '#474444'],
  ['#50514f', '#f45e58', '#ffe15c', '#1c7aa2', '#6dc1b3', '#bb3e45', '#ffce2b', '#ecebe3'],
  ['#f3ba38', '#f66640', '#fa7fb1', '#9378e3', '#6ac0c8', '#171612', '#f1f1f1', '#ffffff'],
  ['#6c4370', '#072b67', '#3697bd', '#83c3c3', '#c2326b', '#dd70a2', '#e0e5e7', '#1971c2'],
]
export const PAPERS = ['#ffffff', '#f6f7ef', '#e5eae7', '#f7f9f9', '#1e1f22']

export type Edge = 'left' | 'right' | 'top' | 'bottom'
export interface Prefs {
  slots: Slot[]
  tool: string
  /** What every tool draws with. */
  color: string
  /** Four colours beside it on the bar, each staying in its place; the colours drawn with last, newest first. */
  near: string[]
  last: string[]
  /** Fills and markers go under the lines, as in Concepts' own layers; else all stacks as it is drawn. */
  sorted: boolean
  /** The pen rests at the end of a stroke: a straight line, a shape. */
  tidy: boolean
  edge: Edge
  grid: Grid
  snap: boolean
  /** Fingers draw; two fingers tapped undo. */
  fingers: boolean
  tapUndo: boolean
  /** Two fingers turn the paper. */
  turn: boolean
  /** Colours used lately that are in no palette. */
  mine: string[]
  /** Which defaults they were saved with. */
  v?: number
}
export const PREFS: Prefs = { slots: SLOTS, tool: 'pen', color: INK, near: [INK, '#bb3e45', '#6dc1b3', '#ffce2b'], last: [INK], sorted: true, tidy: true, edge: 'left', grid: { kind: 'squares', size: 20 }, snap: false, fingers: false,
  tapUndo: true, turn: true, mine: [], v: 4 }

/** Saved preferences over the ones to start with: tools added since are there too. */
export function prefs(saved: Partial<Prefs> | null | undefined): Prefs {
  // lines did not keep their width at first; weights nobody changed give way
  const first: Record<string, number[]> = { pen: [.5, 1], shape: [1, 1.5] }, old = (saved?.v ?? 1) < 3
  const slots = SLOTS.map(s => { let t = saved?.slots?.find(x => x.id === s.id); if (t && old && first[s.id]) t = { ...t, sizes: s.sizes, width: first[s.id].includes(t.width) ? s.width : t.width }; return { ...s, ...t, kind: s.kind, name: s.name, sizes: t?.sizes?.length ? t.sizes : s.sizes } })
  // each tool had a colour of its own
  const own = (id: string) => (saved?.slots?.find(x => x.id === id) as Partial<Drawn> | undefined)?.color
  const color = saved?.color ?? own('pen') ?? INK, near = saved?.near ?? [...new Set([color, ...['nib', 'marker', 'light', 'fill'].map(own).filter(c => c), ...PREFS.near] as string[])].slice(0, 4)
  for (const s of slots) delete (s as Partial<Drawn>).color
  return { ...PREFS, ...saved, slots, color, near, last: saved?.last ?? [color], grid: { ...PREFS.grid, ...saved?.grid }, mine: saved?.mine ?? [], v: PREFS.v }
}

/** Drawn with c: it takes the place of the one not used for longest, unless it is there already. */
export function drew(p: Pick<Prefs, 'near' | 'last'>, c: string): Pick<Prefs, 'near' | 'last'> {
  const last = [c, ...p.last.filter(x => x !== c)].slice(0, 12)
  if (p.near.includes(c)) return { near: p.near, last }
  const age = p.near.map(x => p.last.includes(x) ? p.last.indexOf(x) : 99), old = age.indexOf(Math.max(...age))
  return { near: p.near.map((x, i) => i === old ? c : x), last }
}

/** 0 .. 1 along a slider and the width there: finer for small ones. */
export const WIDTHS: [number, number] = [.3, 120]
export const toSlider = (w: number) => Math.log(Math.max(WIDTHS[0], w) / WIDTHS[0]) / Math.log(WIDTHS[1] / WIDTHS[0])
export const fromSlider = (v: number) => {
  const w = WIDTHS[0] * (WIDTHS[1] / WIDTHS[0]) ** v
  return w < 3 ? Math.round(w * 10) / 10 : w < 12 ? Math.round(w * 2) / 2 : Math.round(w)
}
