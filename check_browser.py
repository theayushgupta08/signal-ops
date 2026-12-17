"""Exercise the API and a clean Pages export with one local Chrome suite."""
import json
import subprocess
import tempfile
import threading
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from app import Handler, usage
from build_demo import export


class QuietAPI(Handler):
    def log_message(self, *args):
        pass


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(handler):
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()


def verify_export(folder):
    snapshot = json.loads((folder / "snapshot.json").read_text())
    assert snapshot["days"] == usage.days
    assert snapshot["quality"] == usage.quality
    for last, end in enumerate(usage.days):
        ranges = json.loads((folder / f"ending-{last}.json").read_text())
        assert len(ranges) == last + 1
        for index, window in enumerate(ranges):
            source = usage.report(usage.days[index], end)
            for item in window["services"]:
                item["history"] = snapshot["histories"][item["name"]]
            for key in ("previous", "detection", "services"):
                assert window[key] == source[key], (index, last, key)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        site = Path(temp) / "signal-ops"
        export(site)
        verify_export(site)
        print("Export matches Python for all report windows.", flush=True)
        with serve(QuietAPI) as api, serve(partial(QuietFiles, directory=temp)) as static:
            subprocess.run(["node", "tests/browser.cjs", api, static + "signal-ops/"], check=True)
