import { $, label, range, day, num, fmt, icon } from "./format.js";
const panel = $("#panel");
export function openPanel(title, content, drawer = false) {
  panel.className = drawer ? "drawer" : "";
  panel.innerHTML = `<div class="title"><h2 id="panelTitle">${title}</h2><button class="plain" aria-label="Close" id="closePanel">×</button></div>${content}`;
  $("#closePanel").onclick = () => panel.close();
  panel.showModal();
}
export function servicesPanel(single, data, params, go) {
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
        ${data.names.map((n) => (single ? `<button type="button" class="option" data-name="${n}">${label(n)}</button>` : `<label class="option"><input type="checkbox" name="service" value="${n}" ${params.getAll("service").includes(n) ? "checked" : ""}>${label(n)}</label>`)).join("")}
        <p hidden>No matching services</p>
        ${single ? "" : '<div class="pair"><button type="button" id="all">All services</button><button class="primary">Apply</button></div>'}
      </form>`,
  );
  let options = [...panel.querySelectorAll(".option")];
  $("#query").focus();
  $("#query").oninput = (e) => {
    options.forEach(
      (o) =>
        (o.hidden = !o.textContent
          .toLowerCase()
          .includes(e.target.value.trim().toLowerCase().replaceAll("-", " "))),
    );
    $("form p").hidden = options.some((o) => !o.hidden);
  };
  if (single)
    options.forEach((o) => (o.onclick = () => go({ view: o.dataset.name })));
  else {
    $("#all").onclick = () => go({ service: null });
    $("form").onsubmit = (e) => {
      e.preventDefault();
      let list = new FormData(e.target).getAll("service");
      go({ service: list.length === data.names.length ? null : list });
    };
  }
}
export function datesPanel(data, go) {
  const days = data.days;
  let input = (i) =>
    `<input type="date" required min="${days[0]}" max="${days.at(-1)}" value="${days[i]}">`;
  openPanel(
    "Reporting dates",
    /* HTML */ `<div class="flex">
        ${[1, 7, 14, 30].map((n) => `<button data-days="${n}" class="${data.last === days.length - 1 && data.last - data.first + 1 === n ? "primary" : ""}">${n === 1 ? "Latest day" : n + " days"}</button>`).join("")}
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
  $("form").oninput = () => {
    const [start, end] = [...panel.querySelectorAll("input")].map((i) =>
      days.indexOf(i.value),
    );
    const len = end - start + 1,
      from = start - (len === 1 ? 7 : len);
    $("form p").textContent =
      start < 0 || len <= 0
        ? "Choose an ordered range"
        : from < 0
          ? "No earlier comparison available"
          : "Compare with " + range(days.slice(from, from + len));
  };
  $("form").oninput();
  $("form").onsubmit = (e) => {
    e.preventDefault();
    let [start, end] = [...panel.querySelectorAll("input")].map((i) => i.value);
    if (start > end) $("form p").textContent = "Start must come before end.";
    else go({ start, end });
  };
}

