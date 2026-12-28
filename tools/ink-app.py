"""The ink layer in Obsidian's mobile layout: reopening a file, edge swipes, a phone's width, dark.
    python tools/ink-app.py OUT_DIR PORT"""
import sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
bad = 0
def check(what, got, want=True):
    global bad
    good = want(got) if callable(want) else got == want
    bad += not good
    print('ok  ' if good else 'BAD ', what, '' if good and got is True else got, flush=True)

with sync_playwright() as pw:
    b = pw.chromium.connect_over_cdp(f'http://127.0.0.1:{sys.argv[2]}')
    page = next(p for c in b.contexts for p in c.pages if p.url.startswith('app://obsidian.md'))
    cdp = page.context.new_cdp_session(page)
    size = lambda w, h: cdp.send('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': False})
    run = lambda js: page.evaluate(f'async () => {{ {js} }}')
    shot = lambda n: page.screenshot(path=OUT / f'{n}.png')
    size(669, 951)
    door = "const door = [...app.plugins.plugins.ligne.doors.values()][0]; "
    # reopen
    run("localStorage.setItem('ligne-ink-open', 'true'); for (const l of app.workspace.getLeavesOfType('excalidraw')) l.detach(); await new Promise(r => setTimeout(r, 1200)); const f = app.vault.getFiles().find(f => f.name.includes('excalidraw')); await app.workspace.getLeaf(true).openFile(f); await new Promise(r => setTimeout(r, 3500))")
    check('one layer per drawing', run("return [app.plugins.plugins.ligne.doors.size, document.querySelectorAll('.ink').length]"), [1, 1])
    check('opens again as it was left', run(door + 'return door.ink.isOpen'))
    check('pictures are there', run(door + "const e = door.ink.scene.els.filter(e => e.type === 'image'); return e.length && e.every(e => door.home.api.getFiles()[e.fileId])"))
    run(door + "door.ink.fit()"); time.sleep(.5); shot('reopened')
    # a finger from the left edge must not open the sidebar while the layer is open
    drawer = "return [app.workspace.leftSplit.collapsed, app.workspace.rightSplit.collapsed]"
    def swipe(x0, x1, y=600):
        cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y, 'id': 1}]})
        for i in range(1, 16):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / 15, 'y': y, 'id': 1}]}); time.sleep(.012)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); time.sleep(.6)
    was = run(drawer); cam = run(door + 'return door.ink.cam.x * door.ink.cam.z')
    swipe(80, 420); check('swipe right: sidebar stays', run(drawer), was); shot('swiped')
    check('and the view moves', run(door + 'return door.ink.cam.x * door.ink.cam.z') - cam, lambda d: d > 250)
    swipe(600, 200); check('swipe left: sidebar stays', run(drawer), was)
    # the same swipe over a note, to know that it would open it
    run("await app.workspace.getLeaf(true).openFile(await app.vault.create('swipe ' + Date.now() + '.md', 'text')); await new Promise(r => setTimeout(r, 900))")
    swipe(80, 420); check('(over a note it does open)', run(drawer), lambda v: v != was)
    run("app.workspace.leftSplit.collapse(); app.workspace.activeLeaf.detach(); for (const f of app.vault.getFiles()) if (f.name.startsWith('swipe ')) await app.vault.delete(f); await new Promise(r => setTimeout(r, 900))")
    def tap(at):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': at[0], 'y': at[1], 'id': 1}]}); time.sleep(.05)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); time.sleep(.3)
    # tools by finger
    r = run("const r = document.querySelector('.ink-bar [data-id=marker]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]")
    tap(r); check('a tap on the bar picks the tool', run(door + 'return door.ink.prefs.tool'), 'marker')
    tap(r); check('a second tap opens its card', run(door + 'return door.ink.card'), 'marker'); shot('card')
    tap(run("const r = document.querySelector('.ink-colour').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]"))
    check('the colour button opens its card', run(door + 'return door.ink.card'), 'colour'); shot('colours')
    s = run("const r = document.querySelector('.ink-card .ink-sw').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]")
    tap(s); check('a tap on a colour takes it, the tool stays', run(door + "return [door.ink.prefs.color, door.ink.prefs.tool]"), run("return [document.querySelector('.ink-card .ink-sw').title, 'marker']"))
    run(door + "door.ink.show('')")
    # the layer closed and never used: a real pen on Excalidraw's canvas opens it, its stroke is kept
    run(door + "door.ink.pick('pen'); door.ink.leave(); localStorage.removeItem('ligne-ink-open'); await new Promise(r => setTimeout(r, 500))")
    n = run(door + 'return door.home.api.getSceneElements().length')
    pen = lambda k, x, y: cdp.send('Input.dispatchMouseEvent', {'type': k, 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'clickCount': 1, 'pointerType': 'pen'})
    pen('mousePressed', 300, 700)
    for i in range(1, 25): pen('mouseMoved', 300 + 6 * i, 700 + (i % 5)); time.sleep(.008)
    pen('mouseReleased', 444, 700); time.sleep(.5)
    check('a pen opens it', run(door + 'return door.ink.isOpen')); shot('pen')
    check('its stroke is kept', run(door + 'const e = door.home.api.getSceneElements(); return [e.length, e.at(-1).type, Math.round(e.at(-1).width * door.ink.cam.z)]'), lambda v: v[0] == n + 1 and v[1] == 'freedraw' and abs(v[2] - 144) < 4)
    # turned: written, saved, read again; the lines still keep their width
    run(door + "const c = door.ink.cam; door.ink.look({ ...c, a: .4 }); await new Promise(r => setTimeout(r, 300))"); shot('turned')
    check('saved with the drawing', run(door + "const l = app.workspace.getLeavesOfType('excalidraw')[0].view; await l.save(); await new Promise(r => setTimeout(r, 800)); await l.reload?.(true, l.file); await new Promise(r => setTimeout(r, 1500)); const e = l.excalidrawAPI.getSceneElements(); return e.filter(x => x.customData?.ink?.px).length"), lambda v: v >= 1)
    run(door + "door.ink.straight(); await new Promise(r => setTimeout(r, 200))")
    # dark
    run(door + "door.home.api.updateScene({ appState: { theme: 'dark' } })"); time.sleep(.5); shot('dark'); run(door + "door.home.api.updateScene({ appState: { theme: 'light' } })")
    # a phone, upright and on its side
    size(430, 860); time.sleep(1); shot('narrow')
    fits = "const b = document.querySelector('.ink-bar').getBoundingClientRect(), i = document.querySelector('.ink').getBoundingClientRect(); return b.top >= i.top && b.bottom <= i.bottom && b.right <= i.right"
    check('bar fits upright', run(fits)); size(860, 430); time.sleep(1); shot('wide'); check('bar fits sideways', run(fits))
    size(669, 951)
print(bad, 'bad'); sys.exit(bool(bad))
