import { strict as assert } from "node:assert";
import { sourceMarker } from "../../src/lib/geo/attribution.ts";
import {
  revision,
  readProof,
  verifyDecision,
  verifySignedSubject,
} from "../../src/lib/geo/review-mail.ts";
import { createHash } from "node:crypto";

Deno.test(
  "Attribution labels discard paths, tracking, lookalikes and untrusted domains",
  () => {
    for (const [a, b] of [
      ["chatgpt.com", "chatgpt"],
      ["www.bing.com", "bing"],
      ["gemini.google.com", "gemini"],
      ["copilot.microsoft.com", "copilot"],
      ["www.perplexity.ai", "perplexity"],
      ["claude.ai", "claude"],
    ])
      assert.equal(sourceMarker("https://" + a + "/private?q=ignored"), b);
    for (const a of [
      "",
      "https://chatgpt.com.example.org/",
      "https://invalid@bing.com",
      "https://google.com/",
      "http://gemini.google.com",
      "https://example.com/?ref=chatgpt.com",
    ])
      assert.equal(sourceMarker(a), undefined);
  },
);
Deno.test(
  "Verify signed subject, exact version, identity, expiry, oversigned fields and replay isolation",
  async () => {
    const sender = "test-physician@gmail.com",
      to = "test-office@gmail.com";
    const hash = (s: string) => createHash("sha256").update(s).digest("hex");
    const key = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      false,
      ["sign", "verify"],
    );
    const trust = {
      keyFor: async () => key.publicKey,
      physician: hash(sender),
      recipient: hash(to),
    };
    const item = {
      pageId: "abc",
      updated: "2026-12-13",
      sections: [{ heading: "A", tag: "p", content: "abc" }],
      hash: "v1",
    };
    const id = await revision(item),
      now = Date.now(),
      time = Math.floor(now / 1000);
    const signature =
      "v=1; a=rsa-sha256; c=relaxed/relaxed; d=gmail.com; s=20251104; t=" +
      time +
      "; x=" +
      (time + 604800) +
      "; h=to:subject:message-id:date:from:mime-version:from:to:cc:subject:date:message-id:reply-to; bh=YWJj; b=";
    const header =
      "to:" +
      to +
      "\r\nsubject:GEO APPROVE " +
      id +
      "\r\nmessage-id:<abc@example.org>\r\ndate:Thu, 17 Dec 2026 11:30:00 +0000\r\nfrom:Name <" +
      sender +
      ">\r\nmime-version:1.0";
    const signed = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      key.privateKey,
      new TextEncoder().encode(header + "\r\ndkim-signature:" + signature),
    );
    const raw =
      "DKIM-Signature: " +
      signature.replace(" h=", "\r\n\th=") +
      btoa(String.fromCharCode(...new Uint8Array(signed))) +
      "\r\n" +
      header +
      "\r\n\r\nnot stored";
    const proof = readProof(raw);
    assert.equal(JSON.stringify(proof).includes("not stored"), false);
    assert.equal(
      (await verifySignedSubject(proof, id, trust, now)).state,
      "approved",
    );
    await assert.rejects(() => verifyDecision(proof, id));
    const changed = await revision({
      ...item,
      sections: [{ ...item.sections[0], content: "abcd" }],
    });
    await assert.rejects(() => verifySignedSubject(proof, changed, trust, now));
    await assert.rejects(() =>
      verifySignedSubject(proof, id, trust, now + 8 * 86400000),
    );
    await assert.rejects(() =>
      verifySignedSubject(
        readProof(raw.replace("APPROVE", "REJECT")),
        id,
        trust,
        now,
      ),
    );
    assert.throws(() => readProof("Subject: duplicate\r\n" + raw));
  },
);
