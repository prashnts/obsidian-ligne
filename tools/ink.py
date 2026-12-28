"""The ink layer in a real browser, with made-up pen, finger and palm events. Prints one line per
check and leaves pictures in the folder given.  Needs Playwright:
    python tools/ink.py OUT_DIR              the page as built in web/
    python tools/ink.py OUT_DIR --cdp 9341   an Obsidian from tools/headless.sh with a drawing open"""
import functools, http.server, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
WEB = Path(__file__).parent.parent / 'web'

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=WEB))
threading.Thread(target=srv.serve_forever, daemon=True).start()

JS = r"""
window.T = {
  c: () => document.querySelector('.ink-sheets canvas:last-child'),
  ev(k, id, kind, x, y, o = {}) { const r = T.c().getBoundingClientRect(); T.c().dispatchEvent(new PointerEvent(k, { pointerId: id, pointerType: kind, clientX: x + r.left, clientY: y + r.top, bubbles: true, cancelable: true, isPrimary: true, button: k === 'pointermove' ? -1 : 0, buttons: 1, width: o.r ?? 1, height: o.r ?? 1, pressure: .24 })) },
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  async line(kind, pts, o = {}) {
    const id = o.id ?? (kind === 'pen' ? 1 : 2)
    T.ev('pointerdown', id, kind, ...pts[0], o)
    for (const p of pts.slice(1)) { await T.sleep(o.dt ?? 4); T.ev('pointermove', id, kind, ...p, o) }
    if (o.hold) await T.sleep(o.hold)
    T.ev(o.cancel ? 'pointercancel' : 'pointerup', id, kind, ...pts.at(-1), o)
  },
  path: (a, b, n = 30, f = () => 0) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n + f(i / n)]),
  round: (x, y, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(i / n * 6.35), y + r * Math.sin(i / n * 6.35)]),
  els: () => door.ink.scene.els.filter(e => !e.isDeleted), api: () => door.home.api,
  kinds: () => T.els().map(e => e.type).join(' '), cam: () => ({ ...door.ink.cam }), sel: () => [...door.ink.sel].length,
}
"""
ok = bad = 0
def check(what, got, want=True):
    global ok, bad
    good = want(got) if callable(want) else got == want
    ok, bad = ok + good, bad + (not good)
    print('ok  ' if good else 'BAD ', what, '' if good and got is True else got, flush=True)

