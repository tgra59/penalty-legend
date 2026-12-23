"""Local dev server for Penalty Legend that never lets the browser use stale files.

Usage: python3 serve.py [port] [directory]
Serves on all interfaces so a phone on the same Wi-Fi can open http://<mac-ip>:<port>.
"""
import functools
import http.server
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
directory = sys.argv[2] if len(sys.argv) > 2 else '.'
handler = functools.partial(NoCacheHandler, directory=directory)
print(f'Serving {directory} on http://0.0.0.0:{port}', flush=True)
http.server.ThreadingHTTPServer.request_queue_size = 128  # the page asks for many files at once
http.server.ThreadingHTTPServer(('0.0.0.0', port), handler).serve_forever()
