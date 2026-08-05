import assert from "node:assert/strict";
import test from "node:test";
import { parseMobyLine } from "./moby.ts";

test("parseMobyLine splits headword from synonyms, lowercased", () => {
  assert.deepEqual(parseMobyLine("big,large,ample"), [
    "big",
    ["large", "ample"],
  ]);
  assert.deepEqual(parseMobyLine("Abandon,forsake"), ["abandon", ["forsake"]]);
  assert.deepEqual(parseMobyLine("a cappella,agitato"), [
    "a cappella",
    ["agitato"],
  ]);
});

test("parseMobyLine rejects lines that carry no synonyms", () => {
  assert.equal(parseMobyLine(""), undefined);
  assert.equal(parseMobyLine("   "), undefined);
  assert.equal(parseMobyLine("headwordonly"), undefined);
});
