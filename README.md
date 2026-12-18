# Signal

**[Open the live dashboard](https://theayushgupta08.github.io/signal-ops/)**

Signal helps an operations lead decide which service to investigate first. It reads the supplied October 2026 snapshot and runs entirely on localhost with Python 3.10+ and a modern browser.

![Signal overview showing the Search investigation](docs/overview.png)

[Service details](docs/search.png) · [Recovery scenario](docs/impact.png) · [Period comparison](docs/comparison.png) · [Data quality](docs/data-quality.png)

The first visit opens a guided tour of the current view. Use Next and Back or the arrow keys to move between steps. Skip tour, Escape and Finish dismiss it. The question mark in the navigation replays the tour without resetting filters. The preference stays in this browser when local storage is available.

## Run

From the repository root, run

```sh
python app.py
```

Open [Signal](http://127.0.0.1:8123). Use `python3` if that is the interpreter name on your system. There are no packages to install, accounts, API keys or external services. Set `PORT` to use another port. Stop with Ctrl+C.

## What to look at

The dashboard opens to **Oct 24–30**. Search accounted for 42,156 of 62,655 recorded errors (67.3%). Its error rate rose from 0.84% to 2.70% and median daily P95 rose from 264 ms to 1,102 ms while volume fell 2.6%. Open **Investigate search** to see the change around Oct 21. I would check deployments and upstream dependencies around that date. The observations alone cannot establish a cause.

- The service and date controls filter the summary, findings and service rows. The table search and status controls narrow the rows only. The URL also preserves chart mode, search text, status and sorting. Changing the reporting scope resets the table filters.
- Charts keep all 30 days visible and shade the selected dates. Hover or focus and use the arrow keys for daily figures. Amber dots mark partial totals. The table shows P95 for the last selected day.
- Comparisons use the preceding equal-length window. One day compares with the same weekday a week earlier because weekend traffic is lower. Missing coverage suppresses the corresponding comparison, including the default platform comparison.
- Open **Data quality** for a file-wide audit, independent of the active filters.

## Explore Signal 1.1

- **Explore impact** holds traffic constant. Search recorded 42,156 errors. Applying its previous rate (13,495 / 1,605,568) to 1,564,182 requests gives about 13,147 expected errors, or **29,009 estimated excess errors**. Move the slider to model a different Search error rate. At the previous rate the platform would go from 0.60% to 0.32%, assuming other services stay unchanged. The scenario always covers all services and requires complete current traffic.
- **Show change** explains the difference in raw errors for services with full coverage in both reporting windows. In the default view Search added 28,661 errors while the seven comparable services together added 27,566. Web Gateway is left out of both periods. Raw changes include volume changes, so they differ from the traffic-adjusted estimate.
- **Compare prior** aligns dates by position within each period. Dashed lines show prior values. Incomplete days leave gaps. The previous period must exist.
- **Briefing** prepares a dated summary with evidence and a link. Copy it or download it as text. The app never sends the summary anywhere.
- **Select a metric label** to trace its inputs to daily service rows. The error rate panel also lets you try a hypothetical success target. It models allowed errors as the request count times the target failure fraction, rounded down. No target was supplied in the brief.
- **Data quality → Impact of exclusions** shows the effect of duplicate and quarantined rows. Preview accepting the disputed record without changing the data.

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

For the optional end-to-end checks, install Node 22 and Chrome, then run:

```sh
npm ci --ignore-scripts
python check_browser.py
```

The runner builds into a temporary folder, checks all 465 exported date windows against Python, and launches Chrome against both local servers. It exercises drill-downs, custom dates, gap handling, projections, briefings, keyboard controls and responsive layouts. A test double captures copy requests so the suite leaves the system clipboard alone.

I used Codex to explore the data, design and implement the app, and run checks. I reviewed the generated mockups against the actual data. The final charts plot source observations. I also checked the default totals independently and exercised filters, back navigation, missing data and mobile layouts in Chrome.

## Hosted demo

GitHub Pages serves an interactive snapshot. The same Python analysis generates per-service results for all 465 date ranges at build time. The browser combines the selected services' counts and spending. Run locally to query the Python API directly.

To rebuild the demo, run `python build_demo.py`. Preview the generated files with `python -m http.server 8080 --bind 127.0.0.1 --directory dist`. GitHub Actions tests pull requests and pushes to `master`. Only a passing build on `master` can deploy the generated `dist` directory to GitHub Pages.

## What I'd change

I would add a source-provided service inventory with stable IDs and expected regions. That would let ingestion distinguish a label typo from a second regional observation without relying on the most common spelling. The built-in HTTP server is intended for local review.
