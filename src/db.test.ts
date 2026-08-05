import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  dbPath,
  getMeta,
  insertEntries,
  lookup,
  openDb,
  rankMoby,
  setMeta,
} from "./db.ts";

const values = (entries: { value: string }[]) => entries.map((e) => e.value);

async function freshDb() {
  const dir = await mkdtemp(join(tmpdir(), "trex-db-"));
  return openDb(dbPath(dir));
}

test("entries round-trip through the store", async () => {
  const db = await freshDb();
  const count = await insertEntries(db, "syn", "moby", [
    ["Big", ["large", "ample"]],
    ["run", ["sprint"]],
  ]);
  assert.equal(count, 2);
  assert.deepEqual(values(lookup(db, "big", "syn")), ["large", "ample"]);
  assert.deepEqual(values(lookup(db, "  BIG ", "syn")), ["large", "ample"]);
  assert.deepEqual(values(lookup(db, "missing", "syn")), []);
  assert.deepEqual(values(lookup(db, "", "syn")), []);
});

test("kinds do not collide, and a rebuild replaces only its own kind", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", "moby", [["run", ["sprint"]]]);
  await insertEntries(db, "ant", "moby", [["run", ["walk"]]]);
  assert.deepEqual(values(lookup(db, "run", "ant")), ["walk"]);

  await insertEntries(db, "syn", "moby", [["run", ["dash"]]]);
  assert.deepEqual(values(lookup(db, "run", "syn")), ["dash"], "syn replaced");
  assert.deepEqual(values(lookup(db, "run", "ant")), ["walk"], "ant untouched");
});

test("a failed ingest rolls back to the previous dataset", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", "moby", [["run", ["sprint"]]]);

  async function* dies(): AsyncGenerator<[string, string[]]> {
    yield ["walk", ["stroll"]];
    throw new Error("connection died");
  }
  await assert.rejects(
    () => insertEntries(db, "syn", "moby", dies()),
    /connection died/,
  );

  assert.deepEqual(
    values(lookup(db, "run", "syn")),
    ["sprint"],
    "old data survives",
  );
  assert.deepEqual(
    values(lookup(db, "walk", "syn")),
    [],
    "partial data discarded",
  );
});

test("suffix strip only fires when the stem is really in the DB", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", "moby", [
    ["run", ["sprint"]],
    ["carry", ["bear"]],
    ["bus", ["coach"]],
    ["glide", ["slide"]],
  ]);

  assert.deepEqual(
    values(lookup(db, "running", "syn")),
    ["sprint"],
    "doubled consonant undone",
  );
  assert.deepEqual(values(lookup(db, "runs", "syn")), ["sprint"]);
  assert.deepEqual(values(lookup(db, "carries", "syn")), ["bear"], "ies -> y");
  assert.deepEqual(
    values(lookup(db, "gliding", "syn")),
    ["slide"],
    "silent e restored",
  );
  assert.deepEqual(
    values(lookup(db, "bus", "syn")),
    ["coach"],
    "exact match wins over stripping to 'bu'",
  );
});

test("mutual entries rank above one-way associations", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", "moby", [
    ["run", ["Brownian movement", "sprint", "Zeitgeist", "dash"]],
    ["sprint", ["run", "dash"]],
    ["dash", ["run"]],
    ["brownian movement", ["drift"]], // does not list run back
    ["zeitgeist", ["spirit"]],
  ]);

  assert.deepEqual(
    rankMoby(db, "run", values(lookup(db, "run", "syn"))),
    ["dash", "sprint", "Brownian movement", "Zeitgeist"],
    "mutual first, then the rest, both case-insensitively alphabetical",
  );
});

test("ranking survives words with no entry of their own", async () => {
  const db = await freshDb();
  await insertEntries(db, "syn", "moby", [["run", ["gallop"]]]);
  assert.deepEqual(rankMoby(db, "run", ["gallop"]), ["gallop"]);
  assert.deepEqual(rankMoby(db, "run", []), []);
});

test("a pre-source database is dropped rather than failing every insert", async () => {
  const dir = await mkdtemp(join(tmpdir(), "trex-old-"));
  const path = dbPath(dir);

  // the shape shipped before dictionaries were attributed
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE entries (headword TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (headword, kind)) WITHOUT ROWID;
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO entries VALUES ('run', 'syn', '["sprint"]');
    INSERT INTO meta VALUES ('syn:entries', '30260');
  `);
  old.close();

  const db = openDb(path);
  assert.equal(getMeta(db, "syn:entries"), undefined, "stale counts cleared");
  assert.deepEqual(lookup(db, "run", "syn"), [], "stale rows gone");

  // and the new shape works, which is what actually broke
  await insertEntries(db, "syn", "moby", [["run", ["sprint"]]]);
  assert.deepEqual(values(lookup(db, "run", "syn")), ["sprint"]);
});

test("meta survives and overwrites", async () => {
  const db = await freshDb();
  assert.equal(getMeta(db, "syn:source"), undefined);
  setMeta(db, "syn:source", "https://example.test/a");
  setMeta(db, "syn:source", "https://example.test/b");
  assert.equal(getMeta(db, "syn:source"), "https://example.test/b");
});
