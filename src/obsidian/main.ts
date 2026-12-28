// ligne in Obsidian: mounts the tool on every open drawing of the Excalidraw plugin, using that
// plugin's own Excalidraw API and bundle (window.ExcalidrawLib). Nothing of Excalidraw is shipped.
import { Notice, Plugin } from 'obsidian'
import { Door } from '../ink/door.ts'
import { Ligne } from '../tool.ts'

export default class LignePlugin extends Plugin {
  private tools = new Map<any, Ligne>()            // per Excalidraw view
  private doors = new Map<any, Door>()

  onload() {
    // the view's API comes and goes (file switch, reload): check once a second, cheap
    this.registerInterval(window.setInterval(() => this.sync(), 1000))
    this.app.workspace.onLayoutReady(() => this.sync())
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.sync()))
    this.addCommand({ id: 'toggle', name: 'Toggle the line tool', checkCallback: c => this.withTool(c, t => t.setActive(!t.active)) })
    this.addCommand({ id: 'ink', name: 'Draw by hand', checkCallback: c => {
      const d = this.doors.get(this.activeView())
      if (d && !c) d.toggle()
      return !!d
    } })
    this.addCommand({ id: 'copy-graph', name: 'Copy the graph as text', checkCallback: c => this.withTool(c, t => {
      navigator.clipboard.writeText(t.text()); new Notice('ligne: graph copied')
    }) })
  }

  onunload() {
    for (const m of [this.doors, this.tools] as Map<any, { destroy(): void }>[]) { m.forEach(t => t.destroy()); m.clear() }
  }

  private activeView() { return (this.app.workspace as any).activeLeaf?.view }

  private withTool(checking: boolean, f: (t: Ligne) => void) {
    const t = this.tools.get(this.activeView())
    if (t && !checking) f(t)
    return !!t
  }

  private sync() {
    const lib = (window as any).ExcalidrawLib, seen = new Set<any>()
    for (const leaf of this.app.workspace.getLeavesOfType('excalidraw')) {
      const v: any = leaf.view, api = v.excalidrawAPI, host = v.contentEl?.querySelector('.excalidraw')
      if (!api || !host || !lib) continue
      seen.add(v)
      const t = this.tools.get(v), d = this.doors.get(v)
      if (!d?.fits || t?.api !== api) {
        d?.destroy()
        this.doors.set(v, new Door({ api, mount: host.parentElement ?? host, app: host, convert: lib.convertToExcalidrawElements,
          svg: o => lib.exportToSvg(o), focused: () => this.activeView() === v }))
      }
      if (t && t.api === api && host.contains(t.layer)) continue
      t?.destroy()
      this.tools.set(v, new Ligne(api, host, lib.convertToExcalidrawElements, () => this.activeView() === v,
        o => lib.exportToSvg(o)))
    }
    for (const m of [this.doors, this.tools] as Map<any, { destroy(): void }>[])
      for (const [v, t] of m) if (!seen.has(v)) { t.destroy(); m.delete(v) }
  }
}
