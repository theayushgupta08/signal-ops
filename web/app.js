import { $, icon, chevron } from "./format.js";
import { fetchReport } from "./api.js";
import { dashboard, rows } from "./dashboard.js";
import { connectCharts } from "./charts.js";
import { audit, explain, servicesPanel, datesPanel } from "./dialogs.js";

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
  localStorage.signalTheme = light ? "light" : "dark";
}
theme(localStorage.signalTheme === "light");
$("#theme").onclick = () => theme(localStorage.signalTheme !== "light");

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
  request?.abort();
  request = new AbortController();
  params = new URLSearchParams(location.search);
  state = { ...defaults, ...history.state?.table };
  $("#tooltip").hidden = true;
  try {
    data = await fetchReport(params, request.signal);
    render();
    scrollTo(0, history.state?.y || 0);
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
    $("#find").value = state.find;
    $("#status").value = state.status;
    $("#find").oninput = $("#status").onchange = () => {
      state.find = $("#find").value;
      state.status = $("#status").value;
      rows(data, state);
    };
    rows(data, state);
  } else $("#back").onclick = () => go({ view: null });
  $("#dates").onclick = () => datesPanel(data, go);
  $("#services").onclick = () => servicesPanel(!!detail, data, params, go);
  $("#foot").onclick = () => audit(data);
  if ($("#coverage")) $("#coverage").onclick = () => audit(data);
  if ($("#why")) $("#why").onclick = () => explain(data);
  connectCharts(data, detail);
}
main.onclick = (e) => {
  const b = e.target.closest("[data-service],[data-sort],[data-metric]");
  if (!b) return;
  const d = b.dataset;
  if (d.service) go({ view: d.service });
  if (d.sort) {
    state.direction = state.sort === d.sort ? -state.direction : -1;
    state.sort = d.sort;
    rows(data, state);
  }
  if (d.metric) {
    state.metric = d.metric;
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
