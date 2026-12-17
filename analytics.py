"""Daily service observations, coverage and period comparisons."""
import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from statistics import median

SOURCE = Path(__file__).with_name("service-usage.json")
DAY = timedelta(days=1)


def clean(raw):
    # The source has one region per service. Prefer the most frequent spelling.
    names = {}
    for name, _ in Counter(row["service"] for row in raw).most_common():
        names.setdefault(name.casefold(), name)
    grouped = defaultdict(list)
    issues = []

    def flag(title, row, reason):
        issues.append(dict(title=title, service=row["service"], date=row["date"], reason=reason))

    for row in raw:
        key = names[row["service"].casefold()], row["date"]
        if row in grouped[key]:
            flag("Duplicate removed", row, "Identical observations count only once.")
        else:
            grouped[key].append(row)

    records = {}
    for (name, day), rows in grouped.items():
        canonical = [r for r in rows if r["service"] == name]
        for row in rows:
            if len(rows) > 1 and (len(canonical) != 1 or row != canonical[0]):
                flag("Quarantined", row, "Conflicting service identity. Excluded without reassigning traffic.")
                continue
            cost = row["cost_usd"]
            if cost < 0:
                flag("Negative cost", row, f"${cost} excluded from spending pending billing confirmation.")
                cost = None
            if row["p95_ms"] is None:
                flag("Missing latency", row, "Excluded from latency calculations only.")
            records[name, day] = dict(row, service=name, cost_usd=cost)
    return records, issues


def summarize(rows):
    requests = sum(r["requests"] for r in rows)
    errors = sum(r["errors"] for r in rows)
    prices = [r for r in rows if r["cost_usd"] is not None]
    cost = float(sum(r["cost_usd"] for r in prices)) if prices else None
    priced_requests = sum(r["requests"] for r in prices)
    latency = [r["p95_ms"] for r in rows if r["p95_ms"] is not None]
    return dict(requests=requests if rows else None, errors=errors if rows else None,
                rate=100 * errors / requests if requests else None, spend=cost,
                unit=1000 * cost / priced_requests if priced_requests else None,
                p95=median(latency) if latency else None,
                count=len(rows), priced=len(prices), timed=len(latency))


def status(now, before, expected):
    if min(now["count"], before["count"]) < expected or None in (now["rate"], before["rate"]):
        return "Insufficient data"
    errors = now["rate"] >= 2 * before["rate"] and now["rate"] - before["rate"] >= 0.5
    complete = min(now["timed"], before["timed"]) == expected
    slower = complete and now["p95"] >= 1.5 * before["p95"]
    if errors and slower:
        return "Degrading"
    if errors or slower:
        return "Watch"
    return "Stable" if complete else "Insufficient data"


class Usage:
    def __init__(self, source=SOURCE):
        raw = json.loads(source.read_text(encoding="utf-8"), parse_float=Decimal)
        self.rows, issues = clean(raw)
        self.names = sorted({name for name, _ in self.rows})
        dates = [date.fromisoformat(r["date"]) for r in raw]
        self.days = [(min(dates) + i * DAY).isoformat()
                     for i in range((max(dates) - min(dates)).days + 1)]
        for name in self.names:
            for day in self.days:
                if (name, day) not in self.rows:
                    issues.append(dict(title="Missing service day", service=name, date=day,
                                       reason="No accepted observation. Totals for this date are partial."))
        self.quality = dict(raw=len(raw), accepted=len(self.rows), issues=issues,
                            expected=len(self.days) * len(self.names))

    def report(self, start=None, end=None, services=None):
        days = self.days
        start = start or days[max(0, len(days) - 7)]
        end = end or days[-1]
        names = sorted(set(services or self.names))
        if start not in days or end not in days or start > end or not set(names) <= set(self.names):
            raise ValueError("Choose available services and dates in chronological order.")
        first, last = days.index(start), days.index(end)
        length = last - first + 1
        offset = 7 if length == 1 else length
        previous = days[first-offset:last-offset+1] if first >= offset else []

        def aggregate(group, period):
            result = summarize([self.rows[n, d] for n in group for d in period if (n, d) in self.rows])
            if len(group) > 1:
                result["p95"] = None  # Per-service percentiles cannot yield fleet P95.
            return result

        def metrics(group):
            history = [aggregate(group, [d]) for d in days]
            current = aggregate(group, days[first:last+1])
            baseline = aggregate(group, previous)
            return dict(now=current, before=baseline, history=history)

        items = []
        for name in names:
            item = metrics([name])
            region = next(r["region"] for (n, _), r in self.rows.items() if n == name)
            item.update(name=name, region=region, latest=item["history"][last]["p95"],
                        status=status(item["now"], item["before"], length))
            items.append(item)
        return dict(days=days, names=self.names, first=first, last=last, previous=previous,
                    services=items, total=metrics(names), quality=self.quality)
