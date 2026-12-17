import {
  parseSample,
  publicPath,
  prompts,
} from "../../../supabase/functions/_shared/geo-model.ts";

// Analyze only an answer deliberately provided by staff. Neither the full answer,
// the question text nor arbitrary links are part of the saved sample.
export function analyzeAnswer(
  text: string,
  engine: string,
  question: number,
  day: string,
  paths: Set<string>,
  today: string,
) {
  if (typeof text !== "string" || text.length > 60000) throw Error("Size");
  const normalized = text
    .normalize("NFKC")
    .replace(/[\u0591-\u05bd\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
  const body = normalized.replace(prompts[question], "").trim();
  const links = body.match(/https?:\/\/[^\s<>\[\]()"']+/giu) ?? [];
  const prose = body
    .replace(/https?:\/\/[^\s<>\[\]()"']+/giu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    prose.length < 12 ||
    /^(?:error|access denied|captcha|something went wrong|שגיאה|בתהליך יצירה)/i.test(
      prose,
    )
  )
    throw Error("Incomplete");
  const mentioned =
    /(?:^|[^\p{L}])(?:[בלהו]?אנה\s+ברמלי|anna\s+brameli)(?!\p{L})/iu.test(
      prose,
    );
  const cited =
    links
      .map((s) =>
        publicPath(
          s
            .replace(
              /^https:\/\/www\.ihaveallergy\.com\//i,
              "https://ihaveallergy.com/",
            )
            .replace(/[.,;:!?]+$/, ""),
          paths,
        ),
      )
      .find(Boolean) || "";
  return parseSample(
    {
      engine,
      question,
      day,
      mentioned,
      cited,
      competitors: [],
      accurate: null,
    },
    paths,
    today,
  );
}
