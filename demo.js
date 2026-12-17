// GitHub Pages adapter. Python computes every service window and detection signal.
async function read(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw Error("Could not load the report");
  return response.json();
}

// Totals for arbitrary service subsets use summed counts and integer cents.
// Per-service latency and unit costs come directly from the Python report.
function combine(items) {
  const sum = (key) => items.reduce((n, item) => n + (item[key] ?? 0), 0);
  const count = sum("count"),
    priced = sum("priced");
  const requests = count ? sum("requests") : null;
  const errors = count ? sum("errors") : null;
  const cents = items.reduce((n, item) => n + Math.round(item.spend * 100), 0);
  return {
    count,
    priced,
    timed: sum("timed"),
    requests,
    errors,
    rate: requests ? (100 * errors) / requests : null,
    spend: priced ? cents / 100 : null,
    p95: null,
  };
}

export async function fetchReport(params, signal) {
  const { days, names, quality, histories } = await read(
    "./snapshot.json",
    signal,
  );
  const last = days.indexOf(params.get("end") ?? days.at(-1));
  const first = params.has("start")
    ? days.indexOf(params.get("start"))
    : Math.max(0, last - 6);
  const selected = params.get("view")
    ? [params.get("view")]
    : params.getAll("service");
  if (
    first < 0 ||
    first > last ||
    selected.some((name) => !names.includes(name))
  )
    throw Error("Invalid selection");
  const ranges = await read("./ending-" + last + ".json", signal);
  const { previous, detection, services: all } = ranges[first];
  const services = all
    .filter((s) => !selected.length || selected.includes(s.name))
    .map((s) => ({ ...s, history: histories[s.name] }));
  const total =
    services.length === 1
      ? services[0]
      : {
          now: combine(services.map((s) => s.now)),
          before: combine(services.map((s) => s.before)),
          history: days.map((_, i) =>
            combine(services.map((s) => s.history[i])),
          ),
        };
  detection.errors = services.reduce((n, s) => n + (s.recent_errors ?? 0), 0);
  return {
    days,
    names,
    quality,
    first,
    last,
    previous,
    detection,
    services,
    total,
  };
}
