import {
  googleSync,
  googleMessage,
  googleSaved,
  badgeStatus,
} from "./google-worker.js";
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
  await Promise.all([sync(), googleSync()]);
});
chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create("daily", { periodInMinutes: 60 });
  await Promise.all([sync(), googleSync()]);
});
chrome.action.onClicked.addListener(() =>
  Promise.all([sync(true), googleSync(true)]),
);
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "daily") await Promise.all([sync(), googleSync()]);
  if (a.name === "check" || a.name === "google-check") await badgeStatus(true);
});
let lock = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (["google", "check-google"].includes(message?.kind)) {
    googleMessage(message, sender)
      .then(respond)
      .catch(() => respond(false));
    return true;
  }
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
  if (
    sender.frameId !== 0 ||
    ![site, site + tag, site + "#google-sync"].includes(sender.url)
  )
    return;
  if (message?.kind === "google-saved" || message?.kind === "google-done") {
    googleSaved(message.id, sender, message.kind === "google-done")
      .then(reply)
      .catch(() => reply(false));
    return true;
  }
  store
    .get(["admin", "last", "batch", "googleFeed"])
    .then(async ({ admin, last, batch, googleFeed }) => {
      const ready = !!(last && batch?.bing && batch?.microsoft);
      if (message === "daily") {
        reply({ version: 2, googleFeed, ...(ready ? { last, batch } : {}) });
        return;
      }
      if (ready && message === "saved") {
        await store.set({ ack: last });
        await badgeStatus();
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
