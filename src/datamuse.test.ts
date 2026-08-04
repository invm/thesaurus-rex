// ponytail: node:test + strip-types, no framework. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { parseSynonyms } from "./datamuse.ts";

test("parseSynonyms keeps words, defaults missing scores", () => {
  assert.deepEqual(
    parseSynonyms([{ word: "big", score: 42 }, { word: "large" }]),
    [
      { word: "big", score: 42 },
      { word: "large", score: 0 },
    ],
  );
});

test("parseSynonyms drops junk", () => {
  assert.deepEqual(parseSynonyms([null, 5, { score: 1 }, "nope"]), []);
  assert.deepEqual(parseSynonyms({ error: "nope" }), []);
});
