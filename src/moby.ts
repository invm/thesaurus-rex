// Offline fallback: Moby Thesaurus II (public domain, Project Gutenberg etext 3202).
// Downloaded on demand — 24MB, so it is never bundled with the extension.
import { createWriteStream } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
// type-only, so the .ts specifier is erased before either bundler or Node sees it
import type { Synonym } from "./datamuse.ts";

const SOURCE = "https://www.gutenberg.org/files/3202/files/mthesaur.txt";
export const FILE_NAME = "mthesaur.txt";

// ponytail: whole file parsed into one Map on first lookup — measured 184ms and
// ~250MB RSS, then 0ms per lookup for the life of the command. If that memory
// becomes a problem, swap in an on-disk offset index built at download time.
let index: Map<string, string[]> | undefined;

/** Each line is `headword,synonym,synonym,...`. */
export function parseMoby(text: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const line of text.split("\n")) {
    const [head, ...synonyms] = line.trim().split(",");
    if (head && synonyms.length) map.set(head.toLowerCase(), synonyms);
  }
  return map;
}

export async function isDownloaded(dir: string): Promise<boolean> {
  try {
    return (await stat(join(dir, FILE_NAME))).size > 0;
  } catch {
    return false;
  }
}

/** Streams the thesaurus to `dir`. Needs a connection — offer it before the user goes offline. */
export async function downloadMoby(
  dir: string,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(SOURCE, { signal });
  if (!response.ok || !response.body)
    throw new Error(`Download failed (${response.status})`);
  await mkdir(dir, { recursive: true });
  await pipeline(
    Readable.fromWeb(response.body),
    createWriteStream(join(dir, FILE_NAME)),
  );
  index = undefined;
}

export async function offlineSynonyms(
  word: string,
  dir: string,
): Promise<Synonym[]> {
  const query = word.trim().toLowerCase();
  if (!query) return [];
  if (!index) index = parseMoby(await readFile(join(dir, FILE_NAME), "utf8"));
  // ponytail: score is rank, the UI only uses it for ordering
  const synonyms = index.get(query) ?? [];
  return synonyms.map((synonym, rank) => ({
    word: synonym,
    score: synonyms.length - rank,
  }));
}
