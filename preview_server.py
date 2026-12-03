from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
import os

ROOT = Path(__file__).resolve().parent


class PreviewHandler(SimpleHTTPRequestHandler):
    def prepare_path(self):
        parts = urlsplit(self.path)
        requested = Path(self.translate_path(parts.path))
        try:
            relative_path = requested.resolve().relative_to(ROOT)
        except ValueError:
            self.send_error(404)
            return False
        if any(part.startswith(".") for part in relative_path.parts):
            self.send_error(404)
            return False
        html_file = Path(str(requested) + ".html")
        if not parts.path.endswith("/") and html_file.is_file():
            self.path = urlunsplit((parts.scheme, parts.netloc, parts.path + ".html", parts.query, parts.fragment))
        return True

    def do_GET(self):
        if self.prepare_path():
            super().do_GET()

    def do_HEAD(self):
        if self.prepare_path():
            super().do_HEAD()

    def end_headers(self):
        if urlsplit(self.path).path == "/local-api.js":
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    handler = partial(PreviewHandler, directory=str(ROOT))
    port = int(os.environ.get("PORT", "3000"))
    ThreadingHTTPServer(("0.0.0.0", port), handler).serve_forever()
