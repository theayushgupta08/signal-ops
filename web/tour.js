import { $ } from "./format.js";

const tour = $("#tour");
const card = $("#tourCard");
const spot = $("#spotlight");
const next = $("#tourNext");
const replay = $("#replay");
const preference = "signalTourSeen";
let offered = false;
let steps, index, origin;

function guide() {
  const detail = !!$("#back");
  const latency = !!$(".plot[data-key=p95]");
  const list = [];
  function add(selector, title, text) {
    const target = selector && $(selector);
    if (!selector || target) list.push({ target, title, text });
  }
  add(null, "Welcome to Signal",
    "Find out what changed, which service needs attention and what to investigate next. Take a one-minute tour or skip ahead to the dashboard.");
  add(".stats", "Start with the numbers",
    "Open a metric title to check daily values for traffic, errors or spend. With complete data, Error rate also lets you try a reliability target.");
  add(".notice", "Spot a regression",
    "Watch means one warning. Degrading means both error rate and latency rose sharply. Check the comparison dates here, especially when viewing a longer report.");
  add("[data-impact]", "Estimate the impact",
    "Open Explore impact to see how many extra errors occurred at current traffic. With complete platform data, move the slider to model a recovery.");
  add(".charts .card", detail ? "Trace the error rate" : "Read the trend",
    (detail ? "Check errors against latency." : "Switch metrics with the tabs.") +
    " Inspect daily values on the chart." +
    ($("[data-toggle=compare]") ? " Compare prior adds a dashed line." : ""));
  if (latency) {
    add(".charts .card:nth-child(2)", "Check slow requests",
      "Each day, 95% of requests finished within the P95 time. Look for spikes that line up with rising errors. Gaps indicate missing readings.");
  } else {
    add(".charts .card:nth-child(2)", "Find the biggest contributor",
      "Error share shows where failures occurred across your selection." +
      ($("[data-toggle=change]") ? " Switch between share and change to see which services drove the difference across complete periods." : ""));
  }
  add("main > .card .title", detail ? "Verify the daily figures" : "Investigate a service",
    detail ? "Check the daily counts, latency and cost per thousand requests. Use Overview to return to the service list." :
    "Search or filter this list by status without changing the totals above. Open a service to compare errors, latency, traffic and cost day by day.");
  add(".controls .filters", "Change the scope",
    (detail ? "Switch to another service" : "Choose one or more services") +
    " and set the date range to update the report. Copy the page URL to share this view.");
  add("#audit", "Check data quality",
    "Review missing days, duplicates and excluded values across the dataset. Check these notes when totals are partial or a comparison is unavailable.");
  add("#briefing", "Hand off your findings",
    "Preview a summary of the selected report. Edit the briefing, then copy or download it to share with your team.");
  add(null, "You’re ready to explore",
    "Start with the error rate, then check which services need attention. Use the question mark in the top bar to replay the tour anytime.");
  return list;
}

// Make room above or below the highlighted element, even near page boundaries.
function position() {
  if (!tour.open) return;
  let { target } = steps[index];
  const width = tour.clientWidth, height = tour.clientHeight;
  const w = card.offsetWidth, h = card.offsetHeight;
  let x = (width - w) / 2, y = (height - h) / 2;
  spot.hidden = !target;
  if (target) {
    const room = height - h - 32;
    // In landscape, spotlight a heading or control if the whole panel won't fit.
    if (target.offsetHeight > room) {
      target = target.querySelector("h2, h3, .explain, #dates, #find") || target;
    }
    let rect = target.getBoundingClientRect();
    if (rect.top < 10 || rect.bottom > height - 10 ||
        (rect.top < h + 26 && rect.bottom > room + 6)) {
      window.scrollBy(0, rect.top - Math.max(10, (room - rect.height) / 2));
      rect = target.getBoundingClientRect();
    }
    const above = rect.top >= h + 26 && rect.bottom > room + 6;
    y = above ? rect.top - h - 16 : Math.min(height - h - 10, rect.bottom + 16);
    x = Math.max(10, Math.min(width - w - 10, rect.left + (rect.width - w) / 2));
    const top = Math.max(2, rect.top - 4);
    Object.assign(spot.style, {
      left: rect.left - 4 + "px", top: top + "px",
      width: rect.width + 8 + "px", height: Math.min(rect.bottom + 4, height - 2) - top + "px",
    });
  }
  card.style.left = x + "px";
  card.style.top = y + "px";
}

function show(i) {
  index = i;
  const last = i === steps.length - 1;
  $("#tourCount").textContent = "Step " + (i + 1) + " of " + steps.length;
  $("#tourFill").style.width = 100 * (i + 1) / steps.length + "%";
  $("#tourTitle").textContent = steps[i].title;
  $("#tourText").textContent = steps[i].text;
  $("#tourSkip").hidden = last;
  $("#tourBack").hidden = !i;
  next.textContent = last ? "Finish" : i ? "Next" : "Start tour";
  card.scrollTop = 0;
  position();
  if (!card.contains(document.activeElement) || document.activeElement.hidden)
    next.focus({ preventScroll: true });
}

const observer = new ResizeObserver(position);
function start() {
  origin = scrollY;
  steps = guide();
  $("#tooltip").hidden = true;
  tour.showModal();
  show(0);
  next.focus({ preventScroll: true });
  observer.observe(tour);
  observer.observe(card);
  observer.observe($("main"));
}

export function dismissTour() {
  if (!tour.open) return;
  observer.disconnect();
  tour.close();
  scrollTo(0, origin);
  try {
    localStorage.setItem(preference, "1");
  } catch { /* The in-memory flag still works for this page. */ }
}

export function offerTour() {
  replay.disabled = false;
  if (offered) return;
  offered = true;
  try {
    if (localStorage.getItem(preference)) return;
  } catch { /* Allow a tour without persistent storage. */ }
  start();
}

replay.onclick = start;
$("#tourSkip").onclick = dismissTour;
$("#tourBack").onclick = () => show(index - 1);
next.onclick = () => index === steps.length - 1 ? dismissTour() : show(index + 1);
tour.oncancel = (event) => {
  event.preventDefault();
  dismissTour();
};
tour.onkeydown = (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowLeft" && index > 0) show(index - 1);
  if (event.key === "ArrowRight" && index < steps.length - 1) show(index + 1);
};
