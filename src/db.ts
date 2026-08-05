// Offline store: one SQLite DB at environment.supportPath, per #7.
// Dataset-agnostic — Moby fills kind='syn', OEWN will fill 'ant' and 'def'.
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

export type Kind = "syn" | "ant" | "def";

export const DB_NAME = "offline.db";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS entries (
    headword TEXT NOT NULL,
    kind     TEXT NOT NULL,
    payload  TEXT NOT NULL,
    PRIMARY KEY (headword, kind)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  return db;
}

export function dbPath(dir: string): string {
  return join(dir, DB_NAME);
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function getMeta(db: DatabaseSync, key: string): string | undefined {
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as
    { value: string } | undefined;
  return row?.value;
}

/**
 * Replaces every row of one kind, in one transaction — a download that dies halfway
 * rolls back to the previous dataset and leaves the other kinds untouched.
 */
export async function insertEntries(
  db: DatabaseSync,
  kind: Kind,
  rows:
    | AsyncIterable<[headword: string, payload: string[]]>
    | Iterable<[headword: string, payload: string[]]>,
): Promise<number> {
  const insert = db.prepare(
    "INSERT INTO entries (headword, kind, payload) VALUES (?, ?, ?) ON CONFLICT(headword, kind) DO UPDATE SET payload = excluded.payload",
  );
  let count = 0;
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM entries WHERE kind = ?").run(kind);
    for await (const [headword, payload] of rows) {
      insert.run(headword.toLowerCase(), kind, JSON.stringify(payload));
      count++;
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return count;
}

// Longest suffix first, so "running" tries "runn" before "runnin" would ever match wrongly.
const SUFFIXES = ["ings", "edly", "ing", "ies", "ied", "es", "ed", "ly", "s"];

/**
 * Exact match, then a DB-validated suffix strip for inflected forms (#7).
 * Only strips when the shortened form actually exists, so "bus" never becomes "bu".
 */
export function lookup(
  db: DatabaseSync,
  headword: string,
  kind: Kind,
): string[] {
  const query = headword.trim().toLowerCase();
  if (!query) return [];
  const select = db.prepare(
    "SELECT payload FROM entries WHERE headword = ? AND kind = ?",
  );
  const read = (word: string) =>
    (select.get(word, kind) as { payload: string } | undefined)?.payload;

  const exact = read(query);
  if (exact) return JSON.parse(exact);

  for (const suffix of SUFFIXES) {
    if (!query.endsWith(suffix) || query.length - suffix.length < 3) continue;
    const stem = query.slice(0, -suffix.length);
    // "running" -> "runn" is junk, but "runn" + doubled-consonant undo gives "run"
    for (const candidate of [
      stem,
      undoubleConsonant(stem),
      stem + "e",
      stem + "y",
    ]) {
      const hit = candidate && read(candidate);
      if (hit) return JSON.parse(hit);
    }
  }
  return [];
}

function undoubleConsonant(stem: string): string | undefined {
  const [last, previous] = [stem.at(-1), stem.at(-2)];
  return last && last === previous && !"aeiou".includes(last)
    ? stem.slice(0, -1)
    : undefined;
}
