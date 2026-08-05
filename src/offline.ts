// Glue between the SQLite store and the commands: what is installed, how to install it.
import type { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dbPath, getMeta, lookup, openDb, rankMoby, SOURCES } from "./db.ts";
// type-only, so the erased import never hits Node's runtime resolver
import type { Entry, Source } from "./db.ts";
import { ingestMoby, MOBY_BYTES } from "./moby.ts";
import { ingestOewn, OEWN_BYTES, splitDefinition } from "./oewn.ts";

export { MOBY_BYTES, OEWN_BYTES, SOURCES };
export type { Entry, Source };

let handle: DatabaseSync | undefined;

function db(dir: string): DatabaseSync {
  if (!handle) handle = openDb(dbPath(dir));
  return handle;
}

/** True once a dataset has actually finished importing — the file alone isn't enough. */
export function hasOfflineData(dir: string): boolean {
  if (!existsSync(dbPath(dir))) return false;
  return getMeta(db(dir), "moby:entries") !== undefined;
}

export function offlineStatus(
  dir: string,
): { entries: number; downloaded?: string } | undefined {
  if (!hasOfflineData(dir)) return undefined;
  return {
    entries: Number(getMeta(db(dir), "moby:entries") ?? 0),
    downloaded: getMeta(db(dir), "moby:downloaded"),
  };
}

/**
 * WordNet synset co-members first — those are true synonyms. Moby follows for breadth,
 * its loose associations ranked by whether they list the word back.
 */
export function offlineSynonyms(word: string, dir: string): Entry[] {
  const handle = db(dir);
  const all = lookup(handle, word, "syn");
  const tight = all.filter((entry) => entry.source === "wordnet");
  const seen = new Set(tight.map((entry) => entry.value.toLowerCase()));

  const loose = all.filter((entry) => entry.source === "moby");
  const ranked = rankMoby(
    handle,
    word,
    loose.map((entry) => entry.value),
  );
  return [
    ...tight,
    ...ranked
      .filter((value) => !seen.has(value.toLowerCase()))
      .map((value) => ({ value, source: "moby" as const })),
  ];
}

export function offlineAntonyms(word: string, dir: string): Entry[] {
  return lookup(db(dir), word, "ant");
}

export function offlineDefinitions(
  word: string,
  dir: string,
): (Entry & { pos: string })[] {
  return lookup(db(dir), word, "def").map((entry) => {
    const { pos, text } = splitDefinition(entry.value);
    return { value: text, pos, source: entry.source };
  });
}

export const TOTAL_BYTES = MOBY_BYTES + OEWN_BYTES;

/** Both dictionaries in one operation — partial data would be worse than none. */
export async function downloadDatasets(
  dir: string,
  onBytes?: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<{ synonyms: number; antonyms: number; definitions: number }> {
  const handle = db(dir);
  const moby = await ingestMoby(handle, signal, (bytes) => onBytes?.(bytes));
  const oewn = await ingestOewn(handle, signal, (bytes) =>
    onBytes?.(MOBY_BYTES + bytes),
  );
  // "synonyms" is the headword count shown to the user, and Moby is the wider of the two
  return {
    synonyms: moby,
    antonyms: oewn.antonyms,
    definitions: oewn.definitions,
  };
}

/** Deleting the dictionaries deletes the DB, per #7. */
export async function removeOfflineData(dir: string): Promise<void> {
  handle?.close();
  handle = undefined;
  for (const suffix of ["", "-wal", "-shm"]) {
    await rm(dbPath(dir) + suffix, { force: true });
  }
}
