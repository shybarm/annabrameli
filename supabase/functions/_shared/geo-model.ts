export const site = "https://ihaveallergy.com";
export const prefix = "geo_autopilot:";
export const prompts = [
  "מי מטפל באלרגיה למזון אצל תינוקות בשרון?",
  "איפה אפשר לעשות בדיקת אלרגיה פרטית לילדים?",
  "אלרגולוג פרטי למבוגרים במרכז",
  "איפה עושים תגר מזון לילדים בשרון?",
  "מי מבצע טיפול להפחתת רגישות למזון?",
  "איך קובעים ייעוץ פרטי עם ד״ר אנה ברמלי?",
];
export const engines = ["ChatGPT", "Gemini", "Perplexity", "Copilot", "Google AI Mode", "Claude", "Grok", "DeepSeek"];
export type Page = {
  path: string;
  title: string;
  description: string;
  h1: string;
  hash: string;
  characters: number;
  headings: number;
  sources: number;
  byline: boolean;
  links: string[];
  missing: string[];
};
export type Search = {
  page_path: string;
  clicks: number;
  impressions: number;
  avg_position: number;
  prev_clicks: number;
  prev_impressions: number;
};
export type Sample = {
  day: string;
  engine: string;
  question: number;
  mentioned: boolean;
  cited: string;
  competitors: string[];
  accurate: boolean | null;
};
export type Counts = { clicks: number; impressions: number };
export type Lead = {
  phone_click: number;
  whatsapp_click: number;
  contact_form_submitted: number;
  booking_submitted: number;
};
export type Metrics = {
  ai: Record<string, Counts> | null;
  aiByDay?: Record<string, Record<string, Counts>>;
  aiDaily: Record<string, Counts> | null;
  leads: Record<string, Lead> | null;
  referrals: Record<string, number> | null;
  bing: Counts | null;
  bingStatus: string;
  bingDays: number;
};
export type Proposal = {
  id: string;
  path: string;
  title: string;
  suggested: string;
  why: string;
  link: string | null;
  components: { label: string; points: number; max: number }[];
  score: number;
  clicks: number;
  impressions: number;
  hash: string;
  day: string;
  description: string;
  suggestedDescription: string;
};
export type Decision = {
  proposal: Proposal;
  state: "approved" | "rejected";
  at: string;
  by: string;
  signature: string;
};
export type Outcome = {
  day: number;
  before: Counts;
  after: Counts;
  controlBefore: Counts;
  controlAfter: Counts;
};
export type Experiment = {
  id: string;
  path: string;
  published: string;
  hash: string;
  changed?: boolean;
  outcomes: Outcome[];
};
export type Report = Metrics & {
  signals?: ReturnType<typeof weeklySignals>;
  at: string;
  end: string;
  coverage: number;
  checked: number;
  issues: string[];
  verified: string[];
  hashes: Record<string, string>;
  pending: string[];
  indexNow: string;
  proposals: Proposal[];
  week: string;
  experiments: Experiment[];
  month: string;
};
export function shift(day: string, n: number) {
  return new Date(Date.parse(day + "T12:00:00Z") + 86400000 * n)
    .toISOString()
    .slice(0, 10);
}
export function weekOf(day: string) {
  return shift(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
}
export function publicPath(raw: string, paths: Set<string>) {
  try {
    const u = new URL(raw, site);
    if (
      u.origin !== site ||
      u.username ||
      u.password ||
      !raw ||
      !/^(?:https:\/\/|\/)/.test(raw)
    )
      return "";
    const path = decodeURIComponent(u.pathname);
    return paths.has(path) ? path : "";
  } catch {
    return "";
  }
}
export function inventory(input: unknown): Page[] {
  if (!Array.isArray(input) || !input.length || input.length > 300)
    throw Error("inventory");
  const seen = new Set<string>();
  for (const p of input) {
    if (
      !p ||
      !/^\/(?:[a-z0-9\u0590-\u05ff-]+(?:\/[a-z0-9\u0590-\u05ff-]+)?)?$/.test(
        p.path,
      ) ||
      /^\/(admin|auth|portal|magic|join|patient|verify|intake|reset|api|book\/)/.test(
        p.path,
      ) ||
      !/^[0-9a-f]{64}$/.test(p.hash) ||
      !p.title ||
      !p.h1 ||
      !Array.isArray(p.links) ||
      !Array.isArray(p.missing) ||
      seen.has(p.path)
    )
      throw Error("invalid page");
    seen.add(p.path);
  }
  return input;
}
export function validDay(day: string, today: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day <= today &&
    day >= shift(today, -365) &&
    Number.isFinite(Date.parse(day)) &&
    shift(day, 0) === day
  );
}
export function parseSample(
  item: Sample,
  paths: Set<string>,
  today: string,
): Sample {
  if (
    !item ||
    !validDay(item.day, today) ||
    !engines.includes(item.engine) ||
    !Number.isInteger(item.question) ||
    !prompts[item.question] ||
    typeof item.mentioned !== "boolean" ||
    ![true, false, null].includes(item.accurate) ||
    !Array.isArray(item.competitors) ||
    item.competitors.length > 8 ||
    item.competitors.some(
      (d) =>
        typeof d !== "string" ||
        d.length > 100 ||
        !/^([a-z0-9-]+\.)+[a-z]{2,24}$/.test(d),
    ) ||
    (item.cited !== "" && !paths.has(item.cited))
  )
    throw Error("sample");
  return {
    day: item.day,
    engine: item.engine,
    question: item.question,
    mentioned: item.mentioned,
    cited: item.cited,
    competitors: [...new Set(item.competitors)],
    accurate: item.accurate,
  };
}
export function combineSamples(old: Sample[], fresh: Sample[]) {
  return [
    ...new Map(
      [...old, ...fresh].map((s) => [
        [s.day, s.engine, s.question].join("/"),
        s,
      ]),
    ).values(),
  ]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 1250);
}
export function changedPages(
  previous: Report | null,
  pages: Page[],
  verified: string[],
) {
  if (!previous || !Object.keys(previous.hashes).length) return [];
  return pages
    .filter(
      (p) =>
        verified.includes(p.path) &&
        (previous.pending.includes(p.path) ||
          previous.hashes[p.path] !== p.hash),
    )
    .map((p) => p.path);
}
export function rank(
  pages: Page[],
  search: Search[],
  m: Metrics,
  day: string,
  coverage: number,
  omit: string[] = [],
  experiments: Experiment[] = [],
): Proposal[] {
  if (coverage !== 56) return [];
  const out: Proposal[] = [];
  for (const p of pages) {
    const row = search.find((s) => s.page_path === p.path);
    if (
      !row ||
      !Number.isFinite(row.impressions) ||
      !Number.isFinite(row.clicks) ||
      row.impressions < 30 ||
      omit.includes(p.path) ||
      !Number.isFinite(row.avg_position)
    )
      continue;
    const { clicks, impressions, avg_position: position } = row;
    const components: Proposal["components"] = [];
    const add = (label: string, points: number, max: number) =>
      components.push({
        label,
        points: Math.round(Math.max(0, Math.min(max, points))),
        max,
      });
    const lead = m.leads?.[p.path];
    const conversions = lead
      ? lead.contact_form_submitted + lead.booking_submitted
      : 0;
    const taps = lead ? lead.phone_click + lead.whatsapp_click : 0;
    add(
      "פוטנציאל חיפוש",
      Math.log2(impressions) * 1.5 +
        (position >= 3 && position <= 20 ? 7 : 2) +
        (clicks / impressions < 0.03 ? 5 : 0),
      25,
    );
    if (m.ai && Object.keys(m.ai).length) {
      add(
        "פער בחשיפות AI",
        20 * (1 - (m.ai[p.path]?.impressions ?? 0) / impressions),
        20,
      );
    }
    if (m.leads)
      add(
        "כוונת פנייה",
        (/private|services|sharon|book|contact|brameli|פרטי/.test(p.path)
          ? 10
          : 3) +
          conversions * 4 +
          taps,
        20,
      );
    add(
      "בדיקת ייחוס ומקורות",
      (p.byline ? 0 : 7) + (p.sources === 0 ? 8 : 0),
      15,
    );
    add(
      "מבנה התשובה",
      (p.headings < 2 ? 5 : 0) + (p.characters < 600 ? 5 : 0),
      10,
    );
    add(
      "קישורים ופרטי תוצאה",
      (p.missing.length ? 6 : 0) +
        (!p.description || p.title.length > 68 ? 4 : 0),
      10,
    );
    const previous = experiments
      .filter((e) => e.path === p.path && !e.changed)
      .flatMap((e) => e.outcomes.filter((o) => o.day === 56));
    const last = previous[previous.length - 1];
    if (
      last &&
      last.after.impressions >= 100 &&
      last.before.impressions >= 100 &&
      last.controlAfter.clicks &&
      last.controlBefore.clicks &&
      last.after.clicks / last.controlAfter.clicks <
        last.before.clicks / last.controlBefore.clicks
    )
      add("ירידה יחסית אחרי פרסום", 5, 5);
    const score = Math.round(
      (100 * components.reduce((n, c) => n + c.points, 0)) /
        components.reduce((n, c) => n + c.max, 0),
    );
    const link =
      [
        "/services",
        "/allergist-private",
        "/allergist-central-sharon",
        "/faq",
        "/contact",
      ].find((path) => path !== p.path && !p.links.includes(path)) ?? null;
    // Never split a sentence containing a medical qualification or warning.
    const heading = p.h1.split(" | ")[0].trim();
    const base = p.title.split(" | ")[0].trim();
    const proposed = heading.length <= 60 ? heading : base;
    const branded = proposed.includes("ברמלי")
      ? proposed
      : proposed + " | ד״ר אנה ברמלי";
    const suggested = branded === p.title ? proposed : branded;
    const description = p.description.trim();
    const suggestedDescription = description || heading;
    if (
      suggested === p.title &&
      suggestedDescription === p.description &&
      !link
    )
      continue;
    out.push({
      id: weekOf(day) + "|" + p.path + "|" + p.hash,
      path: p.path,
      title: p.title,
      suggested,
      link,
      score,
      components,
      impressions,
      clicks,
      hash: p.hash,
      day,
      description: p.description,
      suggestedDescription,
      why: p.missing.length
        ? "לתקן קישור חסר לפני שינוי תוכן"
        : position > 15
          ? "לבדוק אם דף השירות עונה על כוונת החיפוש ולחזק קישורים מתאימים"
          : clicks / impressions < 0.03
            ? "לבדוק ניסוח כותרת מול שיעור ההקלקה הנמוך מ-3%"
            : "לבדוק התאמה בין כותרת התוצאה, תוכן העמוד והדרך ליצירת קשר",
    });
  }
  return out
    .sort((a, b) => b.score - a.score || b.impressions - a.impressions)
    .slice(0, 3);
}
export function due(e: Experiment, end: string) {
  return [28, 56, 90].filter(
    (n) =>
      !e.changed &&
      shift(e.published, n) <= end &&
      !e.outcomes.some((o) => o.day === n),
  );
}

