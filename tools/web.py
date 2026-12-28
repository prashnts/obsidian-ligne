"""Serves web/ as last built on :4240 (or the port given), always fresh."""
import functools, http.server, sys
from pathlib import Path

class Fresh(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 4240
http.server.ThreadingHTTPServer(('', port), functools.partial(Fresh, directory=Path(__file__).parent.parent / 'web')).serve_forever()
