import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  dbPath,
  getMeta,
  insertEntries,
  lookup,
  openDb,
  rankByMutualEntry,
  setMeta,
} from "./db.ts";

async function freshDb() {
  const dir = await mkdtemp(join(tmpdir(), "trex-db-"));
  return openDb(dbPath(dir));
}

test("entries round-trip through the store", async () => {
  const db = await freshDb();
  const count = await insertEntries(db, "syn", [
    ["Big", ["large", "ample"]],
    ["run", ["sprint"]],
  ]);
  assert.equal(count, 2);
  assert.deepEqual(lookup(db, "big", "syn"), ["large", "ample"]);
  assert.deepEqual(lookup(db, "  BIG ", "syn"), ["large", "ample"]);
  assert.deepEqual(lookup(db, "missing", "syn"), []);
  assert.deepEqual(lookup(db, "", "syn"), []);
});

test("kinds do not collide, and a rebuild replaces only its own kind", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", [["run", ["sprint"]]]);
  await insertEntries(db, "ant", [["run", ["walk"]]]);
  assert.deepEqual(lookup(db, "run", "ant"), ["walk"]);

  await insertEntries(db, "syn", [["run", ["dash"]]]);
  assert.deepEqual(lookup(db, "run", "syn"), ["dash"], "syn replaced");
  assert.deepEqual(lookup(db, "run", "ant"), ["walk"], "ant untouched");
});

test("a failed ingest rolls back to the previous dataset", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", [["run", ["sprint"]]]);

  async function* dies(): AsyncGenerator<[string, string[]]> {
    yield ["walk", ["stroll"]];
    throw new Error("connection died");
  }
  await assert.rejects(
    () => insertEntries(db, "syn", dies()),
    /connection died/,
  );

  assert.deepEqual(lookup(db, "run", "syn"), ["sprint"], "old data survives");
  assert.deepEqual(lookup(db, "walk", "syn"), [], "partial data discarded");
});

test("suffix strip only fires when the stem is really in the DB", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", [
    ["run", ["sprint"]],
    ["carry", ["bear"]],
    ["bus", ["coach"]],
    ["glide", ["slide"]],
  ]);

  assert.deepEqual(
    lookup(db, "running", "syn"),
    ["sprint"],
    "doubled consonant undone",
  );
  assert.deepEqual(lookup(db, "runs", "syn"), ["sprint"]);
  assert.deepEqual(lookup(db, "carries", "syn"), ["bear"], "ies -> y");
  assert.deepEqual(
    lookup(db, "gliding", "syn"),
    ["slide"],
    "silent e restored",
  );
  assert.deepEqual(
    lookup(db, "bus", "syn"),
    ["coach"],
    "exact match wins over stripping to 'bu'",
  );
});

test("mutual entries rank above one-way associations", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", [
    ["run", ["Brownian movement", "sprint", "Zeitgeist", "dash"]],
    ["sprint", ["run", "dash"]],
    ["dash", ["run"]],
    ["brownian movement", ["drift"]], // does not list run back
    ["zeitgeist", ["spirit"]],
  ]);

  assert.deepEqual(
    rankByMutualEntry(db, "run", lookup(db, "run", "syn")),
    ["dash", "sprint", "Brownian movement", "Zeitgeist"],
    "mutual first, then the rest, both case-insensitively alphabetical",
  );
});

test("ranking survives words with no entry of their own", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", [["run", ["gallop"]]]);
  assert.deepEqual(rankByMutualEntry(db, "run", ["gallop"]), ["gallop"]);
  assert.deepEqual(rankByMutualEntry(db, "run", []), []);
});

test("meta survives and overwrites", async () => {
  const db = await freshDb();
  assert.equal(getMeta(db, "syn:source"), undefined);
  setMeta(db, "syn:source", "https://example.test/a");
  setMeta(db, "syn:source", "https://example.test/b");
  assert.equal(getMeta(db, "syn:source"), "https://example.test/b");
});
