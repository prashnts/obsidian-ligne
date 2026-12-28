"""What the checks of the ink layer share: a server for web/, and made-up pointers for the page."""
import functools, http.server, threading
from pathlib import Path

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


class Checks:
    """One line per check."""
    ok = bad = 0
    def __call__(self, what, got, want=True):
        good = want(got) if callable(want) else got == want
        self.ok, self.bad = self.ok + good, self.bad + (not good)
        print('ok  ' if good else 'BAD ', what, '' if good and got is True else got, flush=True)
