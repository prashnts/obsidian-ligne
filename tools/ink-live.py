"""Checks that a stroke looks the same while it is drawn and once the pen is up. Told: the largest colour difference
anywhere, 0 .. 255; in a patch of 3 x 3 device px; how many pixels. Edges differ by a few pixels where a tile ends,
as the browser cuts lines there (none with one big tile); a patch must not.

    uv run python tools/ink-live.py OUT
"""
import io, sys, time
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from inklib import JS, Checks, srv

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); check = Checks()
with sync_playwright() as pw:
    b = pw.chromium.launch(); page = b.new_context(viewport={'width': 700, 'height': 800}, device_scale_factor=2, has_touch=True).new_page(); errors = []
    page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{srv.server_port}/?blank'); page.wait_for_function('window.door?.ink'); page.evaluate(JS + ';0'); time.sleep(.5)
    run = lambda js: page.evaluate('async () => {' + js + '}')
    def see():
        time.sleep(.25); return np.asarray(Image.open(io.BytesIO(page.screenshot())).convert('RGB')).astype(int)
    def patch(d):
        n = np.lib.stride_tricks.sliding_window_view(d, (3, 3)); return int(n.min((2, 3)).max())
    def jump(name, tool, colour, pts):
        """Draws, looks, lifts, looks again."""
        run(f"door.ink.pick('{tool}'); door.ink.colour('{colour}'); await T.sleep(60); window.P = {pts}; T.ev('pointerdown', 1, 'pen', ...P[0]); for (const p of P.slice(1)) {{ await T.sleep(3); T.ev('pointermove', 1, 'pen', ...p) }}")
        a = see(); run("T.ev('pointerup', 1, 'pen', ...P.at(-1)); await T.sleep(100)"); z = see(); d = np.abs(a - z).max(2)
        d[:, :110] = 0                                 # the bar: its colours change places
        v = [int(d.max()), patch(d), int((d > 2).sum())]; good = lambda v: v[1] <= 2 and v[2] < 400; check(name, v, good)
        if not good(v): Image.fromarray(np.hstack([a, z, np.repeat((d * 4).clip(0, 255)[:, :, None], 3, 2)]).astype('uint8')).save(out / (name.replace(' ', '-').replace(',', '') + '.png'))
    def all_(turned):
        run("door.ink.tune('marker', { width: 27 })")
        jump(turned + 'pen', 'pen', '#474444', 'T.path([150, 200], [600, 230], 40, t => 20 * Math.sin(20 * t))')
        jump(turned + 'marker over the line', 'marker', '#6dc1b3', 'T.path([150, 190], [600, 240])')
        jump(turned + 'marker over a marker', 'marker', '#6dc1b3', 'T.path([300, 120], [320, 420])')
        jump(turned + 'another colour over both', 'marker', '#ffce2b', 'T.path([180, 330], [560, 130])')
        jump(turned + 'highlighter', 'light', '#fa7fb1', 'T.path([200, 150], [500, 300])')
        jump(turned + 'fill, under the markers', 'fill', '#f3ba38', 'T.round(330, 220, 90)')
        jump(turned + 'fill that crosses itself', 'fill', '#71c047', 'Array.from({ length: 60 }, (_, i) => [420 + 110 * Math.sin(i / 59 * 12.6), 330 + 60 * Math.sin(i / 59 * 18.8 + 1)])')
        jump(turned + 'nib over it all', 'nib', '#072b67', 'T.path([200, 260], [560, 180], 40, t => 25 * Math.sin(9 * t))')
        run("const u = door.ink.cam, o = T.els().length; door.ink.pick('text'); await T.line('pen', [[250, 300], [250, 300]]); await T.sleep(150)"); page.keyboard.type('Nunito'); page.keyboard.press('Control+Enter'); time.sleep(.4)
        jump(turned + 'marker over writing', 'marker', '#5a6edc', 'T.path([220, 300], [420, 305])')
        run("door.ink.pick('select'); door.ink.select([T.els().find(e => e.customData?.ink?.low).id]); door.ink.pile(true); door.ink.select([]); await T.sleep(200)")
        jump(turned + 'over a marker put to the front', 'marker', '#bb3e45', 'T.path([350, 120], [360, 420])')
        jump(turned + 'pen again', 'pen', '#474444', 'T.path([150, 400], [600, 130])')
    all_('')
    Image.fromarray(see().astype('uint8')).save(out / 'all.png')
    run("door.ink.select(T.els().map(e => e.id)); door.ink.bin(); door.ink.look({ x: 60, y: -40, z: 1.37, a: .4 }); await T.sleep(300)")
    all_('turned: ')
    run("door.ink.set({ sorted: false })"); jump('as drawn: marker', 'marker', '#6dc1b3', 'T.path([200, 150], [560, 380])')
    # an area drawn here is the one Excalidraw draws
    v = run("""const e = T.els().find(e => e.type === 'line' && e.points.length > 50), s = await door.home.svg({ elements: [e], appState: { exportBackground: false, viewBackgroundColor: '#fff', exportWithDarkMode: false }, files: {}, exportPadding: 0, skipInliningFonts: true })
           const p = [...s.querySelectorAll('path')].filter(p => p.getAttribute('fill') !== 'none'), m = door.ink.marks.mark(e.id); return [p.length, p[0].getAttribute('fill-rule'), m.ink.odd, p[0].getAttribute('fill') === m.ink.color]""")
    check('an area is as in Excalidraw', v, [1, 'evenodd', True, True])
    # zooming while the marker is down (no shape offered meanwhile, the pen rests here)
    run("""door.ink.set({ sorted: true, tidy: false }); door.ink.pick('marker'); T.ev('pointerdown', 1, 'pen', 200, 500); for (const p of T.path([200, 500], [400, 250])) { await T.sleep(3); T.ev('pointermove', 1, 'pen', ...p) }
           door.ink.look({ x: 0, y: 0, z: 1.2, a: .1 }); await T.sleep(300)"""); a = see()
    run("T.ev('pointerup', 1, 'pen', 400, 250); await T.sleep(300)"); z = see(); d = np.abs(a - z).max(2); d[:, :110] = 0; d[:80] = 0; check('zoomed meanwhile', [int(d.max()), patch(d), int((d > 2).sum())], lambda v: v[1] <= 2 and v[2] < 400)
    check('no errors', errors, [])
    b.close()
print(f'{check.ok} ok, {check.bad} bad'); sys.exit(bool(check.bad))
