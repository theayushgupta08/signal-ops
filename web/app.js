const $ = (s) => document.querySelector(s),
  main = $("main"),
  panel = $("#panel");
let data,
  params,
  detail,
  metric = "rate",
  sort = "rate",
  direction = -1,
  request;
const titles = {
  requests: "Requests",
  errors: "Errors",
  rate: "Error rate",
  spend: "Observed spend",
  p95: "P95 latency",
  unit: "Cost per 1,000 requests",
  latest: "Latest P95",
  name: "Service",
};
const colors = {
  rate: "coral",
  requests: "mint",
  spend: "blue",
  p95: "mint",
  unit: "blue",
};
const num = (n, d = 0) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
function fmt(k, n, short = false) {
  if (n == null) return "—";
  if (k === "rate") return num(n, 2) + "%";
  if (["p95", "latest"].includes(k)) return num(n) + " ms";
  if (["spend", "unit"].includes(k)) return "$" + num(n, 2);
  if (short && n >= 1000)
    return n >= 1e6 ? num(n / 1e6, 2) + "M" : num(n / 1000, 1) + "K";
  return num(n);
}
const day = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
function range(days) {
  return days.length === 1
    ? day(days[0])
    : day(days[0]) + " – " + day(days.at(-1));
}
const icon = (paths, size = 19) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const calendar = icon(
  '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
);
$("[data-icon]").innerHTML = icon(
  '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>',
);
const pulse = icon('<path d="M1 12h5l3-9 6 18 3-9h5"/>', 36);
function theme(light) {
  document.documentElement.classList.toggle("light", light);
  $("#theme").innerHTML = light
    ? icon('<path d="M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z"/>')
    : icon(
        '<circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
      );
  localStorage.signalTheme = light ? "light" : "dark";
}
theme(localStorage.signalTheme === "light");
$("#theme").onclick = () => theme(localStorage.signalTheme !== "light");

