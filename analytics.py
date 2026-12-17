"""Daily service observations, coverage and period comparisons."""
import json
import math
import re
from collections import Counter, defaultdict
from html import escape
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from statistics import median

SOURCE = Path(__file__).with_name("service-usage.json")
DAY = timedelta(days=1)


def valid_day(value):
    try:
        return date.fromisoformat(value).isoformat() == value
    except (ValueError, TypeError):
        return False


def numeric(value):
    return type(value) in (int, float, Decimal) and math.isfinite(value)


def clean(raw):
    """Preserve valid metrics. Only ambiguous identities or bad counts lose a row."""
    issues, candidates = [], []
    grouped = defaultdict(list)

    def flag(title, row, reason, *, conflict=False):
        issues.append(dict(title=title, service=escape(str(row.get("service") or "Unknown")),
                           date=row.get("date") if valid_day(row.get("date")) else None,
                           reason=reason, conflict=conflict,
                           requests=row.get("requests") if type(row.get("requests")) is int else None,
                           errors=row.get("errors") if type(row.get("errors")) is int else None))

    for row in raw:
        row = row if isinstance(row, dict) else {}
        if not valid_day(row.get("date")):
            flag("Quarantined", row, "Invalid reporting date.")
        elif not all(isinstance(row.get(k), str) and re.fullmatch(r"[\w.-]+", row[k])
                     for k in ("service", "region")):
            flag("Quarantined", row, "Invalid service or region.")
        elif (any(type(row.get(k)) is not int for k in ("requests", "errors"))
              or not 0 <= row["errors"] <= row["requests"]):
            flag("Quarantined", row, "Invalid request or error count.")
        elif row in grouped[row["service"].casefold(), row["date"]]:
            flag("Duplicate removed", row, "Identical observations count only once.")
        else:
            grouped[row["service"].casefold(), row["date"]].append(row)
            candidates.append(row)

    counts = Counter(row["service"] for row in candidates)
    records = {}
    for (_, day), rows in grouped.items():
        # A tie between conflicting spellings has no safe winner.
        name = max((r["service"] for r in rows), key=counts.get)
        winners = [r for r in rows if counts[r["service"]] == counts[name]]
        for row in rows:
            if len(winners) != 1 or row != winners[0]:
                flag("Quarantined", row, f"Another {name} observation exists for this day. "
                     "We excluded the conflicting entry pending source verification.", conflict=True)
                continue
            cost, latency = row.get("cost_usd"), row.get("p95_ms")
            if not numeric(cost):
                flag("Invalid cost", row, "Excluded from spend and unit cost.")
                cost = None
            elif cost < 0:
                flag("Negative cost", row, f"${cost} excluded pending confirmation of a billing credit.")
                cost = None
            if not numeric(latency) or latency <= 0:
                flag("Missing latency", row, "Excluded from latency calculations only.")
                latency = None
            records[name, day] = dict(row, service=name, cost_usd=cost, p95_ms=latency)
    return records, issues


def summarize(rows):
    requests = sum(r["requests"] for r in rows)
    errors = sum(r["errors"] for r in rows)
    prices = [r for r in rows if r["cost_usd"] is not None]
    cost = float(sum(Decimal(str(r["cost_usd"])) for r in prices)) if prices else None
    priced_requests = sum(r["requests"] for r in prices)
    latency = [float(r["p95_ms"]) for r in rows if r["p95_ms"] is not None]
    return dict(requests=requests if rows else None, errors=errors if rows else None,
                rate=100 * errors / requests if requests else None, spend=cost,
                unit=1000 * cost / priced_requests if priced_requests else None,
                p95=median(latency) if latency else None,
                count=len(rows), priced=len(prices), timed=len(latency))


