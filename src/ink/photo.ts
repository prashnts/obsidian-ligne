// A picture's edits put to work: from the picture it began as, over a canvas, into a new one.
import { cutout, editOf, plain, seeThrough, tones, untouched, type Edit } from './picture.ts'

export interface PhotoHost {
  has(file: string): boolean
  add(dataURL: string, mimeType: string): string
  load(file: string): Promise<HTMLImageElement>
  set(id: string, fields: any): void
}

const BIG = 2400                                   // px: larger pictures are made smaller on the way in

export const canvasOf = (img: HTMLImageElement, most = BIG) => {
  const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

/** As a file: PNG where the paper shows through, else JPEG unless it came as a PNG. */
export function fileOf(c: HTMLCanvasElement, was = ''): [string, string] {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, type = was === 'image/png' || seeThrough(d) ? 'image/png' : 'image/jpeg'
  return [c.toDataURL(type, .9), type]
}

/** The edit an element's picture has, or none if the picture it began as is gone from the drawing. */
export const current = (e: any, host: PhotoHost): Edit => { const o = editOf(e); return host.has(o.from) ? o : plain(e.fileId) }

export async function edit(e: any, change: Partial<Edit>, host: PhotoHost, was?: string) {
  const o: Edit = { ...current(e, host), ...change }, { ink: _, ...rest } = e.customData ?? {}
  if (untouched(o)) { host.set(e.id, { fileId: o.from, customData: Object.keys(rest).length ? rest : undefined }); return }
  const c = canvasOf(await host.load(o.from)), g = c.getContext('2d')!, px = g.getImageData(0, 0, c.width, c.height)
  if (o.cut) cutout(px.data, c.width, c.height, o.cut.reach, o.cut.at)
  tones(px.data, o)
  g.putImageData(px, 0, 0)
  const fileId = host.add(...fileOf(c, was))
  // it is there before the drawing asks for it: nothing flickers
  await host.load(fileId)
  host.set(e.id, { fileId, customData: { ...rest, ink: o } })
}
