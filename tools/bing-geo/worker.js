const site = "https://ihaveallergy.com/admin/geo";
const reports = { bing: "searchperf", microsoft: "aiperformance" };
const url = (k) =>
  "https://www.bing.com/webmasters/" +
  reports[k] +
  "?siteUrl=https://ihaveallergy.com/";
const tag = "#bing-sync";
const store = chrome.storage.local;
const badge = (text) => chrome.action.setBadgeText({ text });
async function closeOurReport(id, expected) {
  // A fresh content-script signal is required. Never close a user tab.
  const owned = (await store.get("owned")).owned || {};
  if (owned[id] !== expected) return;
  const same = await chrome.tabs.sendMessage(id, "confirm").catch(() => false);
  if (!same) return;
  const tab = await chrome.tabs.get(id).catch(() => null);
  if (tab && !tab.active) await chrome.tabs.remove(id).catch(() => {});
}
async function sync(force = false) {
  const { last, working } = await store.get(["last", "working"]);
  if (
    Date.now() - working < 90000 ||
    (!force &&
      (last === new Date().toISOString().slice(0, 10) ||
        new Date(working || 0).toISOString().slice(0, 10) ===
          new Date().toISOString().slice(0, 10)))
  )
    return;
  await store.set({
    working: Date.now(),
    batch: {},
    owned: {},
    admin: null,
    ack: null,
  });
  await badge("...");
  for (const k of Object.keys(reports)) {
    const t = await chrome.tabs.create({ url: url(k), active: false });
    const { owned } = await store.get("owned");
    await store.set({ owned: { ...owned, [t.id]: k } });
  }
  await chrome.alarms.create("check", { delayInMinutes: 2 });
}
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create("daily", { periodInMinutes: 60 });
  await sync();
});
chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create("daily", { periodInMinutes: 60 });
  await sync();
});
chrome.action.onClicked.addListener(() => sync(true));
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "daily") await sync();
  if (a.name === "check") {
    const { last, ack } = await store.get(["last", "ack"]);
    if (!ack || ack !== last) await badge("!");
  }
});
let lock = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  lock = lock
    .then(async () => {
      const { batch, owned, working } = await store.get([
        "batch",
        "owned",
        "working",
      ]);
      const id = sender.tab?.id,
        kind = owned?.[id];
      if (
        !kind ||
        sender.frameId !== 0 ||
        kind !== message.kind ||
        Date.now() - working > 80000
      )
        return;
      const page = new URL(sender.url);
      if (
        page.origin !== "https://www.bing.com" ||
        page.pathname !== "/webmasters/" + reports[kind] ||
        page.searchParams.get("siteUrl") !== "https://ihaveallergy.com/"
      )
        return;
      batch[kind] = message.days;
      await store.set({ batch });
      await closeOurReport(id, kind);
      if (batch.bing && batch.microsoft) {
        const admin = await chrome.tabs.create({
          url: site + tag,
          active: false,
        });
        await store.set({
          admin: admin.id,
          ack: null,
          last: new Date().toISOString().slice(0, 10),
        });
      }
    })
    .catch(() => badge("!"))
    .finally(() => respond(true));
  return true;
});
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  if (sender.frameId !== 0 || ![site, site + tag].includes(sender.url)) return;
  store
    .get(["admin", "last", "batch"])
    .then(async ({ admin, last, batch }) => {
      if (!last || !batch?.bing || !batch?.microsoft) return reply(null);
      if (message === "daily") {
        reply({ last, batch });
        return;
      }
      if (message === "saved") {
        await store.set({ ack: last });
        await badge("✓");
        reply(true);
        if (admin === sender.tab.id && sender.url === site + tag) {
          const tab = await chrome.tabs.get(admin).catch(() => null);
          if (tab && !tab.active) await chrome.tabs.remove(admin);
        }
      }
    })
    .catch(() => reply(null));
  return true;
});
