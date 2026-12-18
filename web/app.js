import { $, icon, chevron } from "./format.js";
import { fetchReport } from "./api.js";
import { offerTour, dismissTour } from "./tour.js";
import { dashboard, rows } from "./dashboard.js";
import { connectCharts } from "./charts.js";
import { audit, explain, servicesPanel, datesPanel } from "./dialogs.js";

import { showImpact, briefing, lineage } from "./insights.js";
const main = $("main"),
  panel = $("#panel");
$("#switcher").insertAdjacentHTML("beforeend", chevron);
let params, data, request;
const defaults = {
  metric: "rate",
  sort: "rate",
  direction: -1,
  find: "",
  status: "",
  compare: false,
  change: false,
  y: 0,
};
let state = { ...defaults };
$("[data-icon]").innerHTML = icon(
  '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>',
);
function theme(light) {
  document.documentElement.classList.toggle("light", light);
  $("#theme").innerHTML = light
    ? icon('<path d="M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z"/>')
    : icon(
        '<circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
      );
  try {
    localStorage.signalTheme = light ? "light" : "dark";
  } catch { /* Storage can be disabled. */ }
}
let light = false;
try {
  light = localStorage.signalTheme === "light";
} catch { /* Use the default theme. */ }
theme(light);
$("#theme").onclick = () => theme(!document.documentElement.classList.contains("light"));

const sorts = {
  name: "Service",
  status: "Status",
  requests: "Requests",
  rate: "Error rate",
  latest: "Latest P95",
  spend: "Spend",
};
function save() {
  for (const key of Object.keys(defaults)) {
    if (key === "y") continue;
    if (state[key] === defaults[key]) params.delete(key);
    else params.set(key, state[key]);
  }
  history.replaceState(
    { ...history.state, table: state },
    "",
    params.size ? "?" + params : "./",
  );
}
function go(changes) {
  const p = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    p.delete(key);
    for (const v of [value].flat()) if (v) p.append(key, v);
  }
  const detail = params.has("view");
  if (!detail) state.y = scrollY;
  history.replaceState({ table: state, y: scrollY }, "");
  const resetTable = "service" in changes || "start" in changes;
  if (resetTable)
    for (const k of Object.keys(defaults)) if (k !== "metric") p.delete(k);
  const next = resetTable ? { ...defaults, metric: state.metric } : state;
  history.pushState(
    { table: next, y: detail && !p.has("view") ? next.y : 0 },
    "",
    p.size ? "?" + p : "./",
  );
  panel.close();
  load();
}
history.scrollRestoration = "manual";
window.onpopstate = () => {
  panel.close();
  load();
};
async function load() {
  dismissTour();
  $("#replay").disabled = true;
  request?.abort();
  request = new AbortController();
  params = new URLSearchParams(location.search);
  state = { ...defaults, ...history.state?.table };
  state.find = params.get("find") || "";
  state.status = ["Degrading", "Watch", "Stable", "Insufficient data"].includes(
    params.get("status"),
  )
    ? params.get("status")
    : "";
  state.metric = ["requests", "rate", "spend"].includes(params.get("metric"))
    ? params.get("metric")
    : "rate";
  state.sort = Object.hasOwn(sorts, params.get("sort"))
    ? params.get("sort")
    : "rate";
  state.direction = params.get("direction") === "1" ? 1 : -1;
  state.compare = params.get("compare") === "true";
  state.change = params.get("change") === "true";
  $("#tooltip").hidden = true;
  try {
    data = await fetchReport(params, request.signal);
    render();
    scrollTo(0, history.state?.y || 0);
    offerTour();
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    main.innerHTML =
      '<h2>Unable to load this selection</h2><div class="flex"><button id="retry">Retry</button><a href="./">Reset filters</a></div>';
    $("#retry").onclick = load;
  }
}
function render() {
  const detail = params.get("view");
  $("#home").className = detail ? "" : "active";
  $("#switcher").className = detail ? "active" : "";
  main.innerHTML = dashboard(data, params, state);
  if (!detail) {
    const mobile = $("#mobileSort");
    for (const [key, title] of Object.entries(sorts))
      for (const dir of [-1, 1]) {
        mobile.add(
          new Option(title + (dir === 1 ? " ↑" : " ↓"), key + ":" + dir),
        );
      }
    mobile.value = state.sort + ":" + state.direction;
    mobile.onchange = () => {
      const [key, dir] = mobile.value.split(":");
      state.sort = key;
      state.direction = Number(dir);
      save();
      rows(data, state);
    };
    $("#find").value = state.find;
    $("#status").value = state.status;
    $("#find").oninput = $("#status").onchange = () => {
      state.find = $("#find").value;
      state.status = $("#status").value;
      save();
      rows(data, state);
    };
    rows(data, state);
  } else $("#back").onclick = () => go({ view: null });
  $("#dates").onclick = () => datesPanel(data, go);
  $("#services").onclick = () => servicesPanel(!!detail, data, params, go);
  $("#foot").onclick = () => audit(data);
  if ($("#coverage")) $("#coverage").onclick = () => audit(data);
  if ($("#why")) $("#why").onclick = () => explain(data);
  $("#briefing").onclick = () => briefing(data);
  connectCharts(data, detail, state.compare);
}
main.onclick = (e) => {
  const b = e.target.closest(
    "[data-service],[data-sort],[data-metric],[data-impact],[data-lineage],[data-toggle]",
  );
  if (!b) return;
  const d = b.dataset;
  if (d.impact) showImpact(data, d.impact);
  if (d.lineage) lineage(data, d.lineage);
  if (d.toggle) {
    state[d.toggle] = !state[d.toggle];
    save();
    render();
    document
      .querySelector('[data-toggle="' + d.toggle + '"]')
      .focus({ preventScroll: true });
  }
  if (d.service) go({ view: d.service });
  if (d.sort) {
    state.direction = state.sort === d.sort ? -state.direction : -1;
    state.sort = d.sort;
    save();
    $("#mobileSort").value = state.sort + ":" + state.direction;
    rows(data, state);
  }
  if (d.metric) {
    state.metric = d.metric;
    save();
    render();
    $(".tabs .selected").focus({ preventScroll: true });
  }
};
$("#home").onclick = () => go({ view: null });
$("#switcher").onclick = () => servicesPanel(true, data, params, go);
$("#audit").onclick = () => {
  if (data) audit(data);
};
load();
