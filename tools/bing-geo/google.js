// Read only the requested domain's AI totals. Ignore other tabs and other reports.
function googleDays(rows) {
  if (
    !Array.isArray(rows) ||
    rows.length < 91 ||
    rows.length > 94 ||
    rows[0].slice(0, 3).join("|") !== "Day|Clicks|Impressions"
  )
    return;
  const days = {};
  let prev;
  for (const [label, clicks, impressions] of rows.slice(1, 91)) {
    if (
      !/^[A-Z][a-z]{2} [0-9]{1,2}, 20\d{2}$/.test(label) ||
      ![clicks, impressions].every(
        (v) =>
          typeof v === "string" &&
          /^(?:0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(v),
      )
    )
      return;
    const ms = Date.parse(label + " UTC");
    if (
      !Number.isFinite(ms) ||
      (prev && prev - ms !== 86400000) ||
      new Date(ms).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      }) !== label
    )
      return;
    prev = ms;
    days[new Date(ms).toISOString().slice(0, 10)] = {
      clicks: Number(clicks.replaceAll(",", "")),
      impressions: Number(impressions.replaceAll(",", "")),
    };
  }
  return days;
}
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  const initial = location.href;
  const active = () => location.href === initial;
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg === "confirm") reply(active());
  });
  // The extension owns one new tab. Do not inspect reports the user opened.
  chrome.runtime
    .sendMessage({ kind: "check-google" })
    .then((ok) => {
      if (ok !== true) return;
      const timer = setInterval(() => {
        if (!active()) return clearInterval(timer);
        if (
          !document.querySelector(
            '[role="combobox"][aria-label="ihaveallergy.com"]',
          ) ||
          ![...document.querySelectorAll('button,[role="button"]')].some(
            (b) =>
              b.innerText.trim().split("\n")[0] === "Search type: Web (text)",
          ) ||
          ![
            ...document.querySelectorAll('[role="tab"][aria-selected="true"]'),
          ].some((t) => t.innerText.trim().toLowerCase() === "days")
        )
          return;
        for (const t of document.querySelectorAll("table")) {
          if (t.rows.length < 91) continue;
          const days = googleDays(
            [...t.rows].map((r) =>
              [...r.cells].slice(0, 3).map((c) => c.innerText.trim()),
            ),
          );
          if (!days) continue;
          clearInterval(timer);
          void chrome.runtime.sendMessage({ kind: "google", days });
          return;
        }
      }, 1200);
      setTimeout(() => clearInterval(timer), 50000);
    })
    .catch(() => {});
}
