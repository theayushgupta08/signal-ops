import {
  $,
  day,
  range,
  num,
  fmt,
  colors,
  titles,
  icon,
  label,
  pulse,
  calendar,
  chevron,
} from "./format.js";

import { spark, trends } from "./charts.js";

function stats(data, detail) {
  const expected = () => (data.last - data.first + 1) * data.services.length;
  const { now, before, history } = data.total;
  return (
    '<section class="stats ' +
    (detail ? "detail" : "") +
    '">' +
    (detail
      ? ["requests", "rate", "p95", "spend"]
      : ["requests", "rate", "spend"]
    )
      .map((k) => {
        let coverage =
          k === "p95" ? "timed" : k === "spend" ? "priced" : "count";
        let note = {
          requests:
            data.services.length +
            (data.services.length === 1 ? " service" : " services"),
          rate: fmt("errors", now.errors) + " errors",
          spend: "USD",
          p95: "Daily observations",
        }[k];
        if (now[coverage] < expected())
          note =
            "Partial · " + now[coverage] + "/" + expected() + " observations";
        else if (
          before[coverage] === expected() &&
          (before[k] || (k === "rate" && before[k] != null)) &&
          now[k] != null
        ) {
          let diff = now[k] - before[k];
          note =
            (diff > 0 ? "↑ " : diff < 0 ? "↓ " : "") +
            (k === "rate"
              ? num(Math.abs(diff), 2) + " pp"
              : num(Math.abs(diff / before[k]) * 100, 1) + "%") +
            " vs prior";
          if (["rate", "p95"].includes(k) && diff)
            note = `<span class="${diff > 0 ? "bad" : "positive"}">${note}</span>`;
        } else if (
          data.previous.length &&
          before.count === expected() &&
          before[coverage] < expected()
        ) {
          const missing = data.previous.find(
            (d) =>
              history[data.days.indexOf(d)][coverage] < data.services.length,
          );
          note =
            day(missing) +
            (k === "spend" ? " cost excluded" : " latency missing");
        } else if (detail)
          note = data.previous.length
            ? "Incomplete baseline"
            : "No earlier period";
        return `<div class="metric"><div><button class="plain explain" data-lineage="${k}">${k === "p95" ? "Median daily P95" : titles[k]} ${icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>', 15)}</button><strong title="${fmt(k, now[k])}">${fmt(k, now[k], true)}</strong><small>${note}</small></div>${spark(
          history.slice(data.first, data.last + 1).map((r) => r[k]),
          colors[k],
        )}</div>`;
      })
      .join("") +
    "</section>"
  );
}
function status(s) {
  return `<span class="status ${s.split(" ")[0].toLowerCase()}"><i></i>${s}</span>`;
}

