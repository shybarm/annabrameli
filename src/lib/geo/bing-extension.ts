export const extensionId = "kkdakhdjfhffhaiioajegpihieohbkjn";
type Row = { clicks: number; impressions: number } | { citations: number };
type Days = Record<string, Row>;
export function validateBing(raw: unknown, now = new Date()) {
  const { last, batch } = raw as { last: string; batch: Record<string, Days> };
  const today = now.toISOString().slice(0, 10);
  if (
    !/^20\d\d-\d\d-\d\d$/.test(last) ||
    last > today ||
    !(Date.parse(last) >= now.getTime() - 3 * 86400000)
  )
    throw Error("Old report");
  function parse(name: string) {
    const days: Days = {};
    const input = batch[name],
      keys = Object.keys(input).sort();
    if (
      keys.length < 28 ||
      keys.length > 96 ||
      keys[keys.length - 1] > today ||
      Date.parse(keys[keys.length - 1]) < now.getTime() - 7 * 86400000
    )
      throw Error("Coverage");
    for (const [i, key] of keys.entries()) {
      if (
        new Date(Date.parse(keys[0]) + i * 86400000)
          .toISOString()
          .slice(0, 10) !== key
      )
        throw Error("Gap");
      const v = input[key] as Record<string, number>;
      const props = name === "bing" ? ["clicks", "impressions"] : ["citations"];
      if (
        props.some(
          (k) => !Number.isSafeInteger(v[k]) || v[k] < 0 || v[k] > 999999999,
        )
      )
        throw Error("Counts");
      days[key] =
        name === "bing"
          ? { clicks: v.clicks, impressions: v.impressions }
          : { citations: v.citations };
    }
    return { source: "bing-extension", last, days };
  }
  return { bing: parse("bing"), microsoft: parse("microsoft") };
}
export async function requestBing(kind: "daily" | "saved") {
  const runtime = (
    window as unknown as {
      chrome?: {
        runtime?: {
          sendMessage: (id: string, msg: string) => Promise<unknown>;
        };
      };
    }
  ).chrome?.runtime;
  if (!runtime?.sendMessage) throw Error("runtime");
  // The first version of the worker returns null until it has both reports.
  // A missing receiver must not look like a connected, empty worker.
  try {
    const result = await runtime.sendMessage(extensionId, kind);
    if (result === undefined) throw Error();
    return result;
  } catch {
    throw Error("receiver");
  }
}

type Feed = ReturnType<typeof validateBing>["bing"];
export function sameFeed(a: unknown, b: Feed) {
  const v = a as Partial<Feed> | null;
  if (
    !v ||
    v.source !== b.source ||
    v.last !== b.last ||
    !v.days ||
    Object.keys(v.days).length !== Object.keys(b.days).length
  )
    return false;
  return Object.entries(b.days).every(([key, row]) => {
    const prior = v.days![key];
    return (
      prior &&
      Object.entries(row).every(([k, n]) => prior[k as keyof Row] === n)
    );
  });
}