with sync_playwright() as pw:
    app = '--cdp' in sys.argv
    if app:
        b = pw.chromium.connect_over_cdp(f'http://127.0.0.1:{sys.argv[sys.argv.index("--cdp") + 1]}')
        page = next(p for c in b.contexts for p in c.pages if p.url.startswith('app://obsidian.md'))
        cdp = page.context.new_cdp_session(page)
        cdp.send('Emulation.setDeviceMetricsOverride', {'width': 669, 'height': 951, 'deviceScaleFactor': 2, 'mobile': False})
    else:
        b = pw.chromium.launch()
        page = b.new_page(viewport={'width': 669, 'height': 951}, device_scale_factor=2, has_touch=True)
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    if app: page.evaluate("window.door = [...app.plugins.plugins.ligne.doors.values()][0]; window.ligne = 1; door.ink.close()")
    else: page.goto(f'http://127.0.0.1:{srv.server_port}/?blank')
    page.wait_for_function('window.door && window.ligne'); time.sleep(.8)
    page.evaluate(JS)
    run = lambda js: page.evaluate(f'async () => {{ {js} }}')
    shot = lambda n: page.screenshot(path=OUT / f'{n}.png')
    run("T.api().updateScene({ elements: [], captureUpdate: 'NEVER' }); await T.sleep(200)")
    page.click('.ligne-inkbtn'); time.sleep(.4)
    check('opens', run('return door.ink.isOpen')); shot('1-open')
    check('Excalidraw folded', run('return T.api().getAppState().width'), 1)

    run("door.ink.look({ x: 0, y: 0, z: 1 }); door.ink.pick('pen')")
    run("await T.line('pen', T.path([120, 200], [420, 200], 40, t => 30 * Math.sin(t * 20))); await T.sleep(120)")
    check('a pen stroke is one freedraw', run('return T.kinds()'), 'freedraw')
    check('it kept the wave', run('const e = T.els()[0]; return Math.round(e.height)'), lambda h: 50 <= h <= 62)
    check('live canvas empty again', run("const c = T.c(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return d.every(v => !v)"))
    check('ink on the page canvas', run("const c = document.querySelectorAll('.ink-sheets canvas')[1], d = c.getContext('2d').getImageData(200, 300, 400, 200).data; return d.some(v => v)"))

    # a palm before, during and after the stroke: nothing moves, nothing is drawn
    run("""const c0 = T.cam(); T.ev('pointerdown', 9, 'touch', 500, 600, { r: 60 }); await T.sleep(20); T.ev('pointermove', 9, 'touch', 503, 604, { r: 66 })
           await T.line('pen', T.path([120, 300], [420, 300]), { dt: 6 }); T.ev('pointermove', 9, 'touch', 530, 650, { r: 66 }); T.ev('pointercancel', 9, 'touch', 530, 650); await T.sleep(80); window.moved_ = JSON.stringify(c0) !== JSON.stringify(T.cam())""")
    check('palm: view still', run('return window.moved_'), False); check('palm: only the stroke', run('return T.els().length'), 2)

    # one finger pans, two fingers zoom
    c0 = run('await T.sleep(500); return T.cam()')
    run("await T.line('touch', T.path([300, 500], [380, 560], 20), { dt: 8, r: 20, hold: 120 }); await T.sleep(150)")
    c1 = run('return T.cam()')
    check('finger pans', (round(c1['x'] - c0['x']), round(c1['y'] - c0['y'])), lambda d: abs(d[0] - 80) < 14 and abs(d[1] - 60) < 14)
    run("""T.ev('pointerdown', 3, 'touch', 250, 500, { r: 20 }); T.ev('pointerdown', 4, 'touch', 350, 500, { r: 20 })
           for (let i = 1; i <= 20; i++) { await T.sleep(8); T.ev('pointermove', 3, 'touch', 250 - 2.5 * i, 500, { r: 20 }); T.ev('pointermove', 4, 'touch', 350 + 2.5 * i, 500, { r: 20 }) }
           await T.sleep(100); T.ev('pointerup', 3, 'touch', 200, 500); T.ev('pointerup', 4, 'touch', 400, 500); await T.sleep(200)""")
    check('two fingers zoom', run('return T.cam().z'), lambda z: 1.6 < z < 2.05)   # the first 10 px of a spread are no zoom yet; shot('2-zoomed')

    # zoom while the pen is down: its line goes on
    run("""door.ink.look({ x: 0, y: 0, z: 1 }); T.ev('pointerdown', 1, 'pen', 150, 400); for (const p of T.path([150, 400], [300, 400], 20)) { await T.sleep(4); T.ev('pointermove', 1, 'pen', ...p) }
           door.ink.look({ x: -100, y: -200, z: 2 }); for (const p of T.path([300, 400], [500, 400], 20)) { await T.sleep(4); T.ev('pointermove', 1, 'pen', ...p) } T.ev('pointerup', 1, 'pen', 500, 400); await T.sleep(100)""")
    check('zoom while drawing', run('const e = T.els().at(-1); return [Math.round(e.width), T.els().length]'), lambda v: v == [200, 3])

    # two-finger tap undoes, three-finger tap redoes
    tap = lambda n: run(f"for (let i = 0; i < {n}; i++) T.ev('pointerdown', 20 + i, 'touch', 250 + 60 * i, 600, {{ r: 20 }}); await T.sleep(50); for (let i = 0; i < {n}; i++) T.ev('pointerup', 20 + i, 'touch', 250 + 60 * i, 600, {{ r: 20 }}); await T.sleep(500)")
    n = run('await T.sleep(260); return T.els().length'); tap(2); check('two-finger tap undoes', run('return T.els().length'), n - 1)
    tap(3); check('three-finger tap redoes', run('return T.els().length'), n)

    # held at the end: a straight line, a circle
    run("door.ink.look({ x: 0, y: 0, z: 1 }); await T.line('pen', T.path([120, 500], [420, 506], 30, t => 3 * Math.sin(t * 9)), { hold: 620 }); await T.sleep(100)")
    check('held line is straight', run('const p = T.els().at(-1).points; return Math.max(...p.map(q => Math.abs(q[1] - p[0][1])))'), lambda v: v < .6)
    run("await T.line('pen', T.round(280, 640, 70), { hold: 620 }); await T.sleep(100)"); shot('3-shapes')
    check('held circle', run('const e = T.els().at(-1); return [Math.round(e.width), Math.round(e.height)]'), lambda v: abs(v[0] - 140) < 5 and abs(v[1] - 140) < 5)

    # markers go under the ink, the rubber cuts, one undo brings it back
    run("door.ink.pick('marker'); await T.line('pen', T.path([100, 640], [460, 640])); await T.sleep(120)")
    check('marker under the ink', run('return T.els().findIndex(e => e.opacity < 100)'), lambda i: 0 <= i < run('return T.els().length') - 1); shot('4-marker')
    n = run('return T.els().length')
    run("door.ink.pick('rubber'); await T.line('pen', T.path([280, 540], [280, 740])); await T.sleep(120)"); shot('5-rubbed')
    m = run('return T.els().length'); check('rubber cuts', m, lambda v: v > n)
    run("door.ink.undo(); await T.sleep(500)"); check('one undo restores it', run('return T.els().length'), n)

    # lasso, move, scale, duplicate, colour
    run("door.ink.pick('select'); await T.line('pen', [[180, 550], [380, 550], [380, 740], [180, 740], [180, 550]].flatMap((p, i, a) => i ? T.path(a[i - 1], p, 10) : [p])); await T.sleep(100)")
    check('lasso takes the circle', run('return T.sel()'), 1); shot('6-lasso')
    run("const e = T.els().find(e => door.ink.sel.has(e.id)); window.at0 = [e.x, e.y]; await T.line('pen', T.path([280, 640], [380, 700])); await T.sleep(200)")
    check('drag moves it', run('const e = T.els().find(e => door.ink.sel.has(e.id)); return [Math.round(e.x - at0[0]), Math.round(e.y - at0[1])]'), [100, 60]); shot('7-moved')
    run("T.ev('pointerdown', 1, 'pen', ...[0]); T.ev('pointerup', 1, 'pen', 0, 0)") if False else None
    run("const f = door.ink.frame(), p = f.at[2]; const c = T.cam(), s = [(p[0] + c.x) * c.z, (p[1] + c.y) * c.z]; await T.line('pen', T.path(s, [s[0] + 60, s[1] + 60])); await T.sleep(200)")
    check('corner scales it', run('const e = T.els().find(e => door.ink.sel.has(e.id)); return Math.round(e.width)'), lambda w: 185 < w < 205)
    n = run('return T.els().length'); page.click('.ink-strip .ink-btn[title="Duplicate"]'); time.sleep(.2); check('duplicate', run('return T.els().length'), n + 1)
    page.click('.ink-strip .ink-btn[title="Delete"]'); time.sleep(.2); check('delete', run('return T.els().length'), n)

    # a finger resting on something takes it along
    run("""door.ink.pick('pen'); door.ink.look({ x: 0, y: 0, z: 1 }); await T.sleep(50); const e = T.els()[0]; window.at0 = [e.x, e.y]; window.id0 = e.id
           T.ev('pointerdown', 5, 'touch', e.x + e.points[0][0] + 2, e.y + e.points[0][1], { r: 20 }); await T.sleep(650); const x = e.x + 2, y = e.y
           for (let i = 1; i <= 10; i++) { await T.sleep(10); T.ev('pointermove', 5, 'touch', x + 5 * i, y + 4 * i, { r: 20 }) } T.ev('pointerup', 5, 'touch', x + 50, y + 40); await T.sleep(200)""")
    check('finger hold moves a thing', run('const e = T.els().find(e => e.id === id0); return [Math.round(e.x - at0[0]), Math.round(e.y - at0[1])]'), lambda v: abs(v[0] - 48) < 8 and abs(v[1] - 40) < 8); shot('8-held')

    # shapes and text
    run("door.ink.select([]); door.ink.pick('shape'); await T.line('pen', T.path([80, 780], [300, 860])); await T.sleep(200)")
    check('arrow', run('return T.els().at(-1).type'), 'arrow')
    run("door.ink.pick('text'); await T.line('pen', [[330, 800], [330, 800]]); await T.sleep(200)")
    page.keyboard.type('Nunito ok'); shot('9-typing'); page.keyboard.press('Control+Enter'); time.sleep(.4)
    check('text', run('const e = T.els().at(-1); return [e.type, e.text]'), ['text', 'Nunito ok'])
    # a picture: put in, background out, crop, grey, mirrored
    run("""const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d')
           const bg = g.createLinearGradient(0, 0, 900, 0); bg.addColorStop(0, '#f4f1ea'); bg.addColorStop(1, '#d9d5cc'); g.fillStyle = bg; g.fillRect(0, 0, 900, 600)
           g.fillStyle = '#c0392b'; g.beginPath(); g.arc(400, 300, 190, 0, 7); g.fill(); g.fillStyle = '#e6e2d8'; g.beginPath(); g.arc(400, 300, 70, 0, 7); g.fill(); g.fillStyle = '#2c5fa8'; g.fillRect(560, 250, 200, 90)
           const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); door.ink.look({ x: 0, y: 0, z: 1 }); await door.ink.files([new File([b], 'thing.jpg', { type: 'image/jpeg' })], [330, 300]); await T.sleep(500)""")
    check('picture in', run('const e = T.els().at(-1); return [e.type, Math.round(e.width), T.sel()]'), lambda v: v[0] == 'image' and v[2] == 1); shot('p1-in')
    one = 'const e = T.els().find(e => door.ink.sel.has(e.id)); '
    page.click('.ink-strip [title="Take the background out"]'); time.sleep(1.2); shot('p2-cut')
    check('background out: a new file', run(one + 'return [e.customData.ink.from !== e.fileId, T.api().getFiles()[e.fileId].mimeType]'), [True, 'image/png'])
    run(one + "await T.line('pen', [[e.x + e.width * 400 / 900, e.y + e.height / 2], [e.x + e.width * 400 / 900, e.y + e.height / 2]]); await T.sleep(1200)"); shot('p3-hole')
    check('touching the hole adds to it', run(one + 'return e.customData.ink.cut.at.length'), 1)
    page.click('.ink-strip [title="Crop"]'); time.sleep(.3); shot('p4-crop')
    run(one + "window.w0 = e.width; window.r0 = e.x + e.width; await T.line('pen', T.path([e.x + e.width, e.y + e.height], [e.x + e.width - 80, e.y + e.height - 30])); await T.sleep(100)"); shot('p5-cropping')
    page.click('.ink-strip [title="Done"]'); time.sleep(.4)
    check('cropped', run(one + 'return [Math.round(w0 - e.width), !!e.crop]'), lambda v: abs(v[0] - 80) < 4 and v[1])
    page.click('.ink-strip [title="Mirror"]'); time.sleep(.2); page.click('.ink-strip [title="Grey"]'); time.sleep(1.2); shot('p6-grey')
    check('grey and mirrored', run(one + 'return [e.scale[0], e.customData.ink.grey]'), [-1, True])
    # things line up while moved; the ruler
    run("""T.api().updateScene({ elements: [...T.els(), ...door.home.convert([{ type: 'rectangle', x: 100, y: 640, width: 120, height: 60 }, { type: 'rectangle', x: 330, y: 760, width: 90, height: 60 }])] }); await T.sleep(100)
           const [a, b] = T.els().slice(-2); window.b0 = b.id; door.ink.pick('select'); door.ink.select([b.id]); T.ev('pointerdown', 1, 'pen', 375, 790); for (const p of T.path([375, 790], [377, 674])) { await T.sleep(4); T.ev('pointermove', 1, 'pen', ...p) }"""); shot('g1-guides')
    run("T.ev('pointerup', 1, 'pen', 377, 674); await T.sleep(150)"); check('lined up', run('const e = T.els().find(e => e.id === b0); return e.y'), 640)
    run("door.ink.pick('pen'); door.ink.setRuler(true); await T.line('touch', T.path([600, 480], [570, 330], 12), { dt: 8, r: 20 }); await T.sleep(80); const r = door.ink.rule; const a = r.a; const at = (u, v) => [r.c[0] + u * Math.cos(a) - v * Math.sin(a), r.c[1] + u * Math.sin(a) + v * Math.cos(a)]; await T.line('pen', Array.from({ length: 41 }, (_, i) => at(-140 + 7 * i, -44 + 6 * Math.sin(i * .8)))); await T.sleep(150)"); shot('r1-ruler')
    check('ruled line', run("const p = T.els().at(-1).points, q = p.at(-1), l = Math.hypot(...q); return [T.els().at(-1).type, Math.max(...p.map(v => Math.abs(v[0] * q[1] - v[1] * q[0]) / l)), Math.abs(Math.atan2(q[1], q[0]) - door.ink.rule.a)]"), lambda v: v[0] == 'freedraw' and v[1] < .15 and v[2] < .01)
    run('door.ink.setRuler(false)')
    for c in ['pen', 'marker', 'paper']:
        run(f"door.ink.show('{c}')"); time.sleep(.15); shot(f'card-{c}')
    run("door.ink.show('')")
    # and back: Excalidraw draws the same
    time.sleep(.6); shot('10-ink'); run("door.ink.leave(); await T.sleep(500)"); shot('11-excalidraw')
    check('Excalidraw back to size', run("const s = T.api().getAppState(), r = door.home.app.getBoundingClientRect(); return [s.width - r.width, s.height - r.height]"), [0, 0])
    check('no errors', errs, [])
    if not app:
        n = run('return T.els().length'); time.sleep(.8); page.reload(); page.wait_for_function('window.door'); time.sleep(1.2); page.evaluate(JS)
        check('the page keeps the drawing, pictures too', run("const e = T.api().getSceneElements(); return [e.length, e.filter(e => e.type === 'image').every(e => T.api().getFiles()[e.fileId])]"), [n, True])
    if app: print('saved file:', run("await app.workspace.getLeavesOfType('excalidraw')[0].view.save?.(); await T.sleep(800); return (await app.vault.read(app.workspace.getLeavesOfType('excalidraw')[0].view.file)).length"))
    else: b.close()
print(f'{ok} ok, {bad} bad')
sys.exit(bool(bad))