function insight(data, detail) {
  const { detection, services } = data;
  const flags = services
    .filter((s) => s.signals.length)
    .sort((a, b) => b.recent_errors - a.recent_errors);
  const missing = services.filter((s) => s.status === "Insufficient data");
  const period =
    range(detection.days) +
    (detection.previous.length ? " vs " + range(detection.previous) : "");
  if (!flags.length) {
    if (!data.total.now.count)
      return "<p>No observations for this selection. Open Data quality for details.</p>";
    if (!detection.previous.length)
      return "<p>Earlier dates are unavailable for this comparison.</p>";
    if (missing.length === services.length)
      return "<p>Incomplete observations prevent a reliable comparison.</p>";
    return `<p>No deterioration detected · ${period}${missing.length ? " · Incomplete data for " + missing.map((s) => label(s.name)).join(", ") : ""}</p>`;
  }
  return flags
    .map((s) => {
      const changes = s.signals.map(({ metric, previous, current, ratio }) => {
        const title = metric === "rate" ? "Error rate" : "Median daily P95";
        return ratio
          ? `${title} rose ${num(ratio, 1)}×`
          : `${title} rose from ${fmt(metric, previous)} to ${fmt(metric, current)}`;
      });
      const share =
        services.length > 1 && detection.errors
          ? num((s.recent_errors * 100) / detection.errors, 1) +
            "% of recorded errors"
          : "";
      const traffic = s.traffic_delta;
      const change =
        traffic === 0
          ? "Traffic was flat"
          : `Traffic ${traffic < 0 ? "fell" : "rose"} ${num(Math.abs(traffic), 1)}%`;
      const action =
        detail && s.onset != null
          ? `Review deployments and dependencies around ${day(data.days[s.onset])}.`
          : "";
      return `<section class="notice">${pulse}<div><h3>${label(s.name)} ${s.status === "Watch" ? "needs review" : "performance is deteriorating"}</h3>
    <p>${[!detail && share, ...changes, change].filter(Boolean).join(" · ")}</p>
    <small>Recent performance · ${period}${action ? " · " + action : ""}</small></div>
    <div class="actions">${s.impact?.excess > 0 ? `<button class="impactLink" data-impact="${s.name}"><b>${num(s.impact.excess)} estimated excess errors</b><small>Explore impact →</small></button>` : ""}${detail ? '<button id="why">Why flagged?</button>' : `<button class="primary" data-service="${s.name}">Investigate ${label(s.name)} →</button>`}</div></section>`;
    })
    .join("");
}
function table(data, detail) {
  const keys = detail
    ? ["date", "requests", "errors", "rate", "p95", "spend", "unit"]
    : ["name", "status", "requests", "rate", "latest", "spend", "trend"];
  const label = (k) =>
    ({ status: "Status", trend: "Error trend", date: "Date", spend: "Spend" })[
      k
    ] || titles[k];
  return /* HTML */ `<section class="card">
    <div class="title">
      <h2>
        ${detail ? "Daily observations" : "Services <span class='muted'>" + data.services.length + "</span>"}
      </h2>
      ${detail ? "" : '<div class="filters"><input type="search" id="find" aria-label="Find service" placeholder="Find service"><select id="status" aria-label="Filter status"><option value="">All statuses</option><option>Degrading</option><option>Watch</option><option>Stable</option><option>Insufficient data</option></select><select id="mobileSort" aria-label="Sort services"></select></div>'}
    </div>
    ${data.detection.days.length < data.last - data.first + 1 ? `<small>Status compares ${range(data.detection.days)} with ${data.detection.previous.length ? range(data.detection.previous) : "unavailable history"}.</small>` : ""}
    <table>
      <thead>
        <tr>
          ${keys.map((k) => `<th>${detail || k === "trend" ? label(k) : `<button data-sort="${k}">${label(k)}<span></span></button>`}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${
          detail
            ? data.days
                .slice(data.first, data.last + 1)
                .map(
                  (d, i) =>
                    `<tr><td>${day(d)}</td>${keys
                      .slice(1)
                      .map(
                        (k) =>
                          `<td data-label="${label(k)}">${fmt(k, data.total.history[data.first + i][k])}</td>`,
                      )
                      .join("")}</tr>`,
                )
                .reverse()
                .join("")
            : ""
        }
      </tbody>
    </table>
  </section>`;
}
export function rows(data, { sort, direction }) {
  let list = data.services.filter(
    (s) =>
      label(s.name)
        .toLowerCase()
        .includes($("#find").value.trim().toLowerCase().replaceAll("-", " ")) &&
      (!$("#status").value || s.status === $("#status").value),
  );
  const val = (s) => s[sort] ?? s.now[sort];
  list.sort((a, b) =>
    val(a) == null
      ? 1
      : val(b) == null
        ? -1
        : direction *
          (typeof val(a) === "string"
            ? val(a).localeCompare(val(b))
            : val(a) - val(b)),
  );
  document
    .querySelectorAll("[data-sort]")
    .forEach(
      (b) =>
        (b.querySelector("span").textContent =
          sort === b.dataset.sort ? (direction === 1 ? "↑" : "↓") : ""),
    );
  $("tbody").innerHTML =
    list
      .map(
        (s) =>
          /* HTML */ `<tr data-service="${s.name}">
            <td>
              <button class="plain" data-service="${s.name}">
                <strong title="${s.name}">${label(s.name)}</strong></button
              ><small>${s.region}</small>
            </td>
            <td>${status(s.status)}</td>
            <td data-label="Requests">
              ${fmt("requests", s.now.requests, true)}
            </td>
            <td data-label="Error rate">${fmt("rate", s.now.rate)}</td>
            <td data-label="Latest P95">${fmt("latest", s.latest)}</td>
            <td data-label="Spend">${fmt("spend", s.now.spend)}</td>
            <td>
              ${spark(
                s.history.slice(data.first, data.last + 1).map((r) => r.rate),
                s.status === "Degrading" ? "coral" : "mint",
              )}
            </td>
          </tr>`,
      )
      .join("") || '<tr><td colspan="7">No matching services</td></tr>';
}

function comparison(data) {
  const expected = (data.last - data.first + 1) * data.services.length;
  if (data.total.now.count < expected)
    return "Partial totals · Missing service days";
  if (!data.previous.length) return "No preceding period available";
  if (data.total.before.count < expected) {
    const gaps = data.services.flatMap((s) =>
      data.previous
        .filter((d) => !s.history[data.days.indexOf(d)].count)
        .map((d) => label(s.name) + " on " + day(d)),
    );
    return `<button class="plain hint" id="coverage">ⓘ Previous period incomplete · ${gaps.join(", ")}</button>`;
  }
  return "Compared with " + range(data.previous);
}

export function dashboard(data, params, state) {
  const detail = params.get("view"),
    s = data.services[0],
    dates = data.days.slice(data.first, data.last + 1);
  const filtered = ["service", "start", "end"].some((k) => params.has(k));
  const name = detail
    ? "Switch service"
    : !params.has("service")
      ? "All services"
      : data.services.length === 1
        ? label(s.name)
        : data.services.length + " services";
  return `<div class="title heading"><div>
 ${detail ? `<div class="flex"><button class="plain muted" id="back">← Overview</button><h1 title="${s.name}">${label(s.name)}</h1>${status(s.status)}<span class="muted">${s.region}</span></div>` : `<h1>Operations overview</h1><p>Data through ${day(data.days.at(-1))}, ${data.days.at(-1).slice(0, 4)}</p>`}</div>
 <div class="controls"><div class="filters"><button id="briefing">${icon('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H3V3h12v2"/>', 16)} Briefing</button>${filtered ? '<a href="./">Reset</a>' : ""}<button id="services">${name}${chevron}</button>
 <button id="dates">${calendar}${range(dates)}, ${dates[0].slice(0, 4)}${chevron}</button></div><small>${comparison(data)}</small></div></div>
 ${stats(data, detail)}${insight(data, detail)}${trends(data, detail, state)}${table(data, detail)}
 <button class="plain muted" id="foot">Reporting coverage · ${num((data.quality.accepted / data.quality.expected) * 100, 2)}% of all service days · View data quality →</button>`;
}
