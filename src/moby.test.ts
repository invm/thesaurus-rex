import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { FILE_NAME, isDownloaded, offlineSynonyms, parseMoby } from "./moby.ts";

const SAMPLE = "big,large,ample\nAbandon,forsake\nnosynonyms\n\n";

test("parseMoby indexes headwords lowercased", () => {
  const map = parseMoby(SAMPLE);
  assert.deepEqual(map.get("big"), ["large", "ample"]);
  assert.deepEqual(map.get("abandon"), ["forsake"]);
  assert.equal(map.has("nosynonyms"), false);
  assert.equal(map.size, 2);
});

test("offlineSynonyms reads the downloaded file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "moby-"));
  assert.equal(await isDownloaded(dir), false);
  await writeFile(join(dir, FILE_NAME), SAMPLE);
  assert.equal(await isDownloaded(dir), true);

  assert.deepEqual(await offlineSynonyms("BIG", dir), [
    { word: "large", score: 2 },
    { word: "ample", score: 1 },
  ]);
  assert.deepEqual(await offlineSynonyms("  ", dir), []);
  assert.deepEqual(await offlineSynonyms("missing", dir), []);
});
