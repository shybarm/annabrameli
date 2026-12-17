// This isolated script reads only the two accessible daily series for this site.
function extractBing(url, labels, tables) {
  const u = new URL(url);
  if (
    u.origin !== "https://www.bing.com" ||
    u.searchParams.get("siteUrl") !== "https://ihaveallergy.com/" ||
    [...u.searchParams].length !== 1 ||
    !labels.some((l) =>
      l.split("\n").some((s) => s.trim() === "ihaveallergy.com/"),
    )
  )
    return;
  const kind =
    u.pathname === "/webmasters/aiperformance"
      ? "microsoft"
      : u.pathname === "/webmasters/searchperf"
        ? "bing"
        : null;
  if (!kind) return;
  for (const t of tables) {
    const matrix = Object.fromEntries(t.map(([label, ...row]) => [label, row]));
    const dates = matrix.Date;
    if (!dates || dates.length < 28 || dates.length > 96) continue;
    const names =
      kind === "bing"
        ? ["Total Clicks", "Total Impressions"]
        : ["Total Citations"];
    if (names.some((n) => matrix[n]?.length !== dates.length)) continue;
    const days = {};
    for (let i = 0; i < dates.length; i++) {
      const d = dates[i];
      if (!/^[A-Za-z]+ [0-9]{1,2}, 20\d\d$/.test(d)) return;
      const ms = Date.parse(d + " UTC");
      if (!Number.isFinite(ms)) return;
      const key = new Date(ms).toISOString().slice(0, 10);
      const nums = names.map((k) => matrix[k][i]);
      if (days[key] || !nums.every((n) => /^\d{1,9}$/.test(n))) return;
      days[key] =
        kind === "bing"
          ? { clicks: +nums[0], impressions: +nums[1] }
          : { citations: +nums[0] };
    }
    return { kind, days };
  }
}
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  const initialUrl = location.href;
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message === "confirm") reply(location.href === initialUrl);
  });
  const timer = setInterval(() => {
    const data = extractBing(
      location.href,
      [...document.querySelectorAll("button")].map((b) => b.innerText),
      [...document.querySelectorAll("table")]
        .filter((t) => t.rows[0]?.cells.length >= 29)
        .map((t) =>
          [...t.rows].map((r) => [...r.cells].map((c) => c.innerText.trim())),
        ),
    );
    if (data) {
      clearInterval(timer);
      void chrome.runtime.sendMessage(data);
    }
  }, 1300);
  setTimeout(() => clearInterval(timer), 45000);
}
