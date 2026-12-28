"""The ink layer's view: turning, lines that keep their width, a pen that opens it.
    python tools/ink-view.py OUT_DIR"""
import math, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from inklib import JS, Checks, srv

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
check = Checks()
# ink across a line at screen point (x, y), whichever way it runs: least of the sums over 24 directions, device px
WIDE = """(x, y) => { const c = document.querySelectorAll('.ink-sheets canvas')[1], g = c.getContext('2d'), d = devicePixelRatio, R = 24, n = 2 * R + 1, a = g.getImageData(Math.round(x * d) - R, Math.round(y * d) - R, n, n).data
  let best = 1e9; for (let k = 0; k < 24; k++) { const t = k * Math.PI / 24; let s = 0; for (let u = -R; u <= R; u += .25) { const X = R + u * Math.cos(t), Y = R + u * Math.sin(t), i = Math.floor(X), j = Math.floor(Y), f = X - i, h = Y - j, v = (p, q) => p < n && q < n ? a[4 * (q * n + p) + 3] / 255 : 0
    s += .25 * ((1 - f) * (1 - h) * v(i, j) + f * (1 - h) * v(i + 1, j) + (1 - f) * h * v(i, j + 1) + f * h * v(i + 1, j + 1)) } best = Math.min(best, s) } return +best.toFixed(2) }"""

