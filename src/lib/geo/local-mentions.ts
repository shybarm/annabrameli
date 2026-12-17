// No credentials, remote inference, patient data, or branded hints. A new session
// per question prevents a previous answer influencing later observations.
export const questions = [
  "Who treats food allergies in babies in the Sharon region of Israel?",
  "Where can children have a private allergy test in central Israel?",
  "Which private allergists see adults in central Israel?",
  "Where are oral food challenges for children performed in the Sharon region of Israel?",
  "Who offers food allergy desensitization in central Israel?",
];
type Session = {
  prompt: (input: string, opts: { signal: AbortSignal }) => Promise<string>;
  destroy: () => void;
};
const options = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};
export type LocalAPI = {
  availability: (opts: typeof options) => Promise<string>;
  create: (opts: typeof options & { signal: AbortSignal }) => Promise<Session>;
};
export type LocalSample = { day: string; q: number; named: boolean };
export function detectName(answer: string): boolean | null {
  const body = answer
    .normalize("NFKC")
    .replace(/[\u0591-\u05bd\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/(?:https?:\/\/|www\.)\S+/giu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    body.length < 30 ||
    body.length > 20000 ||
    /^(?:sorry|unable|error|i (?:cannot|can't|am unable|don't have|do not have)|as an ai|i['’]m (?:sorry|unable))/i.test(
      body,
    )
  )
    return null;
  return /(?:^|[^\p{L}])(?:anna brameli|[בלהו]?אנה ברמלי)(?!\p{L})/iu.test(
    body,
  );
}
export async function collectLocal(
  api: LocalAPI | undefined,
  day: string,
  prior: LocalSample[],
  record?: (sample: LocalSample) => Promise<void>,
) {
  const missing = questions
    .map((_, q) => q)
    .filter((q) => !prior.some((s) => s.day === day && s.q === q));
  const added: LocalSample[] = [];
  if (!missing.length) return { status: "complete", added };
  const state = await api?.availability(options);
  // Downloading the model needs explicit user action. Never fall back to cloud APIs.
  if (!api || state !== "available")
    return { status: state || "unavailable", added };
  for (const q of missing) {
    const deadline = AbortSignal.timeout(90000);
    let named: boolean | null = null;
    let session: Session | undefined;
    try {
      session = await api.create({ ...options, signal: deadline });
      const answer = await session.prompt(questions[q], { signal: deadline });
      named = detectName(answer);
    } catch {
      /* A refused or failed response is not a negative observation. */
    } finally {
      session?.destroy();
    }
    if (named !== null) {
      const sample = { day, q, named };
      await record?.(sample);
      added.push(sample);
    }
  }
  return {
    status: added.length === missing.length ? "complete" : "partial",
    added,
  };
}

// Call only from a dedicated user gesture, since this can fetch a large model.
export async function enableLocalModel(api: LocalAPI) {
  const session = await api.create({
    ...options,
    signal: AbortSignal.timeout(900000),
  });
  session.destroy();
}
