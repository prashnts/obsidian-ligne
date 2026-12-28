// The ligne web page: Excalidraw with the ligne tool, the scene kept in localStorage. A first visit
// (or ?sample) opens the sample drawing, ?blank an empty one.
import { Excalidraw, convertToExcalidrawElements, exportToSvg } from '@excalidraw/excalidraw'
import { createRoot } from 'react-dom/client'
import { Door } from '../ink/door.ts'
import { Ligne } from '../tool.ts'

const KEY = 'ligne-scene'
const q = new URLSearchParams(location.search), sample = q.has('sample') || q.has('blank')
const saved = sample ? null : JSON.parse(localStorage.getItem(KEY) ?? 'null')
const initial = saved
  ? { elements: saved.elements, files: saved.files, paper: saved.paper }
  : q.has('blank') ? { elements: [] } : fetch('sample.json').then(r => r.ok ? r.json() : { elements: [] }).catch(() => ({ elements: [] }))
let timer = 0
const host = document.getElementById('app')!

createRoot(host).render(
  <Excalidraw
    initialData={Promise.resolve(initial).then((d: any) => ({ elements: d.elements, files: d.files, scrollToContent: true,
      appState: { viewBackgroundColor: d.paper ?? '#ffffff' } }))}
    excalidrawAPI={api => {
      const w = window as any, svg = (o: any) => exportToSvg(o)
      w.ligne = new Ligne(api, host, convertToExcalidrawElements, undefined, svg)
      w.door?.destroy()
      w.door = new Door({ api, mount: host, app: host, convert: convertToExcalidrawElements, svg, focused: () => true })
    }}
    onChange={(elements, state, files) => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const s = { elements: elements.filter(e => !e.isDeleted), paper: state.viewBackgroundColor, files }
        // the browser keeps 5 MB: pictures only as long as they fit
        try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { localStorage.setItem(KEY, JSON.stringify({ ...s, files: {} })) }
      }, 500)
    }}
  />,
)
