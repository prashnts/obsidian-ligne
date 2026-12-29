"""Checks the magnifier, the lasso a resting finger begins, unlocking, and shapes that are only offered.

    python tools/ink-lens.py OUT_DIR [shapes] [lens] [touch] [turned]      all four, or some: each stands alone
"""
import sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from inklib import JS, Checks, srv

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True); check = Checks()
PARTS = sys.argv[2:] or ['shapes', 'lens', 'touch', 'turned']
with sync_playwright() as pw:
    b = pw.chromium.launch(); page = b.new_context(viewport={'width': 669, 'height': 951}, device_scale_factor=2, has_touch=True).new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    page.goto(f'http://127.0.0.1:{srv.server_port}/?blank'); page.wait_for_function('window.door?.ink'); page.evaluate(JS + ';0'); time.sleep(.6)
    run = lambda js: page.evaluate('async () => {' + js + '}')
    shot = lambda n: page.screenshot(path=OUT / f'{n}.png')
    if not run('return door.ink.isOpen'): page.click('.ligne-inkbtn'); time.sleep(.3)
    scene = lambda: run("""const mk = o => ({ strokeColor: '#1e1e1e', roughness: 0, strokeWidth: 1, fillStyle: 'solid', locked: true, ...o })
           T.api().updateScene({ elements: door.home.convert([mk({ type: 'rectangle', x: 200, y: 250, width: 60, height: 90, backgroundColor: '#a5d8ff' }), mk({ type: 'ellipse', x: 240, y: 300, width: 40, height: 40, backgroundColor: '#ffc078' }),
             mk({ type: 'text', x: 205, y: 262, text: 'cap 0.3', fontSize: 10 }), mk({ type: 'rectangle', x: 70, y: 700, width: 520, height: 160 }), mk({ type: 'text', x: 90, y: 720, text: 'locked, draw on top', fontSize: 20 })]), captureUpdate: 'NEVER' })
           door.ink.select([]); door.ink.look({ x: 0, y: 0, z: 1 }); door.ink.pick('pen'); await T.sleep(400)""")
    part = "const part = a => T.els().find(e => e.customData?.ink?.lens?.as === a), mid = e => [e.x + e.width / 2, e.y + e.height / 2]; "

    if 'shapes' in PARTS:
        scene()
        # shapes: offered, taken by lifting, undone to the stroke as it was drawn
        wavy = "T.path([330, 120], [560, 160], 40, t => 5 * Math.sin(t * 9))"
        run(f"await T.line('pen', {wavy}, {{ hold: 700 }}); await T.sleep(200)")
        straight = "const p = T.els().at(-1).points, q = p.at(-1), l = Math.hypot(...q); return Math.max(...p.map(v => Math.abs(v[0] * q[1] - v[1] * q[0]) / l))"
        check('held and lifted: straight', run(straight), lambda v: v < .1)
        n = run('return T.els().length'); run('door.ink.undo(); await T.sleep(500)')
        check('undo: my own line is back', [run('return T.els().length'), run(straight)], lambda v: v[0] == n and v[1] > 3)
        run('door.ink.undo(); await T.sleep(500)'); check('undo again: gone', run('return T.els().length'), n - 1)
        run(f"""const p = {wavy}; T.ev('pointerdown', 1, 'pen', ...p[0]); for (const q of p.slice(1)) {{ await T.sleep(4); T.ev('pointermove', 1, 'pen', ...q) }} await T.sleep(750); window.offered = !!door.ink.doing.shape""")
        check('a rest offers a line', run('return offered')); shot('1-offered')
        run("""for (const q of T.path([560, 160], [560, 60], 20)) { await T.sleep(4); T.ev('pointermove', 1, 'pen', ...q) } window.offered = !!door.ink.doing.shape; T.ev('pointerup', 1, 'pen', 560, 60); await T.sleep(200)""")
        check('drawn on: it was only a thought', [run('return offered'), run(straight) > 3], [False, True])
        run("door.ink.set({ tidy: false }); await T.line('pen', T.path([330, 200], [560, 210], 30, t => 4 * Math.sin(9 * t)), { hold: 750 }); await T.sleep(150); door.ink.set({ tidy: true })")
        check('switched off: as drawn', run(straight), lambda v: v > 2)

    if 'lens' in PARTS:
        # a circle around the part, by hand
        scene()
        run("door.ink.pick('lens'); await T.line('pen', T.round(232, 300, 58)); await T.sleep(60)"); shot('2-just-made'); time.sleep(.6); shot('3-lens')
        check('ring, line, disc, picture', run("return T.els().slice(-4).map(e => e.customData?.ink?.lens?.as + ' ' + e.type)"), ['ring ellipse', 'lead line', 'disc ellipse', 'view image'])
        check('larger, in sight, off the ring', run(part + "const r = part('ring'), d = part('disc'), [x, y] = mid(d), [a, b] = mid(r); return [d.width / r.width, x - d.width / 2 > 45 && x + d.width / 2 < 669 && y - d.width / 2 > 0 && y + d.width / 2 < 951, Math.hypot(x - a, y - b) > (d.width + r.width) / 2]"), lambda v: v[0] > 1.8 and v[1] and v[2])
        check('the pen is in hand again', run("return [door.ink.prefs.tool, T.sel()]"), ['pen', 2])
        check('another tool and it stays selected', run("door.ink.pick('marker'); const a = T.sel(); door.ink.pick('pen'); return [a, T.sel()]"), [2, 2])
        check('its picture is there', run(part + "const f = T.api().getFiles()[part('view').fileId]; return f.dataURL.length"), lambda v: v > 4000)
        # held picture and drawn one agree
        run(part + "const [x, y] = mid(part('disc')); await T.line('pen', T.path([x - 60, y - 20], [x + 50, y + 30], 30, t => 12 * Math.sin(8 * t))); await T.sleep(200)")
        check('the pen draws on it', run("const e = T.els().at(-1); return [e.type, T.sel()]"), ['freedraw', 0]); shot('4-drawn-on')
        # a finger rests on it, then moves it: the stroke goes along, the ring stays, the line follows
        run(part + """const d = part('disc'), [x, y] = mid(d); window.was = { d: mid(d), r: mid(part('ring')), s: [T.els().at(-1).x, T.els().at(-1).y] }; const X = x + 80, Y = y + 60; await T.sleep(600)
            T.ev('pointerdown', 5, 'touch', X, Y, { r: 20 }); await T.sleep(620); window.sel1 = T.sel(); for (let i = 1; i <= 20; i++) { await T.sleep(8); T.ev('pointermove', 5, 'touch', X - 3 * i, Y + 6 * i, { r: 20 }) }"""); shot('5-moving')
        run("T.ev('pointerup', 5, 'touch', 0, 0); await T.sleep(400)"); shot('6-moved')
        check('finger moves it, strokes along, ring stays', run(part + "const d = mid(part('disc')), r = mid(part('ring')), s = T.els().find(e => e.type === 'freedraw' && Math.abs(e.x - was.s[0] + 60) < 12); return [Math.round(d[0] - was.d[0]), Math.round(d[1] - was.d[1]), r[0] === was.r[0], !!s]"), lambda v: abs(v[0] + 60) < 12 and abs(v[1] - 120) < 12 and v[2] and v[3])
        ends = part + "const l = part('lead'), r = part('ring'), d = part('disc'), a = [l.x, l.y], b = [l.x + l.points[1][0], l.y + l.points[1][1]], q = (p, e) => Math.abs(Math.hypot(p[0] - mid(e)[0], p[1] - mid(e)[1]) - e.width / 2); return Math.max(q(a, r), q(b, d))"
        check('the line ends on both', run(ends), lambda v: v < .6)
        # lighter
        run("const i = document.querySelector('.ink-strip input'); i.value = .8; i.oninput(); await T.sleep(60)"); shot('7-lighter')
        run("document.querySelector('.ink-strip input').onchange(); await T.sleep(300)"); check('lighter', run(part + "return part('view').opacity"), 20)
        # the ring moved: another part in the picture; one step to undo
        run(part + "window.file = part('view').fileId; door.ink.pick('select'); const r = part('ring'), [x, y] = mid(r); await T.line('pen', [[x - r.width / 2, y], [x - r.width / 2, y]]); await T.sleep(100); window.one = [...door.ink.sel]; T.ev('pointerdown', 1, 'pen', x, y); for (let i = 1; i <= 20; i++) { await T.sleep(6); T.ev('pointermove', 1, 'pen', x - i, y - 2 * i) }"); shot('8-ring-moving')
        run("T.ev('pointerup', 1, 'pen', 0, 0); await T.sleep(500)"); shot('9-ring-moved')
        check('ring moved: a new picture', run(part + "return [one.length, part('view').fileId !== file]"), [1, True]); check('and the line', run(ends), lambda v: v < .6)
        run("door.ink.undo(); await T.sleep(600)"); check('one undo', run(part + "return part('view').fileId === file"))
        # bigger
        run(part + "door.ink.select([part('disc').id, part('view').id]); window.w0 = part('disc').width; window.file = part('view').fileId; const f = door.ink.frame().at[2], c = T.cam(), s = [(f[0] + c.x) * c.z, (f[1] + c.y) * c.z]; await T.line('pen', T.path(s, [s[0] + 40, s[1] + 40])); await T.sleep(500)")
        check('a corner makes it bigger, sharp again', run(part + "return [part('disc').width / w0, part('view').fileId !== file]"), lambda v: 1.1 < v[0] < 1.4 and v[1]); shot('10-bigger')
        n = run('return T.els().length'); page.click('.ink-strip [title="Delete"]'); time.sleep(.3)
        check('delete takes all four, what was drawn on it stays', run('return T.els().length'), n - 4)

    if 'touch' in PARTS:
        # a finger rests on the paper: the lasso, by the finger
        scene()
        run("""door.ink.pick('pen'); door.ink.select([]); await T.line('pen', T.path([400, 500], [470, 520])); await T.sleep(700)
               T.ev('pointerdown', 6, 'touch', 360, 460, { r: 20 }); await T.sleep(560); window.tool = door.ink.tool"""); shot('11-finger-rests')
        run("for (const p of [[360, 460], [520, 460], [520, 560], [360, 560], [362, 462]].flatMap((p, i, a) => i ? T.path(a[i - 1], p, 8) : [])) { await T.sleep(5); T.ev('pointermove', 6, 'touch', ...p, { r: 20 }) } T.ev('pointerup', 6, 'touch', 362, 462); await T.sleep(100)")
        check('finger: lasso, once', run('return [tool, T.sel(), door.ink.tool]'), ['select', 1, 'pen']); shot('12-lassoed')
        # or it lifts, and the pen draws it
        run("door.ink.select([]); T.ev('pointerdown', 6, 'touch', 360, 460, { r: 20 }); await T.sleep(560); T.ev('pointerup', 6, 'touch', 360, 460); await T.sleep(300); await T.line('pen', T.round(435, 510, 70)); await T.sleep(100)")
        check('finger lifts, the pen lassoes', run('return [T.sel(), door.ink.tool]'), [1, 'pen'])
        run("const e = T.els().at(-1); window.x0 = e.x; await T.line('pen', T.path([435, 510], [475, 510])); await T.sleep(150)"); check('and moves it', run('return Math.round(T.els().at(-1).x - x0)'), 40)
        # the palm of the hand that writes: a stroke as ever
        n = run('return T.els().length')
        run("door.ink.select([]); await T.sleep(700); T.ev('pointerdown', 7, 'touch', 480, 620, { r: 24 }); await T.sleep(560); await T.line('pen', T.path([360, 520], [400, 560])); T.ev('pointerup', 7, 'touch', 480, 620); await T.sleep(150)")
        check('a palm that rests: the pen writes', run('return [T.els().length, T.els().at(-1).type, T.sel()]'), [n + 1, 'freedraw', 0])
        # locked things
        run("door.ink.pick('select'); await T.line('pen', [[150, 730], [150, 730]]); await T.sleep(100)"); shot('13-locked')
        check('locked: picked, only to be unlocked', run("return [T.sel(), [...document.querySelectorAll('.ink-strip button')].map(b => b.title).join()]"), [1, 'Unlock'])
        page.click('.ink-strip [title="Unlock"]'); run("const e = T.els().find(e => door.ink.sel.has(e.id)); window.id0 = e.id; window.y0 = e.y; await T.line('pen', T.path([150, 730], [150, 790])); await T.sleep(200)")
        check('unlocked, moved', run('return Math.round(T.els().find(e => e.id === id0).y - y0)'), 60)
        page.click('.ink-strip [title="Lock"]'); check('locked again', run('return T.els().find(e => e.id === id0).locked'))
        # a finger taps with the lasso in hand
        run("await T.sleep(500); T.ev('pointerdown', 8, 'touch', 150, 790, { r: 20 }); await T.sleep(60); T.ev('pointerup', 8, 'touch', 150, 790); await T.sleep(100)"); check('a finger picks too', run('return T.sel()'), 1)
        # near the edge the view comes along
        run("door.ink.select([]); door.ink.pick('pen'); const e = T.els().filter(e => e.type === 'freedraw').at(-1); door.ink.pick('select'); door.ink.select([e.id]); window.c0 = T.cam(); const x = e.x + e.width / 2, y = e.y + e.height / 2; T.ev('pointerdown', 1, 'pen', x, y); for (const p of T.path([x, y], [660, 500], 20)) { await T.sleep(5); T.ev('pointermove', 1, 'pen', ...p) } await T.sleep(500); window.c1 = T.cam(); T.ev('pointerup', 1, 'pen', 660, 500); await T.sleep(200); window.id1 = e.id")
        check('dragged to the edge: the view goes on', run('const e = T.els().find(e => e.id === id1); return [Math.round(c1.x - c0.x), Math.round((e.x + e.width / 2 + c1.x) - 660)]'), lambda v: v[0] < -80 and abs(v[1]) < 12)
    if 'turned' in PARTS:
        scene()
        run("door.ink.select([]); door.ink.look({ x: 60, y: 40, z: 1.3, a: .35 }); await T.sleep(300); door.ink.pick('lens'); const c = T.cam(), s = [(232 + c.x) * c.z, (300 + c.y) * c.z], q = [s[0] * Math.cos(c.a) - s[1] * Math.sin(c.a), s[0] * Math.sin(c.a) + s[1] * Math.cos(c.a)]; await T.line('pen', T.round(...q, 60)); await T.sleep(40)"); shot('14-turned-held'); time.sleep(.6); shot('15-turned')
        run("door.ink.show('lens'); await T.sleep(100)"); shot('16-card'); run("door.ink.show('pen'); await T.sleep(100)"); shot('17-card-pen'); run("door.ink.show('')")
        run("door.ink.leave(); await T.sleep(900)"); shot('18-excalidraw')
    check('no errors', errs, [])
    b.close()
print(f'{check.ok} ok, {check.bad} bad'); sys.exit(bool(check.bad))
