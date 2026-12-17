import { $, titles, fmt, day, num, colors, label } from "./format.js";
let serial = 0;
export function spark(values, color) {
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
  const id = "spark-" + serial++;
  const fill =
    valid.length === values.length
      ? `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="var(--${color})" stop-opacity=".24"/><stop offset="1" stop-color="var(--${color})" stop-opacity="0"/></linearGradient></defs><path d="${path}L120 42H0Z" fill="url(#${id})"/>`
      : "";
  return `<svg aria-hidden="true" viewBox="0 0 120 42" preserveAspectRatio="none">${fill}<path d="${path}" fill="none" stroke="var(--${color})" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>`;
}
export function trends(data, detail, metric) {
  let keys = detail ? ["rate", "p95", "requests", "unit"] : [metric];
  return /* HTML */ `<section class="charts ${detail ? "equal" : ""}">
    ${keys.map((k) => `<div class="card"><div class="title"><h2>${detail ? titles[k] : "Performance trends"}</h2>${detail ? `<span class="endpoint">${day(data.days[data.last])} · <b>${fmt(k, data.total.history[data.last][k])}</b></span>` : '<div class="tabs">' + ["rate", "requests", "spend"].map((t) => `<button data-metric="${t}" class="${metric === t ? "selected" : ""}">${t === "spend" ? "Spend" : titles[t]}</button>`).join("") + "</div>"}</div><div class="plot" data-key="${k}" tabindex="0" aria-label="${titles[k]}, use arrow keys to inspect daily values"></div><small>Full history · Selected dates shaded</small></div>`).join("")}${detail ? "" : contribution(data)}
  </section>`;
}
function contribution(data) {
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
            return `<${tag} class="bar" ${i === 3 ? "" : 'data-service="' + name + '"'}><span>${label(name)}</span><span class="track"><b style="width:${pct}%;background:var(--${["coral", "blue", "blue", "muted"][i]})"></b></span><span>${count == null ? "—" : num(pct, 1) + "%"}</span></${tag}>`;
          })
          .join("")
  }</div></div>`;
}
function plot(el, data, detail) {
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
  if (k !== "requests" && values.every((v) => v != null)) {
    const points = values.map((v, i) => x(i) + "," + y(v)).join(" ");
    svg += `<defs><linearGradient id="fade-${k}" x2="0" y2="1">
      <stop stop-color="${color}" stop-opacity=".22"/>
      <stop offset="1" stop-color="${color}" stop-opacity=".01"/>
      </linearGradient></defs>
      <polygon points="${x(0)},${base} ${points} ${x(values.length - 1)},${base}" fill="url(#fade-${k})"/>`;
  }
  values.forEach((v, i) => {
    if (v == null) return;
    if (k !== "requests" && i && values[i - 1] != null)
      svg += `<path stroke="${color}" stroke-width="2.5" d="M${x(i - 1)} ${y(values[i - 1])}L${x(i)} ${y(v)}"/>`;
    let partial =
      total.history[i][k === "spend" || k === "unit" ? "priced" : "count"] <
      data.services.length;
    if (k === "requests") {
      const width = Math.min(25, step * 0.69);
      svg += `<rect x="${x(i) - width / 2}" y="${y(v)}" width="${width}" height="${base - y(v)}" fill="${partial ? "var(--gold)" : "var(--blue)"}" rx="2"/>`;
      return;
    }
    svg += `<circle cx="${x(i)}" cy="${y(v)}" r="${partial || i === last || values[i - 1] == null ? 4 : 1.35}" fill="${partial ? "var(--gold)" : color}"/>`;
  });
  const onset = data.services[0].onset;
  if (detail && onset != null && ["rate", "p95"].includes(k)) {
    svg += `<path d="M${x(onset)} 19V${base}" stroke="var(--gold)" stroke-dasharray="4 4"/><text x="${x(onset) - 4}" y="15" text-anchor="end">${day(days[onset])}</text>`;
  }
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

let resize;
export function connectCharts(data, detail) {
  resize?.disconnect();
  resize = new ResizeObserver((entries) =>
    entries.forEach((e) => {
      if (e.target.isConnected) plot(e.target, data, detail);
    }),
  );
  document.querySelectorAll(".plot").forEach((el) => resize.observe(el));
}