function go(changes) {
  let p = new URLSearchParams(params);
  for (let [key, value] of Object.entries(changes)) {
    p.delete(key);
    for (let v of [value].flat()) if (v) p.append(key, v);
  }
  history.replaceState({ y: scrollY }, "");
  history.pushState({ y: 0 }, "", p.size ? "?" + p : "/");
  panel.close();
  load();
}
history.scrollRestoration = "manual";
window.onpopstate = () => {
  panel.close();
  load();
};
async function load() {
  request?.abort();
  request = new AbortController();
  params = new URLSearchParams(location.search);
  detail = params.get("view");
  let api = new URLSearchParams(params);
  api.delete("view");
  if (detail) api.set("service", detail);
  $("#tooltip").hidden = true;
  try {
    const response = await fetch("/api/usage?" + api, {
      signal: request.signal,
    });
    if (!response.ok) throw Error();
    data = await response.json();
    render();
    scrollTo(0, history.state?.y || 0);
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    main.innerHTML =
      '<h2>Unable to load this selection</h2><div class="flex"><button onclick="load()">Retry</button><a href="/">Reset filters</a></div>';
  }
}
const selected = () => data.days.slice(data.first, data.last + 1);
const expected = () => selected().length * data.services.length;
function spark(values, color) {
  if (values.length < 2 || values.every((v) => v == null)) return "";
  let valid = values.filter((v) => v != null),
    min = Math.min(...valid),
    span = Math.max(...valid) - min;
  let path = values
    .map((v, i) =>
      v == null
        ? ""
        : (values[i - 1] == null ? "M" : "L") +
          (i * 120) / (values.length - 1) +
          " " +
          (span ? 37 - (32 * (v - min)) / span : 20),
    )
    .join(" ");
  return `<svg aria-hidden="true" viewBox="0 0 120 42" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="var(--${color})" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>`;
}
function stats() {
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
          before[k] &&
          now[k] != null
        ) {
          let diff = now[k] - before[k];
          note =
            (diff > 0 ? "↑ " : diff < 0 ? "↓ " : "") +
            (k === "rate"
              ? num(Math.abs(diff), 2) + " pp"
              : num(Math.abs(diff / before[k]) * 100, 1) + "%") +
            " vs prior";
        } else if (detail) note = "No full comparison";
        return `<div class="metric"><div>${k === "p95" ? "Median daily P95" : titles[k]}<strong title="${fmt(k, now[k])}">${fmt(k, now[k], true)}</strong><small>${note}</small></div>${spark(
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
function insight() {
  let flags = data.services
    .filter((s) => ["Watch", "Degrading"].includes(s.status))
    .sort((a, b) => b.now.errors - a.now.errors);
  let missing = data.services.filter(
    (s) => s.status === "Insufficient data",
  ).length;
  if (!flags.length)
    return /* HTML */ `<p>
      ${missing === data.services.length ? "Insufficient history for comparison." : "No significant deterioration detected."}
      ${missing ? missing + (missing === 1 ? " service lacks" : " services lack") + " complete comparison data." : ""}
    </p>`;
  return flags
    .map(({ name, now, before, status }) => {
      let parts = [];
      if (now.rate - before.rate >= 0.5 && now.rate >= before.rate * 2)
        parts.push(
          "Error rate " +
            fmt("rate", before.rate) +
            " → " +
            fmt("rate", now.rate),
        );
      if (
        now.timed === selected().length &&
        before.timed === now.timed &&
        now.p95 >= before.p95 * 1.5
      )
        parts.push(
          "Median daily P95 " +
            fmt("p95", before.p95) +
            " → " +
            fmt("p95", now.p95),
        );
      if (!detail && data.total.now.errors)
        parts.unshift(
          num((100 * now.errors) / data.total.now.errors, 1) +
            "% of recorded errors",
        );
      return /* HTML */ `<section class="notice">
        ${pulse}
        <div>
          <h3>
            ${name[0].toUpperCase() + name.slice(1)}
            ${status === "Watch" ? "needs review" : "performance is deteriorating"}
          </h3>
          <p>${parts.join(" · ")}</p>
        </div>
        ${detail ? '<button id="why">Why flagged?</button>' : `<button class="primary" data-service="${name}">Investigate ${name} →</button>`}
      </section>`;
    })
    .join("");
}
function trends() {
  let keys = detail ? ["rate", "p95", "requests", "unit"] : [metric];
  return /* HTML */ `<section class="charts ${detail ? "equal" : ""}">
    ${keys.map((k) => `<div class="card"><div class="title"><h2>${detail ? titles[k] : "Performance trends"}</h2>${detail ? "" : '<div class="tabs">' + ["rate", "requests", "spend"].map((t) => `<button data-metric="${t}" class="${metric === t ? "selected" : ""}">${t === "spend" ? "Spend" : titles[t]}</button>`).join("") + "</div>"}</div><div class="plot" data-key="${k}" tabindex="0" aria-label="${titles[k]}, use arrow keys to inspect daily values"></div><small>Full history · Selected dates shaded</small></div>`).join("")}${detail ? "" : contribution()}
  </section>`;
}
function contribution() {
  if (data.services.length === 1)
    return '<div class="card"><h2>P95 latency</h2><div class="plot" data-key="p95" tabindex="0" aria-label="Daily P95 latency"></div></div>';
  let total = data.total.now.errors;
  let rows = data.services.slice().sort((a, b) => b.now.errors - a.now.errors);
  let top = rows.slice(0, 3).map((s) => [s.name, s.now.errors]);
  if (rows.length > 3)
    top.push([
      "Other services",
      rows.slice(3).reduce((n, s) => n + s.now.errors, 0),
    ]);
  return `<div class="card"><h2>Error contribution</h2><div class="bars">${
    !total
      ? "No recorded errors"
      : top
          .map(([name, count], i) => {
            let pct = (count / total) * 100;
            let tag = i === 3 ? "div" : "button";
            return `<${tag} class="bar" ${i === 3 ? "" : 'data-service="' + name + '"'}><span>${name}</span><span class="track"><b style="width:${pct}%;background:var(--${["coral", "blue", "blue", "muted"][i]})"></b></span><span>${count == null ? "—" : num(pct, 1) + "%"}</span></${tag}>`;
          })
          .join("")
  }</div></div>`;
}
function plot(el) {
  const { days, first, last, total } = data,
    k = el.dataset.key;
  const values = total.history.map((r) => r[k]),
    w = el.clientWidth,
    h = el.clientHeight;
  const left = 65,
    base = h - 28,
    step = (w - left - 12) / (days.length - 1),
    x = (i) => left + step * i;
  const max = Math.max(...values) || 1,
    unit = 10 ** Math.floor(Math.log10(max / 4)),
    limit = 4 * unit * Math.ceil(max / 4 / unit);
  const y = (v) => base - ((base - 12) * v) / limit;
  const color =
    !detail && k === "rate" ? "var(--mint)" : "var(--" + colors[k] + ")";
  let svg = `<rect x="${x(first) - step / 2}" y="10" width="${step * (last - first + 1)}" height="${base - 10}" fill="var(--mint)" opacity=".09"/>`;
  for (let i = 0; i <= 4; i++) {
    let v = (limit * i) / 4;
    svg += `<path d="M${left} ${y(v)}H${w - 10}" stroke="var(--line)" stroke-dasharray="4 4"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${k === "requests" ? (v >= 1e6 ? v / 1e6 + "M" : v / 1000 + "K") : fmt(k, v)}</text>`;
  }
  let ticks = w < 460 ? 2 : 4;
  for (let j = 0; j <= ticks; j++) {
    let i = Math.round((j * (days.length - 1)) / ticks);
    svg += `<text x="${x(i)}" y="${h - 5}" text-anchor="${j === 0 ? "start" : j === ticks ? "end" : "middle"}">${day(days[i])}</text>`;
  }
  if (values.every((v) => v != null)) {
    const points = values.map((v, i) => x(i) + "," + y(v)).join(" ");
    svg += `<defs><linearGradient id="fade-${k}" x2="0" y2="1">
      <stop stop-color="${color}" stop-opacity=".22"/>
      <stop offset="1" stop-color="${color}" stop-opacity=".01"/>
      </linearGradient></defs>
      <polygon points="${x(0)},${base} ${points} ${x(values.length - 1)},${base}" fill="url(#fade-${k})"/>`;
  }
  values.forEach((v, i) => {
    if (v == null) return;
    if (i && values[i - 1] != null)
      svg += `<path stroke="${color}" stroke-width="2.5" d="M${x(i - 1)} ${y(values[i - 1])}L${x(i)} ${y(v)}"/>`;
    let partial =
      total.history[i][k === "spend" || k === "unit" ? "priced" : "count"] <
      data.services.length;
    svg += `<circle cx="${x(i)}" cy="${y(v)}" r="${partial || i === last || values[i - 1] == null ? 4 : 1.35}" fill="${partial ? "var(--gold)" : color}"/>`;
  });
  el.innerHTML = `<svg aria-hidden="true">${svg}</svg><div class="cursor"></div>`;
  let index = last;
  function inspect(i) {
    index = Math.max(0, Math.min(days.length - 1, i));
    const r = total.history[index],
      tip = $("#tooltip"),
      rect = el.getBoundingClientRect();
    document.querySelectorAll(".cursor").forEach((c) => {
      c.style.display = "block";
      c.style.left = x(index) + "px";
    });
    tip.textContent =
      day(days[index]) +
      "\n" +
      titles[k] +
      "  " +
      fmt(k, r[k]) +
      (r.count < data.services.length ||
      (["unit", "spend"].includes(k) && r.priced < r.count)
        ? "\nPartial coverage"
        : "");
    tip.hidden = false;
    tip.style.left =
      Math.min(innerWidth - tip.offsetWidth - 8, rect.left + x(index) + 8) +
      "px";
    tip.style.top = Math.max(4, rect.top - tip.offsetHeight / 2) + "px";
  }
  el.onpointermove = (e) =>
    inspect(
      Math.round((e.clientX - el.getBoundingClientRect().left - left) / step),
    );
  el.onkeydown = (e) => {
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      inspect(index + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
  el.onfocus = () => inspect(index);
  el.onblur = el.onpointerleave = () => {
    $("#tooltip").hidden = true;
    document
      .querySelectorAll(".cursor")
      .forEach((c) => (c.style.display = "none"));
  };
}
const resize = new ResizeObserver((entries) =>
  entries.forEach((e) => {
    if (e.target.isConnected) plot(e.target);
  }),
);
function table() {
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
      ${detail ? "" : '<div class="filters"><input type="search" id="find" aria-label="Find service" placeholder="Find service"><select id="status" aria-label="Filter status"><option value="">All statuses</option><option>Degrading</option><option>Watch</option><option>Stable</option><option>Insufficient data</option></select></div>'}
    </div>
    <table>
      <thead>
        <tr>
          ${keys.map((k) => `<th>${detail || k === "trend" ? label(k) : `<button data-sort="${k}">${label(k)}<span></span></button>`}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${
          detail
            ? selected()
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
function rows() {
  let list = data.services.filter(
    (s) =>
      s.name.includes($("#find").value.trim().toLowerCase()) &&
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
                <strong>${s.name}</strong></button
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
function render() {
  resize.disconnect();
  const s = data.services[0],
    dates = selected();
  $("#home").className = detail ? "" : "active";
  $("#switcher").className = detail ? "active" : "";
  const filtered = params.has("service") || params.has("start");
  main.innerHTML = /* HTML */ `<div class="title">
      <div>
        ${detail ? `<button class="plain muted" id="back">← Overview</button><div class="flex"><h1>${s.name}</h1>${status(s.status)}<span class="muted">${s.region}</span></div>` : `<h1>Operations overview</h1><p>Data through ${day(data.days.at(-1))}, ${data.days.at(-1).slice(0, 4)}</p>`}
      </div>
      <div class="filters">
        ${filtered ? '<a href="/">Reset</a>' : ""}<button id="services">
          ${detail ? "Switch service" : !params.has("service") ? "All services" : data.services.length === 1 ? s.name : data.services.length + " services"}
          ⌄</button
        ><button id="dates">
          ${calendar}${range(dates)}, ${dates[0].slice(0, 4)} ⌄
        </button>
      </div>
    </div>
    ${stats()}<small
      >${data.previous.length ? "Compared with " + range(data.previous) + (data.total.before.count < expected() ? " · Incomplete baseline, combined changes unavailable" : "") : "No previous period available"}${data.total.now.count < expected() ? " · Selected totals are incomplete" : ""}</small
    >
    ${insight()}${trends()}${table()}<button class="plain muted" id="foot">
      Reporting coverage ·
      ${num((data.quality.accepted / data.quality.expected) * 100, 2)}% of all
      service days · View data quality →
    </button>`;
  if (!detail) {
    $("#find").oninput = $("#status").onchange = rows;
    rows();
  } else $("#back").onclick = () => go({ view: null });
  $("#dates").onclick = datesPanel;
  $("#services").onclick = () => servicesPanel(!!detail);
  $("#foot").onclick = audit;
  if ($("#why")) $("#why").onclick = () => openPanel("Why flagged?", rules);
  document.querySelectorAll(".plot").forEach((el) => resize.observe(el));
}
main.onclick = (e) => {
  const b = e.target.closest("[data-service],[data-sort],[data-metric]");
  if (!b) return;
  const d = b.dataset;
  if (d.service) go({ view: d.service });
  if (d.sort) {
    direction = sort === d.sort ? -direction : -1;
    sort = d.sort;
    rows();
  }
  if (d.metric) {
    metric = d.metric;
    let term = $("#find").value,
      filter = $("#status").value;
    render();
    $("#find").value = term;
    $("#status").value = filter;
    rows();
  }
};
function openPanel(title, content, drawer = false) {
  panel.className = drawer ? "drawer" : "";
  panel.innerHTML = `<div class="title"><h2 id="panelTitle">${title}</h2><button class="plain" aria-label="Close" onclick="panel.close()">×</button></div>${content}`;
  panel.showModal();
}
function servicesPanel(single) {
  if (!data) return;
  openPanel(
    single ? "Open a service" : "Filter services",
    /* HTML */ `<input
        type="search"
        placeholder="Search services"
        aria-label="Search services"
        id="query"
      />
      <form>
        ${data.names.map((n) => (single ? `<button type="button" class="option">${n}</button>` : `<label class="option"><input type="checkbox" name="service" value="${n}" ${params.getAll("service").includes(n) ? "checked" : ""}>${n}</label>`)).join("")}
        <p hidden>No matching services</p>
        ${single ? "" : '<div class="pair"><button type="button" id="all">All services</button><button class="primary">Apply</button></div>'}
      </form>`,
  );
  let options = [...panel.querySelectorAll(".option")];
  $("#query").focus();
  $("#query").oninput = (e) => {
    options.forEach(
      (o) =>
        (o.hidden = !o.textContent.includes(
          e.target.value.trim().toLowerCase(),
        )),
    );
    $("form p").hidden = options.some((o) => !o.hidden);
  };
  if (single)
    options.forEach((o) => (o.onclick = () => go({ view: o.textContent })));
  else {
    $("#all").onclick = () => go({ service: null });
    $("form").onsubmit = (e) => {
      e.preventDefault();
      let list = new FormData(e.target).getAll("service");
      go({ service: list.length === data.names.length ? null : list });
    };
  }
}
function datesPanel() {
  const days = data.days;
  let input = (i) =>
    `<input type="date" required min="${days[0]}" max="${days.at(-1)}" value="${days[i]}">`;
  openPanel(
    "Reporting dates",
    /* HTML */ `<div class="flex">
        ${[1, 7, 14, 30].map((n) => `<button data-days="${n}">${n === 1 ? "Latest day" : n + " days"}</button>`).join("")}
      </div>
      <form>
        <div class="pair">
          <label>Start${input(data.first)}</label
          ><label>End${input(data.last)}</label>
        </div>
        <p role="alert"></p>
        <button class="primary">Apply dates</button>
      </form>`,
  );
  panel
    .querySelectorAll("[data-days]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          go({ start: days.at(-Number(b.dataset.days)), end: days.at(-1) })),
    );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    let [start, end] = [...panel.querySelectorAll("input")].map((i) => i.value);
    if (start > end) $("form p").textContent = "Start must come before end.";
    else go({ start, end });
  };
}
const rules =
  "<p>Watch means one signal fired. Degrading means both fired.</p><p>• Error rate at least doubled and increased by at least 0.5 percentage points.</p><p>• Median daily P95 increased by at least 50%.</p><p>Each signal requires complete observations for that metric. Comparisons use the preceding equal period, or the same weekday last week for one day.</p>";
function audit() {
  if (!data) return;
  const q = data.quality;
  openPanel(
    "Data quality",
    /* HTML */ `<p>service-usage.json · ${range(data.days)}</p>
      <h1>${num((q.accepted / q.expected) * 100, 2)}% coverage</h1>
      <p>
        ${q.accepted} of ${q.expected} expected service days · ${q.raw} source
        records
      </p>
      <h3>Findings</h3>
      ${q.issues.map((i) => `<details ${i.title === "Quarantined" ? "open" : ""}><summary>${i.title} · ${i.service} · ${day(i.date)}</summary><p>${i.reason}</p></details>`).join("")}
      <details>
        <summary>Calculation methodology</summary>
        <p>
          Error rate divides summed errors by summed requests. P95 summaries use
          the median daily value. Unit cost uses only requests with valid costs.
          Missing observations remain gaps.
        </p>
        ${rules}
      </details>`,
    true,
  );
}
$("#home").onclick = () => go({ view: null });
$("#switcher").onclick = () => servicesPanel(true);
$("#audit").onclick = audit;
load();