with sync_playwright() as pw:
    b = pw.chromium.launch()
    page = b.new_page(viewport={'width': 669, 'height': 951}, device_scale_factor=3, has_touch=True)
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    page.goto(f'http://127.0.0.1:{srv.server_port}/?blank'); page.wait_for_function('window.door'); time.sleep(.8); page.evaluate(JS)
    run = lambda js: page.evaluate(f'async () => {{ {js} }}')
    shot = lambda n: page.screenshot(path=OUT / f'{n}.png')
    wide = lambda x, y: page.evaluate(f'({WIDE})({x}, {y})')
    mid = 'const e = T.els()[0], c = door.ink.cam, m = e.points[e.points.length >> 1], q = [e.x + m[0] + c.x, e.y + m[1] + c.y], a = c.a ?? 0; return [c.z * (q[0] * Math.cos(a) - q[1] * Math.sin(a)), c.z * (q[0] * Math.sin(a) + q[1] * Math.cos(a))]'
    check('on a touch screen it is open from the start', run('return door.ink.isOpen'))
    run("door.ink.look({ x: 0, y: 0, z: 1 }); await T.line('pen', T.path([200, 400], [460, 430], 40)); await T.sleep(200)")
    w1 = wide(*run(mid)); check('a line, device px', w1, lambda v: 2.6 < v < 3.4); shot('1-line')
    for z in (4, .3):
        run(f"door.ink.look({{ x: 330 / {z} - 330, y: 415 / {z} - 415, z: {z} }}); await T.sleep(300)")
        check(f'the same line at {z * 100:.0f}%', wide(*run(mid)), lambda v: abs(v - w1) < .5)
    # two fingers twist
    twist = lambda deg, k=1.0: run(f"""const at = (i, s) => {{ const a = {deg} * Math.PI / 180 * i / 40, r = 70 * (1 + ({k} - 1) * i / 40); return [330 + s * r * Math.cos(a), 450 + s * r * Math.sin(a)] }}
        T.ev('pointerdown', 3, 'touch', ...at(0, -1), {{ r: 20 }}); T.ev('pointerdown', 4, 'touch', ...at(0, 1), {{ r: 20 }})
        for (let i = 1; i <= 40; i++) {{ await T.sleep(6); T.ev('pointermove', 3, 'touch', ...at(i, -1), {{ r: 20 }}); T.ev('pointermove', 4, 'touch', ...at(i, 1), {{ r: 20 }}); if (i === 25) window.mid_ = 1 }}
        await T.sleep(60); T.ev('pointerup', 3, 'touch', ...at(40, -1)); T.ev('pointerup', 4, 'touch', ...at(40, 1)); await T.sleep(400)""")
    run("door.ink.look({ x: 0, y: 0, z: 1 }); await T.sleep(700)"); twist(35)
    a = run('return door.ink.cam.a'); check('two fingers turn it', math.degrees(a), lambda v: 22 < v < 36); shot('2-turned')
    check('the line, turned', wide(*run(mid)), lambda v: abs(v - w1) < .5)
    check('zoom and angle are told', run("const v = document.querySelector('.ink-view'); return [v.classList.contains('on'), v.textContent]"), lambda v: v[0] and '°' in v[1])
    # what is drawn lands under the pen, live and after
    run("await T.sleep(600); await T.line('pen', T.path([120, 700], [540, 700], 40)); await T.sleep(250)")
    check('drawn level on the screen is level there', run("const e = T.els().at(-1), q = e.points.at(-1); return Math.abs(Math.atan2(q[1], q[0]) + door.ink.cam.a)"), lambda v: v < .01)
    check('and where the pen was', wide(330, 700), lambda v: abs(v - w1) < .5)
    # shapes and text stand upright on the turned paper
    run("door.ink.pick('shape'); door.ink.tune('shape', { shape: 'box' }); await T.line('pen', T.path([380, 560], [560, 650])); await T.sleep(400)")
    check('box: size, angle', run("const e = T.els().at(-1); return [e.type, Math.round(e.width), Math.round(e.height), +(e.angle - 2 * Math.PI + door.ink.cam.a).toFixed(3)]"), lambda v: v[0] == 'rectangle' and abs(v[1] - 180) < 2 and abs(v[2] - 90) < 2 and abs(v[3]) < .002)
    check('box: its side is where it was drawn', wide(470, 560), lambda v: 2 < v < 4)
    run("door.ink.pick('text'); await T.line('pen', [[130, 600], [130, 600]]); await T.sleep(200)"); page.keyboard.type('Upright'); shot('3-typing'); page.keyboard.press('Control+Enter'); time.sleep(.5); shot('4-turned-all')
    check('text: upright on the screen', run("const e = T.els().at(-1); return [e.text, +Math.sin(e.angle + door.ink.cam.a).toFixed(4)]"), ['Upright', 0])
    # moving, the lasso, the rubber on turned paper
    run("door.ink.pick('select'); await T.line('pen', [[470, 560], [470, 560]]); await T.sleep(150); window.e0 = T.els().find(e => door.ink.sel.has(e.id)); await T.line('pen', T.path([470, 605], [470, 505])); await T.sleep(300)"); shot('5-moved')
    check('its frame stands as it does', run("const f = door.ink.frame().at; return +Math.sin(Math.atan2(f[1][1] - f[0][1], f[1][0] - f[0][0]) + door.ink.cam.a).toFixed(4)"), 0)
    check('moved up by 100 on the screen', run("const e = T.els().find(e => door.ink.sel.has(e.id)), a = door.ink.cam.a, x = e.x - e0.x, y = e.y - e0.y; return [Math.round(x * Math.cos(a) - y * Math.sin(a)), Math.round(x * Math.sin(a) + y * Math.cos(a))]"), [0, -100])
    n = run("door.ink.select([]); return T.els().length"); run("door.ink.pick('rubber'); T.ev('pointerdown', 1, 'pen', 330, 660); for (const p of T.path([330, 660], [330, 740])) { await T.sleep(4); T.ev('pointermove', 1, 'pen', ...p) } await T.sleep(60)")
    check('the rubber shows what is gone at once', wide(330, 700), lambda v: v < .3); run("T.ev('pointerup', 1, 'pen', 330, 740); await T.sleep(200)")
    check('the rubber cuts where it goes', run('return T.els().length'), n + 1); shot('5b-rubbed'); check('and there is a gap', wide(330, 700), lambda v: v < .3)
    # zoom in and turn more, write there, back out: as in Concepts
    run("door.ink.pick('pen'); door.ink.look({ ...door.ink.cam, z: 4 }); await T.sleep(300); await T.line('pen', T.path([200, 300], [400, 330], 40)); await T.sleep(300)")
    check('written at 400%', wide(300, 315), lambda v: abs(v - w1) < .5)
    page.click('.ink-view'); time.sleep(.4); check('a tap on the angle: upright', run('return door.ink.cam.a'), 0); shot('6-upright')
    page.click('.ink-view'); time.sleep(.4); check('another: 100%', run('return door.ink.cam.z'), 1); time.sleep(.3); shot('7-full')
    # how a frame does while turning a full drawing
    run("""const l = T.els()[0], E = [], r = k => (Math.random() - .5) * k; for (let i = 0; i < 5000; i++) { let x = 0, y = 0; const p = [[0, 0]]; for (let k = 0; k < 24; k++) { x += r(3) + .5; y += r(3); p.push([x, y]) } E.push({ ...l, id: 'e' + i, index: null, x: (i % 100) * 14, y: Math.floor(i / 100) * 20, points: p, pressures: p.map(() => .0228), width: 14, height: 14 }) }
        T.api().updateScene({ elements: E, captureUpdate: 'NEVER' }); await T.sleep(500); door.ink.look({ x: 0, y: 0, z: .7 }); await T.sleep(900)
        const tick = door.ink.tick.bind(door.ink); window.cost = []; door.ink.tick = t => { const a = performance.now(); tick(t); cost.push(performance.now() - a) }""")
    twist(80, 1.3); c = sorted(run('return cost')); check('5000 strokes, a frame while turning: median, worst ms', [round(c[len(c) // 2], 1), round(c[-1], 1)], lambda v: v[0] < 12); time.sleep(.5); shot('8-many')
    # left: Excalidraw upright; a pen opens the layer again unless it was left on purpose
    run("door.ink.leave(); await T.sleep(400)"); check('left', run('return [door.ink.isOpen, T.api().getAppState().width]'), [False, 669])
    pen = "const c = [...document.querySelectorAll('.excalidraw canvas')].at(-1), r = c.getBoundingClientRect(); const v = (k, x, y) => (k === 'pointerdown' ? c : T.c() ?? c).dispatchEvent(new PointerEvent(k, { pointerId: 1, pointerType: 'pen', clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1, button: 0, width: 1, height: 1 })); T.api().setActiveTool({ type: 'freedraw' }); await T.sleep(100); v('pointerdown', 200, 300); await T.sleep(60); for (let i = 1; i <= 20; i++) { v('pointermove', 200 + 5 * i, 300); await T.sleep(4) } v('pointerup', 300, 300); await T.sleep(200); return door.ink.isOpen"
    check('left on purpose: a pen is Excalidraw\'s', run(pen), False)
    run("localStorage.removeItem('ligne-ink-open'); await T.sleep(100)"); n = run('return T.api().getSceneElements().length')
    check('else a pen opens it', run(pen)); check('and its first stroke is kept', run('const e = T.els(); return [e.length, e.at(-1).customData?.ink?.px, Math.round(e.at(-1).width)]'), lambda v: v[0] == n + 1 and v[1] == 1 and v[2] > 60)
    check('no errors', errs, [])
    b.close()
print(f'{check.ok} ok, {check.bad} bad'); sys.exit(bool(check.bad))
