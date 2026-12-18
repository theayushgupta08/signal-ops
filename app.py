"""Run with python app.py. Only the explicit UI files are public."""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from analytics import Usage

WEB = Path(__file__).with_name("web")
ASSETS = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
          "/geist.woff2": ("geist.woff2", "font/woff2")}
for module in ("app", "charts", "format", "dialogs", "insights", "dashboard", "api", "tour"):
    ASSETS[f"/{module}.js"] = (f"{module}.js", "text/javascript")
usage = Usage()


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime="application/json", status=200):
        if mime == "application/json":
            body = json.dumps(body, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime if mime.startswith("font/") else mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path in ASSETS:
            file, mime = ASSETS[url.path]
            return self.reply((WEB / file).read_bytes(), mime)
        if url.path != "/api/usage":
            return self.reply({"error": "Not found"}, status=404)
        query = parse_qs(url.query, keep_blank_values=True)
        try:
            data = usage.report(query.get("start", [None])[0], query.get("end", [None])[0],
                                query.get("service"))
        except ValueError as error:
            return self.reply({"error": str(error)}, status=400)
        self.reply(data)


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8123"))
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"Signal running at http://127.0.0.1:{port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
