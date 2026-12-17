import unittest

from analytics import Usage, clean, summarize, detect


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
        raw = [dict(service="a", region="x", date="2026-01-01", requests=100, errors=10, p95_ms=None, cost_usd=-1),
               dict(service="a", region="x", date="2026-01-02", requests=10000, errors=10, p95_ms=50, cost_usd=20)]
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

    def test_month_keeps_recent_detection(self):
        result = self.data.report("2026-10-01", services=["search"])
        service = result["services"][0]
        self.assertEqual(result["previous"], [])
        self.assertEqual(result["detection"]["days"][0], "2026-10-24")
        self.assertEqual(service["status"], "Degrading")
        self.assertEqual(result["days"][service["onset"]], "2026-10-21")
        self.assertAlmostEqual(service["signals"][0]["ratio"], 3.21, places=2)

    def test_thresholds(self):
        base = dict(count=7, timed=7, rate=0.5, p95=100)
        for rate, latency, state in [(1, 150, "Degrading"), (1, 149, "Watch"),
                                     (0.99, 150, "Watch"), (0.99, 149, "Stable")]:
            self.assertEqual(detect(dict(base, rate=rate, p95=latency), base, 7)[0], state)
        self.assertEqual(detect(base, dict(base, count=6), 7)[0], "Insufficient data")
        self.assertEqual(detect(base, dict(base, timed=6), 7)[0], "Insufficient data")

    def test_invalid_inputs_and_zero_traffic(self):
        row = dict(date="2026-10-01", service="foo", region="x", requests=0, errors=0,
                   cost_usd="unknown", p95_ms=-20)
        for change in [dict(date="bad"), dict(service=""), dict(requests=-1),
                       dict(errors=-1), dict(errors=1), dict(requests="3")]:
            self.assertFalse(clean([dict(row, **change)])[0])
        rows, issues = clean([row])
        self.assertEqual(len(issues), 2)
        result = summarize(rows.values())
        for key in ("rate", "unit", "p95", "spend"):
            self.assertIsNone(result[key])

    def test_ambiguous_tie_is_order_independent(self):
        row = dict(date="2026-10-01", service="foo", region="x", requests=3, errors=0)
        raw = [row, dict(row, service="FOO", requests=4)]
        for records in [raw, raw[::-1]]:
            self.assertEqual(clean(records)[0], {})

    def test_single_day_gap_and_partial_spend(self):
        report = self.data.report("2026-10-09", "2026-10-09", ["search"])
        self.assertIsNone(report["total"]["now"]["spend"])
        self.assertEqual(report["total"]["now"]["requests"], 273809)
        self.assertIsNone(report["total"]["now"]["unit"])
