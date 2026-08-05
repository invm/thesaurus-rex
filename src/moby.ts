// Moby Thesaurus II (public domain, Project Gutenberg etext 3202) — offline synonyms.
// Fetched from upstream and transformed straight into the SQLite store, never bundled.
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import type { DatabaseSync } from "node:sqlite";
import { insertEntries, setMeta } from "./db.ts";

export const MOBY_URL =
  "https://www.gutenberg.org/files/3202/files/mthesaur.txt";
export const MOBY_BYTES = 24_853_275; // for the progress readout, so the wait is legible

/** Each line is `headword,synonym,synonym,...`. Returns undefined for blank or headword-only lines. */
export function parseMobyLine(line: string): [string, string[]] | undefined {
  const [head, ...synonyms] = line.trim().split(",");
  return head && synonyms.length ? [head.toLowerCase(), synonyms] : undefined;
}

async function* mobyEntries(
  body: ReadableStream<Uint8Array>,
  onBytes?: (bytes: number) => void,
): AsyncGenerator<[string, string[]]> {
  const stream = Readable.fromWeb(body);
  let bytes = 0;
  stream.on("data", (chunk: Buffer) => onBytes?.((bytes += chunk.length)));
  for await (const line of createInterface({
    input: stream,
    crlfDelay: Infinity,
  })) {
    const entry = parseMobyLine(line);
    if (entry) yield entry;
  }
}

/** Streams upstream straight into `entries`, so the 24MB text is never held in memory. */
export async function ingestMoby(
  db: DatabaseSync,
  signal?: AbortSignal,
  onBytes?: (bytes: number) => void,
): Promise<number> {
  const response = await fetch(MOBY_URL, { signal });
  if (!response.ok || !response.body)
    throw new Error(`Moby download failed (${response.status})`);
  const count = await insertEntries(
    db,
    "syn",
    "moby",
    mobyEntries(response.body, onBytes),
  );
  setMeta(db, "moby:source", MOBY_URL);
  setMeta(db, "moby:downloaded", new Date().toISOString());
  setMeta(db, "moby:entries", String(count));
  return count;
}
