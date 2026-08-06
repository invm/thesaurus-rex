// Glue between the SQLite store and the commands: what is installed, how to install it.
import type { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dbPath, getMeta, lookup, openDb, SOURCES } from "./db.ts";
// type-only, so the erased import never hits Node's runtime resolver
import type { Entry, Source } from "./db.ts";
import { ingestOewn, OEWN_BYTES, splitDefinition } from "./oewn.ts";

export { OEWN_BYTES, SOURCES };
export type { Entry, Source };

let handle: DatabaseSync | undefined;

function db(dir: string): DatabaseSync {
  if (!handle) handle = openDb(dbPath(dir));
  return handle;
}

/** True once a dataset has actually finished importing — the file alone isn't enough. */
export function hasOfflineData(dir: string): boolean {
  if (!existsSync(dbPath(dir))) return false;
  return getMeta(db(dir), "wordnet:entries") !== undefined;
}

export function offlineStatus(
  dir: string,
): { entries: number; downloaded?: string } | undefined {
  if (!hasOfflineData(dir)) return undefined;
  return {
    entries: Number(getMeta(db(dir), "wordnet:entries") ?? 0),
    downloaded: getMeta(db(dir), "oewn:downloaded"),
  };
}

/** Synset co-members — words WordNet says share a sense with this one. */
export function offlineSynonyms(word: string, dir: string): Entry[] {
  return lookup(db(dir), word, "syn");
}

/** WordNet ships IPA for some lemmas — the header of the detail card. */
export function offlinePronunciation(
  word: string,
  dir: string,
): string | undefined {
  return lookup(db(dir), word, "pro")[0]?.value;
}

export function offlineAntonyms(word: string, dir: string): Entry[] {
  return lookup(db(dir), word, "ant");
}

export function offlineDefinitions(
  word: string,
  dir: string,
): (Entry & { pos: string; examples: string[] })[] {
  return lookup(db(dir), word, "def").map((entry) => {
    const { pos, text, examples } = splitDefinition(entry.value);
    return { value: text, pos, examples, source: entry.source };
  });
}

/** Which dictionary answers which kind — drives the Manage Dictionaries list. */
export const DICTIONARIES = [
  {
    source: "wordnet" as const,
    supplies: [
      "Definitions",
      "Examples",
      "Synonyms",
      "Antonyms",
      "Pronunciation",
    ],
    licence: "CC BY 4.0",
    bytes: OEWN_BYTES,
  },
];

/** Per-dictionary row counts, so the list can show what is actually installed. */
export function installedCounts(dir: string): Record<Source, number> {
  const handle = db(dir);
  const rows = handle
    .prepare("SELECT source, count(*) AS n FROM entries GROUP BY source")
    .all() as { source: Source; n: number }[];
  const counts = { wordnet: 0 };
  for (const row of rows) counts[row.source] = row.n;
  return counts;
}

export const TOTAL_BYTES = OEWN_BYTES;

export async function downloadDatasets(
  dir: string,
  onBytes?: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<{ synonyms: number; antonyms: number; definitions: number }> {
  return ingestOewn(db(dir), signal, onBytes);
}

/** Deleting the dictionaries deletes the DB, per #7. */
export async function removeOfflineData(dir: string): Promise<void> {
  handle?.close();
  handle = undefined;
  for (const suffix of ["", "-wal", "-shm"]) {
    await rm(dbPath(dir) + suffix, { force: true });
  }
}
