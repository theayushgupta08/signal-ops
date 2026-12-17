import { $, label, num, fmt, day, range, titles } from "./format.js";
import { openPanel } from "./dialogs.js";

const period = (data) => range(data.days.slice(data.first, data.last + 1));
const pair = (name, value) =>
  `<div class="pair"><span>${name}</span><b>${value}</b></div>`;

export function showImpact(data, name) {
  const s = data.services.find((item) => item.name === name);
  const { fleet, days, previous } = data.detection;
  const m = s.impact;
  const complete = fleet.count === days.length * data.names.length;
  const canModel = complete && m?.excess > 0;
  openPanel(
    label(name) + " impact",
    `<p>${range(days)} compared with ${range(previous)}</p>
 <section class="summary impact">
 <small>Estimated excess errors</small><h1 class="bad">${num(Math.max(0, m.excess))}</h1>
 ${pair("Actual errors", num(s.recent_errors))}
 ${pair("Expected at prior rate", num(m.expected))}
 ${pair("Current requests", num(m.requests))}
 <p>Expected errors use the prior rate of ${fmt("rate", m.baseline)} at current volume. Calculations use unrounded rates.</p></section>
 ${
   canModel
     ? `<h3>What if ${label(name)} recovers?</h3>
 <div class="pair"><label for="recovery">Target error rate</label><b id="target"></b></div>
 <input id="recovery" type="range" min="0" max="100" value="0" aria-describedby="scenario">
 <div class="pair presets"><button data-point="0">Prior rate</button><button data-point="50">Halfway</button><button data-point="100">Current</button></div>
 <section class="summary" aria-live="polite" id="scenario"></section>
 <p>Across all ${data.names.length} services. Assumes unchanged request volumes and error rates for the other services. This scenario is an estimate.</p>`
     : `<p>${complete ? "No increase in error rate to model." : "Platform projections require complete current coverage."}</p>`
 }
 <button id="summaryCopy">Preview briefing →</button>`,
    true,
  );
  $("#summaryCopy").onclick = () => briefing(data, s);
  if (!canModel) return;
  const slider = $("#recovery");
  function update() {
    const share = Number(slider.value) / 100;
    const target = m.baseline + (m.current - m.baseline) * share;
    const saved = m.excess * (1 - share);
    $("#target").textContent = fmt("rate", target);
    slider.setAttribute("aria-valuetext", fmt("rate", target));
    $("#scenario").innerHTML =
      `<small>Projected platform error rate</small><h2>${fmt("rate", fleet.rate)} → <span class="positive">${fmt("rate", (100 * (fleet.errors - saved)) / fleet.requests)}</span></h2>
  ${pair("Estimated fewer errors", num(saved))}${pair("Reduction", num((100 * saved) / fleet.errors, 1) + "%")}`;
  }
  slider.oninput = update;
  document.querySelectorAll("[data-point]").forEach(
    (b) =>
      (b.onclick = () => {
        slider.value = b.dataset.point;
        update();
      }),
  );
  update();
}

