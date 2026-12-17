export async function fetchReport(params, signal) {
  const api = new URLSearchParams(params);
  const detail = api.get("view");
  api.delete("view");
  if (detail) api.set("service", detail);
  const response = await fetch("/api/usage?" + api, { signal });
  if (!response.ok) throw Error("Could not load observations");
  return response.json();
}
