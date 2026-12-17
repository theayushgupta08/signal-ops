import unittest

from analytics import Usage, clean, summarize


class UsageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = Usage()

    def test_source_integrity(self):
        self.assertEqual(len(self.data.rows), 239)
        self.assertNotIn(("web-gateway", "2026-10-19"), self.data.rows)
        self.assertEqual(self.data.rows["payments-api", "2026-10-19"]["requests"], 95398)
        self.assertEqual(len(self.data.quality["issues"]), 6)

    def test_weighting_and_partial_cost(self):
        raw = [dict(service="a", date="1", requests=100, errors=10, p95_ms=None, cost_usd=-1),
               dict(service="a", date="2", requests=10000, errors=10, p95_ms=50, cost_usd=20)]
        rows, issues = clean(raw + raw[:1])
        result = summarize(rows.values())
        self.assertEqual(len(issues), 3)
        self.assertAlmostEqual(result["rate"], 100 * 20 / 10100)
        self.assertEqual(result["unit"], 2)
        self.assertEqual(result["p95"], 50)

    def test_default_week(self):
        report = self.data.report()
        now = report["total"]["now"]
        self.assertEqual((now["requests"], now["errors"], now["spend"]), (10454127, 62655, 3974.71))
        flags = {s["name"]: s["status"] for s in report["services"] if s["status"] != "Stable"}
        self.assertEqual(flags, {"search": "Degrading", "web-gateway": "Insufficient data"})

    def test_same_weekday_and_missing_day(self):
        report = self.data.report("2026-10-26", "2026-10-26", ["web-gateway"])
        self.assertEqual(report["previous"], ["2026-10-19"])
        self.assertIsNone(report["total"]["before"]["requests"])

    def test_invalid_filters(self):
        with self.assertRaises(ValueError):
            self.data.report(services=["bad"])
        with self.assertRaises(ValueError):
            self.data.report("2026-10-22", "2026-10-01")
