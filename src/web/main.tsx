// The ligne web page: Excalidraw with the ligne tool, the scene kept in the browser. A first
// visit (or ?sample) opens the sample drawing, ?blank an empty one.
import { Excalidraw, convertToExcalidrawElements, exportToSvg } from '@excalidraw/excalidraw'
import { createRoot } from 'react-dom/client'
import { Door } from '../ink/door.ts'
import { Ligne } from '../tool.ts'
import { load, save } from './store.ts'

const q = new URLSearchParams(location.search)
const sample = () => fetch('sample.json').then(r => r.ok ? r.json() : { elements: [] }).catch(() => ({ elements: [] }))
const initial = q.has('blank') ? Promise.resolve({ elements: [] }) : q.has('sample') ? sample() : load().then(d => d ?? sample())
// asked for once: a reload must not empty the page again
if (q.has('blank') || q.has('sample')) history.replaceState(null, '', location.pathname)
let timer = 0, keep: (() => void) | undefined
const flush = () => { clearTimeout(timer); keep?.(); keep = undefined }
addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
const host = document.getElementById('app')!

createRoot(host).render(
  <Excalidraw
    initialData={initial.then((d: any) => ({ elements: d.elements, files: d.files, scrollToContent: true,
      appState: { viewBackgroundColor: d.paper ?? '#ffffff' } }))}
    excalidrawAPI={api => {
      const w = window as any, svg = (o: any) => exportToSvg(o)
      w.ligne = new Ligne(api, host, convertToExcalidrawElements, undefined, svg)
      w.door?.destroy()
      w.door = new Door({ api, mount: host, app: host, convert: convertToExcalidrawElements, svg, focused: () => true, first: navigator.maxTouchPoints > 0 })
    }}
    onChange={(elements, state, files) => {
      clearTimeout(timer)
      keep = () => save({ elements: elements.filter(e => !e.isDeleted), paper: state.viewBackgroundColor, files })
      timer = window.setTimeout(flush, 500)
    }}
  />,
)
