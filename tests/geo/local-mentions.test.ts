import assert from "node:assert/strict";
import {
  collectLocal,
  detectName,
  questions,
} from "../../src/lib/geo/local-mentions.ts";
const day = "2026-12-17";
Deno.test(
  "Local answer samples use no paid fallback and never request a model download",
  async () => {
    for (const status of ["unavailable", "downloadable", "downloading"]) {
      const r = await collectLocal(
        {
          availability: async () => status,
          create: async () => {
            throw Error("must not be called");
          },
        },
        day,
        [],
      );
      assert.deepEqual(r, { status, added: [] });
    }
    assert.equal(
      detectName("I've heard about Dr. Anna Brameli in this area."),
      true,
    );
    assert.equal(
      detectName(
        "For more information please visit https://test.org/Anna-Brameli now.",
      ),
      false,
    );
    assert.equal(
      detectName("I cannot provide this information about Anna Brameli."),
      null,
    );
    assert.equal(
      detectName("This is a longer answer with the name Anna Bramelix."),
      false,
    );
  },
);
Deno.test(
  "Local answers are isolated, ignore failures and store no generated prose",
  async () => {
    let closed = 0;
    const previous = [{ q: 0, named: true, day }];
    const result = await collectLocal(
      {
        availability: async () => "available",
        create: async () => ({
          prompt: async (s: string) => {
            assert(!/Anna|Brameli|ihaveallergy|אנה/i.test(s));
            const q = questions.indexOf(s);
            assert(q > 0);
            if (q === 2) throw Error();
            if (q === 4) return "Sorry, I cannot answer this question";
            return q === 1
              ? "The name in this generated answer is Anna Brameli."
              : "A sufficiently long response without the specified name.";
          },
          destroy() {
            closed++;
          },
        }),
      },
      day,
      previous,
    );
    assert.equal(closed, 4);
    assert.deepEqual(result, {
      status: "partial",
      added: [
        { q: 1, named: true, day },
        { q: 3, named: false, day },
      ],
    });
  },
);
Deno.test(
  "Persist each valid observation before starting the next independent timeout",
  async () => {
    const ids: number[] = [];
    const signals = new Set<AbortSignal>();
    await collectLocal(
      {
        availability: async () => "available",
        create: async ({ signal }) => {
          signals.add(signal);
          return {
            destroy() {},
            prompt: async (q) => {
              assert.equal(questions.indexOf(q), ids.length);
              return "A test answer long enough to count for this isolated question.";
            },
          };
        },
      },
      day,
      [],
      async (row) => {
        ids.push(row.q);
      },
    );
    assert.deepEqual(ids, [0, 1, 2, 3, 4]);
    assert.equal(signals.size, 5);
  },
);
