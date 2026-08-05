// Offline store: one SQLite DB at environment.supportPath, per #7.
// Dataset-agnostic — a dictionary is just another `source`, so adding one is data, not code.
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

export type Kind = "syn" | "ant" | "def";

/** Every dictionary the store knows about, in the order results should be shown. */
export const SOURCES = {
  wordnet: "Open English WordNet",
  moby: "Moby Thesaurus II",
} as const;

export type Source = keyof typeof SOURCES;

export const DB_NAME = "offline.db";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS entries (
    headword TEXT NOT NULL,
    kind     TEXT NOT NULL,
    source   TEXT NOT NULL,
    payload  TEXT NOT NULL,
    PRIMARY KEY (headword, kind, source)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL");
  migrate(db);
  db.exec(SCHEMA);
  return db;
}

/**
 * The dictionaries are downloadable, so an outdated `entries` is thrown away rather than
 * converted — cheaper than writing a migration per schema change, at the cost of one
 * re-download. `meta` survives so the UI can tell the user what happened.
 */
function migrate(db: DatabaseSync): void {
  const columns = db.prepare("PRAGMA table_info(entries)").all() as {
    name: string;
  }[];
  if (columns.length === 0) return; // fresh database, SCHEMA will create it
  if (columns.some((column) => column.name === "source")) return;

  db.exec("DROP TABLE entries");
  db.exec("DELETE FROM meta"); // entry counts and download stamps described the dropped rows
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
 * Replaces every row of one kind from one source, in a single transaction — a download
 * that dies halfway rolls back and leaves the other kinds and dictionaries untouched.
 */
export async function insertEntries(
  db: DatabaseSync,
  kind: Kind,
  source: Source,
  rows:
    | AsyncIterable<[headword: string, payload: string[]]>
    | Iterable<[headword: string, payload: string[]]>,
): Promise<number> {
  const insert = db.prepare(
    `INSERT INTO entries (headword, kind, source, payload) VALUES (?, ?, ?, ?)
       ON CONFLICT(headword, kind, source) DO UPDATE SET payload = excluded.payload`,
  );
  let count = 0;
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM entries WHERE kind = ? AND source = ?").run(
      kind,
      source,
    );
    for await (const [headword, payload] of rows) {
      insert.run(headword.toLowerCase(), kind, source, JSON.stringify(payload));
      count++;
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return count;
}

/** One result, carrying the dictionary it came from so the UI can label the row. */
export type Entry = { value: string; source: Source };

// Longest suffix first, so "running" tries "runn" before "runnin" would ever match wrongly.
const SUFFIXES = ["ings", "edly", "ing", "ies", "ied", "es", "ed", "ly", "s"];

/**
 * Exact match across every dictionary, then a DB-validated suffix strip for inflected
 * forms (#7). Only strips when the shortened form actually exists, so "bus" never
 * becomes "bu". Sources come back in SOURCES order.
 */
export function lookup(
  db: DatabaseSync,
  headword: string,
  kind: Kind,
): Entry[] {
  const query = headword.trim().toLowerCase();
  if (!query) return [];
  const select = db.prepare(
    "SELECT source, payload FROM entries WHERE headword = ? AND kind = ?",
  );
  const read = (word: string) =>
    select.all(word, kind) as { source: Source; payload: string }[];

  let rows = read(query);
  if (rows.length === 0) {
    outer: for (const suffix of SUFFIXES) {
      if (!query.endsWith(suffix) || query.length - suffix.length < 3) continue;
      const stem = query.slice(0, -suffix.length);
      // "running" -> "runn" is junk, but undoubling the consonant gives "run"
      for (const candidate of [
        stem,
        undoubleConsonant(stem),
        stem + "e",
        stem + "y",
      ]) {
        if (!candidate) continue;
        rows = read(candidate);
        if (rows.length > 0) break outer;
      }
    }
  }

  const order = Object.keys(SOURCES) as Source[];
  return rows
    .sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source))
    .flatMap(({ source, payload }) =>
      (JSON.parse(payload) as string[]).map((value) => ({ value, source })),
    );
}

/**
 * Moby lists loose associations alphabetically, so "run" would open on "Brownian
 * movement". Words whose own Moby entry lists `headword` back are the tight ones and
 * rank first; the rest stay alphabetical, case-insensitively this time.
 */
export function rankMoby(
  db: DatabaseSync,
  headword: string,
  candidates: string[],
): string[] {
  if (candidates.length === 0) return candidates;
  const query = headword.trim().toLowerCase();
  const placeholders = candidates.map(() => "?").join(",");
  // one indexed pass over the candidates' own rows — no JSON parsing in JS
  const rows = db
    .prepare(
      `SELECT headword FROM entries
        WHERE kind = 'syn' AND source = 'moby'
          AND headword IN (${placeholders}) AND payload LIKE ?`,
    )
    .all(...candidates.map((word) => word.toLowerCase()), `%"${query}"%`) as {
    headword: string;
  }[];

  const mutual = new Set(rows.map((row) => row.headword));
  const byName = (a: string, b: string) =>
    a.toLowerCase().localeCompare(b.toLowerCase());
  return [
    ...candidates.filter((word) => mutual.has(word.toLowerCase())).sort(byName),
    ...candidates
      .filter((word) => !mutual.has(word.toLowerCase()))
      .sort(byName),
  ];
}

function undoubleConsonant(stem: string): string | undefined {
  const [last, previous] = [stem.at(-1), stem.at(-2)];
  return last && last === previous && !"aeiou".includes(last)
    ? stem.slice(0, -1)
    : undefined;
}
