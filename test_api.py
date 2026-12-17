import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import urlopen

from app import Handler


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.url = f"http://127.0.0.1:{server.server_port}"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)

    def test_multi_service(self):
        with urlopen(self.url + "/api/usage?service=search&service=reports", timeout=3) as response:
            result = json.load(response)
        self.assertEqual(result["total"]["now"]["count"], 14)
        self.assertIsNone(result["total"]["now"]["p95"])
        self.assertEqual(result["total"]["now"]["errors"], 42156 + 674)

    def test_errors(self):
        for path, code in [("/api/usage?service=unknown", 400), ("/app.py", 404)]:
            with self.assertRaises(HTTPError) as caught:
                urlopen(self.url + path, timeout=3)
            self.assertEqual(caught.exception.code, code)
            caught.exception.close()
