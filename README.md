# Signal

**[Open the live dashboard](https://theayushgupta08.github.io/signal-ops/)**

Signal helps an operations lead decide which service to investigate first. It reads the supplied October 2026 snapshot and runs entirely on localhost with Python 3.10+ and a modern browser.

![Signal overview showing the Search investigation](docs/overview.png)

[Service details](docs/search.png) · [Data quality](docs/data-quality.png)

## Run

From the repository root, run

```sh
python app.py
```

Open [Signal](http://127.0.0.1:8123). Use `python3` if that is the interpreter name on your system. There are no packages to install, accounts, API keys or external services. Set `PORT` to use another port. Stop with Ctrl+C.

## What to look at

The dashboard opens to **Oct 24–30**. Search accounted for 42,156 of 62,655 recorded errors (67.3%). Its error rate rose from 0.84% to 2.70% and median daily P95 rose from 264 ms to 1,102 ms while volume fell 2.6%. Open **Investigate search** to see the change around Oct 21. I would check deployments and upstream dependencies around that date. The observations alone cannot establish a cause.

- The service and date controls filter the summary, findings and service rows. The table search and status controls narrow the rows only. Service and date selections are shareable in the URL.
- Charts keep all 30 days visible and shade the selected dates. Hover or focus and use the arrow keys for daily figures. Amber dots mark partial totals. The table shows P95 for the last selected day.
- Comparisons use the preceding equal-length window. One day compares with the same weekday a week earlier because weekend traffic is lower. Missing coverage suppresses the corresponding comparison, including the default platform comparison.
- Open **Data quality** for a file-wide audit, independent of the active filters.

## How to read the dates

The card totals, error contribution and service table describe the selected dates. Service status and alerts look at **up to the last seven selected days** and show their own comparison dates. This keeps a recent regression visible even when the full month has no previous month to compare with. For shorter selections, detection uses the entire selection. Daily history stays visible for context.

The gold line on a degrading service marks the first three-day run in the last 14 days through the selection end where both daily error rate and P95 stayed at least 25% above their respective medians for the seven days before the run. Treat it as an investigation lead. The data cannot identify the root cause.

## Calculations and assumptions

`analytics.py` groups observations by service and day. Each service appears in one region in this snapshot. `app.py` serves the report and an explicit list of UI files. The browser renders the report using HTML, CSS and JavaScript with inline SVG charts. The original [assignment data](https://hiring.id8devhub.com/datasets/service-usage.json) stays unchanged.

| Observation | Handling |
|---|---|
| Identical payments-api rows on Oct 12 | Count once. |
| Payments-API conflicts with payments-api on Oct 19 | Keep the established spelling and quarantine the conflicting variant. Its values resemble web-gateway, but its identity is unconfirmed. |
| Missing web-gateway on Oct 19 | Preserve the gap. The source has 239 accepted observations out of 240 expected service days. |
| Missing P95 on Oct 5 and 15 | Preserve other fields and leave latency gaps. |
| Search cost of −$130.28 on Oct 9 | A credit is possible. Exclude this amount pending confirmation and exclude its traffic only from the unit cost denominator. |

Error rate is summed errors divided by summed requests. Spending sums valid amounts. Median daily P95 describes a typical day's reported percentile. Computing a true combined P95 would require latency distributions.

The two review signals are an error rate that at least doubles and rises by at least 0.5 percentage points, and median daily P95 increasing by at least 50%. Each requires complete coverage for its metric. Both mean **Degrading**, one means **Watch**. **Stable** means neither triggered with complete data. These are investigation heuristics, not service commitments.

## Design choices

For 241 rows, a single in-memory dataset and a Python standard-library HTTP server keep setup small and calculations inspectable. The API owns validation, aggregation and detection. Native JavaScript modules handle navigation, tables, dialogs and charts. Geist is bundled locally under the [SIL Open Font License](web/geist-LICENSE.txt).

Invalid dates, identifiers and request or error counts quarantine the row. A missing or invalid cost or latency affects only that metric. A zero denominator produces an unavailable value. When two spellings conflict on the same day, the most frequent spelling wins only if unambiguous.

## API and tests

`GET /api/usage` returns the default report. Optional inclusive ISO dates and repeatable service parameters select a subset.

```text
/api/usage?start=2026-10-24&end=2026-10-30&service=search&service=reports
```

The response includes daily history aligned with `days`, zero-based selection indices, comparison dates, totals, service summaries, statuses and audit findings. Unknown services and invalid date ranges return HTTP 400.

Run the automated checks with `python -m unittest -v`. They cover the actual snapshot, synthetic edge cases, comparison windows, filters and HTTP responses.

I used Codex to explore the data, design and implement the app, and run checks. I reviewed the generated mockups against the actual data. The final charts plot source observations. I also checked the default totals independently and exercised filters, back navigation, missing data and mobile layouts in Chrome.

## Hosted demo

GitHub Pages serves an interactive snapshot from the `gh-pages` branch. The same Python analysis generates per-service results for all 465 date ranges at build time. The browser combines the selected services' counts and spending. Run locally to query the Python API directly.

To rebuild the demo, run `python build_demo.py`. Preview the generated files with `python -m http.server 8080 --bind 127.0.0.1 --directory dist`. Changes on `main` require rebuilding and publishing the contents of `dist` to `gh-pages`.

## What I'd change

I would add a source-provided service inventory with stable IDs and expected regions. That would let ingestion distinguish a label typo from a second regional observation without relying on the most common spelling. The built-in HTTP server is intended for local review.
