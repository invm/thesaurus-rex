// Glue between the SQLite store and the command: what is installed, how to install it.
import type { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { Synonym } from "./datamuse.ts";
import { dbPath, getMeta, lookup, openDb } from "./db.ts";
import { ingestMoby, MOBY_BYTES } from "./moby.ts";
import { ingestOewn, OEWN_BYTES, splitDefinition } from "./oewn.ts";

export { MOBY_BYTES, OEWN_BYTES };

let handle: DatabaseSync | undefined;

function db(dir: string): DatabaseSync {
  if (!handle) handle = openDb(dbPath(dir));
  return handle;
}

/** True once a dataset has actually finished importing — the file alone isn't enough. */
export function hasOfflineData(dir: string): boolean {
  if (!existsSync(dbPath(dir))) return false;
  return getMeta(db(dir), "syn:entries") !== undefined;
}

export function offlineStatus(
  dir: string,
): { entries: number; downloaded?: string } | undefined {
  if (!hasOfflineData(dir)) return undefined;
  return {
    entries: Number(getMeta(db(dir), "syn:entries") ?? 0),
    downloaded: getMeta(db(dir), "syn:downloaded"),
  };
}

export function offlineSynonyms(word: string, dir: string): Synonym[] {
  const words = lookup(db(dir), word, "syn");
  // ponytail: Moby stores synonyms alphabetically, so this rank is alphabetical order,
  // not relevance — fine for a flat list, wrong the moment #11's "top 3 per section"
  // lands. The map's offline-ordering question has to be answered before that.
  return words.map((synonym, rank) => ({
    word: synonym,
    score: words.length - rank,
  }));
}

export function offlineAntonyms(word: string, dir: string): string[] {
  return lookup(db(dir), word, "ant");
}

export function offlineDefinitions(
  word: string,
  dir: string,
): { pos: string; text: string }[] {
  return lookup(db(dir), word, "def").map(splitDefinition);
}

export const TOTAL_BYTES = MOBY_BYTES + OEWN_BYTES;

/** Both datasets in one operation — partial offline data would be worse than none. */
export async function downloadDatasets(
  dir: string,
  onBytes?: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<{ synonyms: number; antonyms: number; definitions: number }> {
  const handle = db(dir);
  const synonyms = await ingestMoby(handle, signal, (bytes) =>
    onBytes?.(bytes),
  );
  const rest = await ingestOewn(handle, signal, (bytes) =>
    onBytes?.(MOBY_BYTES + bytes),
  );
  return { synonyms, ...rest };
}

/** Disabling offline mode deletes the DB, per #7. */
export async function removeOfflineData(dir: string): Promise<void> {
  handle?.close();
  handle = undefined;
  for (const suffix of ["", "-wal", "-shm"]) {
    await rm(dbPath(dir) + suffix, { force: true });
  }
}
