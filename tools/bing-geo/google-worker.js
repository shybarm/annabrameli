// Account position is local to the signed-in Chrome profile. Never request other properties.
const report =
  "https://search.google.com/u/4/search-console/performance/search-analytics/ai?resource_id=sc-domain%3Aihaveallergy.com&breakdown=date";
const admin = "https://ihaveallergy.com/admin/geo#google-sync";
const store = chrome.storage.local;
const today = () => new Date().toISOString().slice(0, 10);
const mark = (text) => chrome.action.setBadgeText({ text });
export async function googleSync(force = false) {
  const { googleAttempt = 0, googleAck } = await store.get([
    "googleAttempt",
    "googleAck",
  ]);
  const elapsed = Date.now() - googleAttempt;
  if (
    elapsed < 90000 ||
    (!force && (googleAck === today() || elapsed < 4 * 3600000))
  )
    return;
  await store.set({
    googleAttempt: Date.now(),
    googleTab: null,
    googleAdmin: null,
    googleAck: null,
    googleFeed: null,
  });
  const tab = await chrome.tabs.create({ url: report, active: false });
  await store.set({ googleTab: tab.id });
  await chrome.alarms.create("google-check", { delayInMinutes: 2 });
}
export async function googleMessage(msg, sender) {
  const { googleTab, googleAttempt } = await store.get([
    "googleTab",
    "googleAttempt",
  ]);
  if (
    !googleTab ||
    sender.frameId !== 0 ||
    sender.url !== report ||
    sender.tab?.id !== googleTab ||
    Date.now() - googleAttempt > 80000
  )
    return false;
  if (msg.kind === "check-google") return true;
  if (msg.kind !== "google" || Object.keys(msg.days || {}).length !== 90)
    return false;
  const feed = { last: today(), days: msg.days, id: crypto.randomUUID() };
  await store.set({ googleFeed: feed, googleTab: null });
  const same = await chrome.tabs
    .sendMessage(googleTab, "confirm")
    .catch(() => false);
  const old = await chrome.tabs.get(googleTab).catch(() => null);
  if (same && old && !old.active)
    await chrome.tabs.remove(googleTab).catch(() => {});
  const tab = await chrome.tabs.create({ url: admin, active: false });
  await store.set({ googleAdmin: tab.id });
  return true;
}
export async function googleSaved(id, sender, done) {
  const { googleFeed, googleAdmin } = await store.get([
    "googleFeed",
    "googleAdmin",
  ]);
  if (!id || googleFeed?.id !== id) return false;
  if (!done) {
    await store.set({ googleAck: googleFeed.last });
    await badgeStatus();
    return true;
  }
  if (sender.tab?.id === googleAdmin && sender.url === admin) {
    const tab = await chrome.tabs.get(googleAdmin).catch(() => null);
    if (tab && !tab.active)
      await chrome.tabs.remove(googleAdmin).catch(() => {});
  }
  return true;
}
export async function badgeStatus(final = false) {
  const { ack, googleAck } = await store.get(["ack", "googleAck"]);
  const both = ack === today() && googleAck === today();
  if (both || final) await mark(both ? "✓" : "!");
}