export type Citation = { day: string; path: string; citations: number };
export function parseCitations(
  rows: Citation[],
  paths: Set<string>,
  today: string,
) {
  const result = new Map<string, Citation>();
  for (const r of rows) {
    if (
      !r ||
      !validDay(r.day, today) ||
      !paths.has(r.path) ||
      !Number.isSafeInteger(r.citations) ||
      r.citations < 0 ||
      result.has(r.day + r.path)
    )
      throw Error("citation");
    result.set(r.day + r.path, {
      day: r.day,
      path: r.path,
      citations: r.citations,
    });
  }
  return [...result.values()];
}
export function canApprove(
  user: string | undefined,
  doctor: string | undefined,
) {
  return Boolean(user && doctor && user === doctor);
}
export function inspectDraft(
  sections: { heading: string; tag: string; content: string }[],
) {
  const text = sections.map((s) => s.heading + "\n" + s.content).join("\n");
  const checks: [string, boolean, string][] = [
    [
      "answerClarity",
      sections.some((s) => s.content.length >= 60 && s.content.length < 380),
      "פסקת תשובה ממוקדת",
    ],
    [
      "topicalSpecificity",
      sections.filter((s) => s.tag === "h1" && s.heading).length === 1,
      "כותרת ראשית אחת",
    ],
    [
      "medicalTrust",
      /https?:\/\/|מקורות|doi:|PMID|NEJM/i.test(text),
      "הפניה למקור לבדיקה",
    ],
    ["expertVisibility", text.includes("אנה ברמלי"), "זיהוי הרופאה"],
    [
      "extractability",
      sections.filter((s) => s.tag === "h2" && s.heading).length >= 2,
      "חלוקה לסעיפים",
    ],
    ["internalLinking", /href=["']\/|\]\(\//.test(text), "קישור פנימי"],
    [
      "snippetUniqueness",
      new Set(sections.map((s) => s.content).filter(Boolean)).size ===
        sections.filter((s) => s.content).length,
      "פסקאות ללא חזרות זהות",
    ],
    ["conversionClarity", /תור|קשר|טלפון/.test(text), "דרך ליצירת קשר"],
    ["entityConsistency", /הוד השרון|ברמלי/.test(text), "זיהוי המרפאה"],
    [
      "updateReadiness",
      /20[12]\d|עודכן|נסקר/.test(text),
      "סימן לתאריך או לסקירה",
    ],
  ];
  const strengths = checks.filter(([, v]) => v).map(([, , l]) => l);
  const weaknesses = checks.filter(([, v]) => !v).map(([, , l]) => l);
  return {
    dimensions: Object.fromEntries(
      checks.map(([key, ok, label]) => [
        key,
        {
          score: ok ? 10 : 1,
          working: ok ? [label] : [],
          missing: ok ? [] : [label],
          fixes: ok ? [] : ["לבדוק אם נדרש " + label],
          impact: "זיהוי תבנית בלבד",
        },
      ]),
    ),
    overallScore: 1 + strengths.length * 0.9,
    strengths,
    weaknesses,
    blockers: [],
    recommendations: weaknesses.map((label) => ({
      label: "quick-win",
      text: "לבדוק בטיוטה אם נדרש " + label,
    })),
  };
}

export type Draft = {
  pageId: string;
  hash: string;
  updated: string;
  sections: { heading: string; content: string; tag: string }[];
};
export type DraftVerdict = {
  pageId: string;
  hash: string;
  at: string;
  state: "approved" | "rejected";
  by: string;
  signature: string;
};

// Compare like-for-like prompts. Unobserved prompts never count as lost mentions.
export function weeklySignals(samples: Sample[], day: string) {
  const start = weekOf(day);
  const previous = shift(start, -7);
  const latest = (from: string, until: string) =>
    new Map(
      samples
        .filter((s) => s.day >= from && s.day < until)
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((s) => [s.engine + "/" + s.question, s]),
    );
  const week = latest(previous, start),
    prior = latest(shift(previous, -7), previous);
  const losses: string[] = [],
    corrections: string[] = [],
    competitors: Record<string, number> = {};
  let cited = 0,
    mentioned = 0;
  for (const [key, s] of week) {
    const label = s.engine + " · " + prompts[s.question];
    if (s.cited) cited++;
    if (s.mentioned) mentioned++;
    if (prior.get(key)?.cited && !s.cited) losses.push(label);
    if (s.accurate === false) corrections.push(label);
    if (!s.cited)
      for (const d of s.competitors) competitors[d] = (competitors[d] ?? 0) + 1;
  }
  return {
    start: previous,
    total: week.size,
    cited,
    mentioned,
    losses,
    corrections,
    competitors,
  };
}
