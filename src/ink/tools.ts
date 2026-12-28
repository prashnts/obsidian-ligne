// The tools on the bar and what they start with: the user's own wheel, weights and palettes from Concepts.
import type { Grid } from './paper.ts'

export type Kind = 'pen' | 'nib' | 'marker' | 'fill' | 'rubber' | 'select' | 'shape' | 'text'
export const SHAPES = ['arrow', 'line', 'box', 'ellipse', 'diamond'] as const
export type ShapeKind = typeof SHAPES[number]

export interface Slot {
  id: string
  kind: Kind
  name: string
  color: string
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

const INK = '#474444'
export const SLOTS: Slot[] = [
  { id: 'pen', kind: 'pen', name: 'Pen', color: INK, width: 1, px: true, alpha: 1, sizes: [.5, 1, 1.5, 3] },
  { id: 'nib', kind: 'nib', name: 'Fountain pen', color: INK, width: 3, alpha: 1, sizes: [2, 3, 5, 10] },
  { id: 'marker', kind: 'marker', name: 'Marker', color: '#bb3e45', width: 8, alpha: .33, sizes: [3.6, 8, 27, 100] },
  { id: 'light', kind: 'marker', name: 'Highlighter', color: '#ffce2b', width: 20, alpha: .5, sizes: [10, 20, 30, 40] },
  { id: 'fill', kind: 'fill', name: 'Fill', color: '#f3ba38', width: 1, alpha: .5, sizes: [] },
  { id: 'rubber', kind: 'rubber', name: 'Eraser', color: '', width: 9, alpha: 1, sizes: [3.6, 9, 40, 50] },
  { id: 'select', kind: 'select', name: 'Select', color: '', width: 0, alpha: 1, sizes: [] },
  { id: 'shape', kind: 'shape', name: 'Shapes', color: INK, width: 1, px: true, alpha: 1, sizes: [.5, 1, 1.5, 3], shape: 'arrow' },
  { id: 'text', kind: 'text', name: 'Text', color: INK, width: 20, alpha: 1, sizes: [12, 16, 20, 28] },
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
export const PREFS: Prefs = { slots: SLOTS, tool: 'pen', edge: 'left', grid: { kind: 'squares', size: 20 }, snap: false, fingers: false,
  tapUndo: true, turn: true, mine: [], v: 3 }

/** Saved preferences over the ones to start with: tools added since are there too. */
export function prefs(saved: Partial<Prefs> | null | undefined): Prefs {
  // lines did not keep their width at first; weights nobody changed give way
  const first: Record<string, number[]> = { pen: [.5, 1], shape: [1, 1.5] }, old = (saved?.v ?? 1) < 3
  const slots = SLOTS.map(s => { let t = saved?.slots?.find(x => x.id === s.id); if (t && old && first[s.id]) t = { ...t, sizes: s.sizes, width: first[s.id].includes(t.width) ? s.width : t.width }; return { ...s, ...t, kind: s.kind, name: s.name, sizes: t?.sizes?.length ? t.sizes : s.sizes } })
  return { ...PREFS, ...saved, slots, grid: { ...PREFS.grid, ...saved?.grid }, mine: saved?.mine ?? [], v: PREFS.v }
}

/** 0 .. 1 along a slider and the width there: finer for small ones. */
export const WIDTHS: [number, number] = [.3, 120]
export const toSlider = (w: number) => Math.log(Math.max(WIDTHS[0], w) / WIDTHS[0]) / Math.log(WIDTHS[1] / WIDTHS[0])
export const fromSlider = (v: number) => {
  const w = WIDTHS[0] * (WIDTHS[1] / WIDTHS[0]) ** v
  return w < 3 ? Math.round(w * 10) / 10 : w < 12 ? Math.round(w * 2) / 2 : Math.round(w)
}