const rules = `<p>Watch means one signal fired. Degrading means both fired.</p>
<p>• Error rate at least doubled and increased by at least 0.5 percentage points.</p>
<p>• Median daily P95 rose at least 50%.</p>
<p>Each signal requires complete data. Status compares up to the final seven selected days with the preceding equal window. One day compares with the same weekday last week.</p>
<p>The gold marker shows the first recent three-day run with both metrics at least 25% above the preceding week's medians. This suggests where to investigate, not a proven cause.</p>`;
export function explain(data) {
  const item = data.services[0];
  openPanel(
    "Why flagged?",
    `<p>${range(data.detection.days)} vs ${range(data.detection.previous)}</p>
 ${item.signals.map((s) => `<div class="pair"><b>${s.metric === "rate" ? "Error rate" : "Median daily P95"}</b><span>${fmt(s.metric, s.previous)} → ${fmt(s.metric, s.current)}</span></div>`).join("")}${rules}`,
  );
}
function exclusions(q) {
  const dropped = q.issues.filter((i) =>
    ["Quarantined", "Duplicate removed"].includes(i.title),
  );
  const total = (k) =>
    q.totals[k] + dropped.reduce((sum, i) => sum + (i[k] || 0), 0);
  const conflict = dropped.find((i) => i.conflict);
  return `<details id="excluded"><summary>Impact of exclusions</summary>
 <p>Source totals → accepted totals</p>
 <div class="pair">Requests <b>${num(total("requests"))} → ${num(q.totals.requests)}</b></div>
 <div class="pair">Errors <b>${num(total("errors"))} → ${num(q.totals.errors)}</b></div>
 ${dropped.map((i) => `<p>${i.title} · ${i.service}<br>${num(i.requests ?? 0)} requests, ${num(i.errors ?? 0)} errors</p>`).join("")}
 ${
   conflict
     ? `<label class="option"><input id="includeConflict" type="checkbox">Model accepting the disputed record</label>
 <p id="hypothesis" hidden>Scenario only · ${num(q.totals.requests + conflict.requests)} requests, ${num(q.totals.errors + conflict.errors)} errors. Accepted figures stay unchanged.</p>`
     : ""
 }
 </details>`;
}

export function audit(data) {
  const q = data.quality;
  const groups = {};
  for (const issue of q.issues) (groups[issue.title] ??= []).push(issue);
  const pct = num((100 * q.accepted) / q.expected, 2);
  const counts = {
    "Raw records": q.raw,
    "Accepted records": q.accepted,
    "Duplicates removed": groups["Duplicate removed"]?.length || 0,
    "Quarantined records": groups.Quarantined?.length || 0,
  };
  const findings = Object.entries(groups)
    .sort(
      ([a], [b]) => Number(b === "Quarantined") - Number(a === "Quarantined"),
    )
    .map(([type, items]) => {
      const removed = type === "Duplicate removed",
        quarantine = type === "Quarantined";
      const badge = removed
        ? "Resolved"
        : quarantine
          ? type
          : type.includes("cost")
            ? "Excluded"
            : "Partial";
      const ok = icon(
        '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
      );
      const warn = icon('<path d="M12 3 2 21h20L12 3ZM12 9v5m0 3v.1"/>');
      return `<details class="finding ${removed ? "resolved" : ""}" ${quarantine ? "open" : ""}><summary>
 ${removed ? ok : warn}<div>${quarantine ? (items.every((i) => i.conflict) ? "Conflicting service name" : "Invalid records") : type}<small>${items.length === 1 ? items[0].service + (items[0].date ? " · " + day(items[0].date) : "") : items.length + " observations"}</small></div><span>${badge}</span></summary>
 ${items.map((i) => `<p>${items.length > 1 ? i.service + (i.date ? " · " + day(i.date) : "") + " — " : ""}${i.reason}</p>`).join("")}</details>`;
    });
  openPanel(
    "Data quality",
    `<p>service-usage.json · ${range(data.days)}, ${data.days[0].slice(0, 4)}</p>
 <section class="summary"><b>Reporting coverage</b><h1>${pct}%</h1><div class="track"><b style="width:${pct}%"></b></div><small>${q.accepted} of ${q.expected} service days</small></section>
 <section class="summary">${Object.entries(counts)
   .map(([name, count]) => `<div class="pair">${name}<b>${count}</b></div>`)
   .join("")}</section>
 <h3>Findings</h3>${findings.join("")}
 ${exclusions(q)}<details><summary>Calculation methodology</summary><p>Error rate divides summed errors by summed requests. P95 summaries use the median daily value. Unit cost uses only requests with valid costs. Missing service days leave partial totals, so combined comparisons are withheld.</p>${rules}</details>`,
    true,
  );
  if ($("#includeConflict"))
    $("#includeConflict").onchange = (e) =>
      ($("#hypothesis").hidden = !e.target.checked);
}
