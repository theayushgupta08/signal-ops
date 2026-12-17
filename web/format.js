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
const pulse = icon('<path d="M1 12h5l3-9 6 18 3-9h5"/>', 36);

const chevron = icon('<path d="m6 9 6 6 6-6"/>', 16);
const label = (name) =>
  name
    .split("-")
    .map((s) => (s === "api" ? "API" : s[0].toUpperCase() + s.slice(1)))
    .join(" ");
const $ = (s) => document.querySelector(s);
export {
  $,
  titles,
  colors,
  num,
  fmt,
  day,
  range,
  icon,
  calendar,
  pulse,
  chevron,
  label,
};