export function briefing(data, focus) {
  const { detection: d, total, services } = data;
  const group = focus ? [focus] : services;
  const now = focus ? focus.now : total.now;
  const scope =
    group.length === data.names.length
      ? "All services"
      : group.map((s) => label(s.name)).join(", ");
  const lines = [
    `Signal · ${period(data)}, ${data.days[data.last].slice(0, 4)} · ${scope}`,
    `${fmt("requests", now.requests)} requests · ${fmt("errors", now.errors)} errors (${fmt("rate", now.rate)}) · ${fmt("spend", now.spend)} observed spend`,
  ];
  const size = (data.last - data.first + 1) * group.length;
  if (now.count < size || now.priced < size || now.timed < size)
    lines.push("Coverage is partial. Check Data quality for exclusions.");
  const flags = group
    .filter((s) => s.signals.length)
    .sort((a, b) => b.recent_errors - a.recent_errors);
  lines.push(
    "",
    `Review window · ${range(d.days)}${d.previous.length ? " vs " + range(d.previous) : " · No prior window"}`,
  );
  if (!flags.length)
    lines.push(
      group.every((s) => s.status === "Insufficient data")
        ? "Insufficient data for comparison."
        : "No deterioration detected among comparable services.",
    );
  for (const s of flags) {
    lines.push(
      `${label(s.name)} · ${s.status} · ${num(s.recent_errors)} errors`,
    );
    if (group.length > 1 && d.errors)
      lines.push(
        num((s.recent_errors * 100) / d.errors, 1) +
          "% of recorded errors in this selection.",
      );
    if (s.traffic_delta != null)
      lines.push(
        "Traffic change · " +
          (s.traffic_delta > 0 ? "+" : "") +
          num(s.traffic_delta, 1) +
          "%",
      );
    for (const signal of s.signals)
      lines.push(
        `${signal.metric === "rate" ? "Error rate" : "Median daily P95"} ${fmt(signal.metric, signal.previous)} → ${fmt(signal.metric, signal.current)}`,
      );
    if (s.impact?.excess > 0)
      lines.push(
        `Estimated excess errors at current traffic vs prior rate · ${num(s.impact.excess)}`,
      );
    lines.push(
      `Check deployments and upstream dependencies${s.onset != null ? " around " + day(data.days[s.onset]) : " for " + label(s.name)}.`,
    );
  }
  const gaps = group.filter((s) => s.status === "Insufficient data");
  if (gaps.length && d.previous.length)
    lines.push(
      "Incomplete comparison · " + gaps.map((s) => label(s.name)).join(", "),
    );
  const link = new URL(location.href);
  if (focus) link.searchParams.set("view", focus.name);
  lines.push("", link.href);
  openPanel(
    "Operations briefing",
    '<textarea readonly aria-label="Briefing text" id="brief"></textarea><div class="flex"><button class="primary" id="copy">Copy briefing</button><button id="download">Download .txt</button></div><p role="status" id="feedback"></p>',
    true,
  );
  const output = $("#brief");
  output.value = lines.join("\n");
  $("#copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      $("#feedback").textContent = "Copied to clipboard.";
    } catch {
      output.select();
      $("#feedback").textContent =
        "Text selected. Use your device’s Copy command.";
    }
  };
  $("#download").onclick = () => {
    const link = document.createElement("a");
    link.download = "signal-" + data.days[data.last] + ".txt";
    link.href = URL.createObjectURL(
      new Blob([output.value], { type: "text/plain" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}

export function lineage(data, k) {
  const now = data.total.now;
  const coverage = k === "spend" ? "priced" : k === "p95" ? "timed" : "count";
  const calc = {
    requests: "Sum of accepted request counts",
    spend: "Sum of valid nonnegative daily costs",
    rate: now.requests
      ? `${num(now.errors)} errors ÷ ${num(now.requests)} requests × 100`
      : "No requests available",
    p95: "Median of reported daily P95 values",
  };
  const rows = data.services.map((s) => {
    const daily = s.history.slice(data.first, data.last + 1);
    return `<details ${data.services.length === 1 ? "open" : ""}><summary>${label(s.name)} · ${fmt(k, s.now[k])}</summary>
   ${daily.map((r, i) => pair(day(data.days[data.first + i]), k === "rate" && r.requests ? `${num(r.errors)} / ${num(r.requests)} · ${fmt(k, r.rate)}` : fmt(k, r[k]))).join("")}</details>`;
  });
  const budget =
    k === "rate" &&
    now.requests &&
    now.count === (data.last - data.first + 1) * data.services.length;
  openPanel(
    k === "p95" ? "Median daily P95" : titles[k],
    `<p>${period(data)} · Selected services</p>
 <section class="summary"><h1>${fmt(k, now[k])}</h1><p>${calc[k]}</p>
 ${pair("Valid observations", now[coverage] + " / " + (data.last - data.first + 1) * data.services.length)}</section>
 ${
   budget
     ? `<details><summary>Explore an error budget</summary><p>Hypothetical success target for this selection</p>
 <select id="objective" aria-label="Success target"><option>99</option><option>99.5</option><option selected>99.9</option><option>99.99</option></select> %<div id="budget"></div></details>`
     : ""
 }
 <h3>Daily observations</h3>${rows.join("")}`,
    true,
  );
  if (budget) {
    const target = $("#objective");
    target.onchange = () => {
      const allowed = Math.floor(
        (now.requests * (10000 - Math.round(Number(target.value) * 100))) /
          10000,
      );
      $("#budget").innerHTML =
        pair("Allowed errors", num(allowed)) +
        pair("Observed errors", num(now.errors)) +
        pair(
          "Budget used",
          allowed ? num((now.errors / allowed) * 100, 1) + "%" : "No allowance",
        );
    };
    target.onchange();
  }
}