def detect(now, before, expected):
    """Evaluate only complete metrics. UI consumes these signals directly."""
    signals = []
    if min(now["count"], before["count"]) < expected or None in (now["rate"], before["rate"]):
        return "Insufficient data", signals

    def signal(metric):
        prior, current = before[metric], now[metric]
        signals.append(dict(metric=metric, previous=prior, current=current,
                            ratio=current / prior if prior else None))

    if now["rate"] >= 2 * before["rate"] and now["rate"] >= before["rate"] + 0.5:
        signal("rate")
    complete = min(now["timed"], before["timed"]) == expected
    if complete and now["p95"] >= 1.5 * before["p95"]:
        signal("p95")
    if signals:
        return ("Degrading" if len(signals) == 2 else "Watch"), signals
    return ("Stable" if complete else "Insufficient data"), signals


def impact(now, before, size):
    """Estimate additional errors at observed traffic, without rounding the baseline."""
    if min(now["count"], before["count"]) < size or not now["requests"] or not before["requests"]:
        return None
    expected = now["requests"] * before["errors"] / before["requests"]
    return dict(expected=expected, excess=now["errors"] - expected,
                baseline=before["rate"], current=now["rate"], requests=now["requests"])


def onset(history, last):
    """First recent three-day run above the preceding week's typical levels."""
    for i in range(max(7, last - 13), last - 1):
        window = history[i-7:i+3]
        if any(r[k] is None for r in window for k in ("rate", "p95")):
            continue
        if all(min(r[k] for r in window[7:]) >= 1.25 * median(r[k] for r in window[:7])
               for k in ("rate", "p95")):
            return i
    return None


class Usage:
    def __init__(self, source=SOURCE):
        raw = json.loads(source.read_text(encoding="utf-8"), parse_float=Decimal)
        self.rows, issues = clean(raw)
        self.names = sorted({name for name, _ in self.rows})
        dates = [date.fromisoformat(d) for _, d in self.rows]
        if not dates:
            raise ValueError("No valid observations")
        self.days = [(min(dates) + i * DAY).isoformat()
                     for i in range((max(dates) - min(dates)).days + 1)]
        for name in self.names:
            for day in self.days:
                if (name, day) not in self.rows:
                    issues.append(dict(title="Missing service day", service=name, date=day,
                                       reason="No accepted observation. Totals for this date are partial."))
        # A missing service on the same day is context, never proof of identity.
        for issue in issues:
            if issue.get("conflict"):
                day = issue["date"]
                absent = [n for n in self.names if (n, day) not in self.rows]
                if len(absent) == 1:
                    issue["reason"] += (f" The missing {absent[0]} observation may be related.")
        totals = {key: sum(r[key] for r in self.rows.values()) for key in ("requests", "errors")}
        self.quality = dict(totals=totals,
                            raw=len(raw), accepted=len(self.rows), issues=issues,
                            expected=len(self.days) * len(self.names))

    def report(self, start=None, end=None, services=None):
        days = self.days
        if end is None:
            end = days[-1]
        if start is None and end in days:
            start = days[max(0, days.index(end) - 6)]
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

        # Long reports still surface recent deterioration. Short reports keep their scope.
        size = min(7, length)
        boundary = last + 1 - size
        prior = boundary - (7 if size == 1 else size)
        recent = days[boundary:last+1]
        reference = days[prior:prior+size] if prior >= 0 else []
        items = []
        for name in names:
            item = metrics([name])
            region = next(r["region"] for (n, _), r in self.rows.items() if n == name)
            now, before = aggregate([name], recent), aggregate([name], reference)
            state, signals = detect(now, before, size)
            change = onset(item["history"], last) if state == "Degrading" else None
            if item["now"]["count"] == length == item["before"]["count"]:
                item["error_delta"] = item["now"]["errors"] - item["before"]["errors"]
            else:
                item["error_delta"] = None
            item.update(name=name, region=region, latest=item["history"][last]["p95"],
                        status=state, signals=signals, onset=change,
                        recent_errors=now["errors"], impact=impact(now, before, size),
                        traffic_delta=(100 * (now["requests"] / before["requests"] - 1)
                                       if signals and before["requests"] else None))
            items.append(item)
        return dict(days=days, names=self.names, first=first, last=last, previous=previous,
                    detection=dict(days=recent, previous=reference, errors=aggregate(names, recent)["errors"],
                                   fleet=aggregate(self.names, recent)),
                    services=items, total=metrics(names), quality=self.quality)
