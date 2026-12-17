// Run with node --experimental-strip-types on the local, private export.
// Reverify the exact proposal/draft, independently of any browser or saved status.
import { readFileSync } from "node:fs";
import { revision, verifyDecision } from "../src/lib/geo/review-mail.ts";
const { item, proof } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const id = await revision(item);
const result = await verifyDecision(proof, id);
if (result.state !== "approved") throw Error("No current approval");
console.log("Verified signed approval", id, result.at);
