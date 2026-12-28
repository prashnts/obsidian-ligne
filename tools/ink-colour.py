"""Checks the bar's colour, what lies over what, and that a browser's dark mode leaves the colours alone.

    uv run python tools/ink-colour.py OUT [darkreader.js]
"""
import io, json, sys, time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from inklib import JS, Checks, srv

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); check = Checks(); url = f'http://127.0.0.1:{srv.server_port}/?blank'
# saved before there was one colour for all
OLD = {'v': 3, 'tool': 'pen', 'slots': [{'id': i, 'color': c, 'width': w, 'sizes': [w]} for i, c, w in (('pen', '#474444', 1), ('nib', '#474444', 3), ('marker', '#ffce2b', 8), ('light', '#5a6edc', 20), ('fill', '#f3ba38', 1))]}

def rgb(c): return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
def near(a, b): return max(abs(x - y) for x, y in zip(a, b)) <= 3

with sync_playwright() as pw:
    b = pw.chromium.launch()
    def open_(dark=False, w=951, h=630, extra=None):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, color_scheme='dark' if dark else 'light'); page = c.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url); page.wait_for_function('window.door?.ink'); page.evaluate(JS + ';0'); time.sleep(.6)
        run = lambda js: page.evaluate('async () => {' + js + '}')
        def shot(n): page.screenshot(path=out / f'{n}.png')
        def shown(sel):
            """The colour in the middle of an element as it is on the screen."""
            r = page.locator(sel).first.bounding_box(); im = Image.open(io.BytesIO(page.screenshot())).convert('RGB'); return im.getpixel((int((r['x'] + r['width'] / 2) * 2), int((r['y'] + r['height'] / 2) * 2)))
        return page, run, shot, shown
    errors = []
    page, run, shot, shown = open_()
    key = run("return Object.keys(localStorage).find(k => /ink$/.test(k)) ?? 'ligne-ink'")
    page.evaluate('([k, v]) => localStorage.setItem(k, v)', [key, json.dumps(OLD)]); page.goto(url); page.wait_for_function('window.door?.ink'); page.evaluate(JS + ';0'); time.sleep(.6)
    check('the pen\'s colour is the colour, the others beside it', run('return [door.ink.prefs.color, door.ink.prefs.near]'), ['#474444', ['#474444', '#ffce2b', '#5a6edc', '#f3ba38']])
    shot('1-bar')

    # a strip as in the TV drawing: outline, then colour, then another fill
    run("await T.line('pen', T.path([200, 200], [500, 200])); await T.sleep(150)")
    page.click('.ink-bar [data-id=marker]'); page.click('.ink-colour'); page.click('.ink-card [title="#6dc1b3"]'); time.sleep(.1); shot('2-card')
    check('a colour taken: the tool stays', run('return [door.ink.prefs.color, door.ink.prefs.tool]'), ['#6dc1b3', 'marker'])
    check('not in the row before it is drawn with', run("return door.ink.prefs.near.includes('#6dc1b3')"), False)
    run("await T.line('pen', T.path([200, 204], [500, 204])); await T.sleep(150)")
    check('drawn with: there, the others in their places', run('return door.ink.prefs.near'), ['#474444', '#6dc1b3', '#5a6edc', '#f3ba38'])
    page.click('.ink-bar [data-id=fill]'); page.click('.ink-near [title="#f3ba38"]')
    run("await T.line('pen', T.round(350, 204, 60)); await T.sleep(250)"); page.click('.ink-near [title="#474444"]'); page.click('.ink-bar [data-id=pen]')
    order = "return T.els().map(e => e.type === 'line' ? 'fill' : e.customData?.ink?.low ? 'marker' : 'pen')"
    check('fill, marker, pen, whatever came first', run(order), ['fill', 'marker', 'pen']); shot('3-sorted')
    run("door.ink.set({ sorted: false }); door.ink.pick('marker'); await T.line('pen', T.path([350, 120], [350, 300])); await T.sleep(250)")
    check('or as drawn', run(order), ['fill', 'marker', 'pen', 'marker']); shot('4-as-drawn')
    run('door.ink.set({ sorted: true })')

    # the rubber in hand, then a colour: one wants to draw
    page.click('.ink-bar [data-id=rubber]'); page.click('.ink-near [title="#5a6edc"]')
    check('a colour with the rubber in hand: the last tool again', run('return [door.ink.prefs.color, door.ink.prefs.tool]'), ['#5a6edc', 'marker'])
    run("door.ink.select([T.els().at(-2).id]); await T.sleep(50)"); page.click('.ink-near [title="#f3ba38"]')
    check('with something selected: that too', run('return [door.ink.prefs.color, T.els().at(-2).strokeColor, T.sel()]'), ['#f3ba38', '#f3ba38', 1])
    run('door.ink.select([])')

    # low screens
    inside = "const b = document.querySelector('.ink-bar'), r = b.getBoundingClientRect(); return [b.classList.contains('tight'), b.scrollHeight <= b.clientHeight + 1, r.top >= 0 && r.bottom <= innerHeight]"
    page.set_viewport_size({'width': 1115, 'height': 630}); time.sleep(.3); check('the bar fits 630 px', run(inside), lambda v: v[1] and v[2])
    page.set_viewport_size({'width': 951, 'height': 537}); time.sleep(.3); check('and 537, tighter', run(inside), [True, True, True]); shot('5-low')

    # the browser in dark mode; then an extension that repaints the page
    page, run, shot, shown = open_(dark=True, h=700)
    check('a dark bar', shown('.ink-grip'), lambda c: sum(c) < 200)
    check('the colour shown is the one drawn with', shown('.ink-colour'), lambda c: near(c, rgb('#474444')))
    page.click('.ink-colour'); time.sleep(.2); shot('6-dark')
    if len(sys.argv) > 2:
        check('the extension leaves the page alone', run("return !!document.querySelector('meta[name=darkreader-lock]')"))
        page.evaluate("document.querySelector('meta[name=darkreader-lock]').remove()"); page.add_script_tag(path=sys.argv[2])
        page.evaluate('DarkReader.enable({ brightness: 100, contrast: 90 })'); time.sleep(1); shot('7-extension')
        check('one that does not: colours are right all the same', [shown('.ink-colour'), shown('.ink-card [title="#1c7aa2"]')], lambda v: near(v[0], rgb('#474444')) and near(v[1], rgb('#1c7aa2')))
    check('no errors', errors, [])
    b.close()
print(f'{check.ok} ok, {check.bad} bad'); sys.exit(bool(check.bad))
