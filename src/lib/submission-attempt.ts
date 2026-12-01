export type SubmissionAttempt = { fingerprint: string; id: string };

/** Retain the request identity on retry; changed fields represent a new submission. */
export function submissionAttempt(previous: SubmissionAttempt | null, fields: Record<string, unknown>): SubmissionAttempt {
  const fingerprint = JSON.stringify(fields);
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, id: crypto.randomUUID() };
}
