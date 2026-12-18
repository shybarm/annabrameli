// Providers can publish the next day after a successful overnight import.
// Check once after 08:00 UTC (after Pacific midnight all year), then wait
// for the next day. A failed delivery can retry after four hours.
export function shouldCollect(attempt, ack, force = false, now = Date.now()) {
  if (!attempt) return true;
  const elapsed = now - attempt;
  if (elapsed < 90000) return false;
  if (force) return true;
  const today = new Date(now).toISOString().slice(0, 10);
  if (ack !== today) return elapsed >= 4 * 3600000;
  const cutoff = Date.parse(today + "T08:00:00Z");
  return attempt < cutoff && now >= cutoff;
}
