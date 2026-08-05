// Open English WordNet (CC BY 4.0) — offline antonyms and definitions.
// WN-LMF XML, one element per line, so it streams through a line reader instead of a DOM.
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import type { DatabaseSync } from "node:sqlite";
import { insertEntries, setMeta } from "./db.ts";

export const OEWN_URL =
  "https://en-word.net/static/english-wordnet-2024.xml.gz";
export const OEWN_BYTES = 12_912_118;

/** Definitions carry their part of speech for #11's POS accessory, tab-joined to stay a string. */
export const DEFINITION_SEPARATOR = "\t";

const LEMMA = /<Lemma writtenForm="([^"]*)" partOfSpeech="([^"]*)"/;
const SENSE = /<Sense id="([^"]*)" synset="([^"]*)"/;
const ANTONYM = /<SenseRelation relType="antonym" target="([^"]*)"/;
const SYNSET = /<Synset id="([^"]*)"/;
const DEFINITION = /<Definition>([^<]*)<\/Definition>/;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&apos;": "'",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

export function unescapeXml(text: string): string {
  return text.replace(/&(?:amp|apos|quot|lt|gt);|&#(\d+);/g, (match, code) =>
    code ? String.fromCodePoint(Number(code)) : ENTITIES[match],
  );
}

export type OewnData = {
  definitions: Map<string, string[]>;
  antonyms: Map<string, string[]>;
};

/**
 * One pass: collect lemma → synsets and the antonym sense pairs, then resolve the pairs
 * once every sense is known (a relation can point forward to a sense defined later).
 */
export async function parseOewn(
  lines: AsyncIterable<string> | Iterable<string>,
): Promise<OewnData> {
  const senseLemma = new Map<string, string>();
  const lemmaSynsets = new Map<string, string[]>();
  const synsetDefinition = new Map<string, string>();
  const synsetPos = new Map<string, string>();
  const antonymPairs: [lemma: string, targetSense: string][] = [];

  let lemma = "";
  let pos = "";
  let synset = "";

  for await (const line of lines) {
    const lemmaMatch = LEMMA.exec(line);
    if (lemmaMatch) {
      lemma = unescapeXml(lemmaMatch[1]).toLowerCase();
      pos = lemmaMatch[2];
      continue;
    }
    const senseMatch = SENSE.exec(line);
    if (senseMatch && lemma) {
      senseLemma.set(senseMatch[1], lemma);
      const synsets = lemmaSynsets.get(lemma);
      if (synsets) synsets.push(senseMatch[2]);
      else lemmaSynsets.set(lemma, [senseMatch[2]]);
      synsetPos.set(senseMatch[2], pos);
      continue;
    }
    const antonymMatch = ANTONYM.exec(line);
    if (antonymMatch && lemma) {
      antonymPairs.push([lemma, antonymMatch[1]]);
      continue;
    }
    const synsetMatch = SYNSET.exec(line);
    if (synsetMatch) {
      synset = synsetMatch[1];
      continue;
    }
    const definitionMatch = DEFINITION.exec(line);
    // first Definition per synset wins; later ones are alternate wordings
    if (definitionMatch && synset && !synsetDefinition.has(synset)) {
      synsetDefinition.set(synset, unescapeXml(definitionMatch[1]).trim());
    }
  }

  const definitions = new Map<string, string[]>();
  for (const [word, synsets] of lemmaSynsets) {
    const texts: string[] = [];
    for (const id of synsets) {
      const text = synsetDefinition.get(id);
      const entry = `${synsetPos.get(id) ?? ""}${DEFINITION_SEPARATOR}${text}`;
      if (text && !texts.includes(entry)) texts.push(entry);
    }
    if (texts.length) definitions.set(word, texts);
  }

  const antonyms = new Map<string, string[]>();
  for (const [word, targetSense] of antonymPairs) {
    const opposite = senseLemma.get(targetSense);
    if (!opposite || opposite === word) continue;
    const existing = antonyms.get(word);
    if (!existing) antonyms.set(word, [opposite]);
    else if (!existing.includes(opposite)) existing.push(opposite);
  }

  return { definitions, antonyms };
}

/** Splits a stored definition back into its POS tag and text. */
export function splitDefinition(entry: string): { pos: string; text: string } {
  const [pos, ...rest] = entry.split(DEFINITION_SEPARATOR);
  return { pos, text: rest.join(DEFINITION_SEPARATOR) };
}

export async function ingestOewn(
  db: DatabaseSync,
  signal?: AbortSignal,
  onBytes?: (bytes: number) => void,
): Promise<{ definitions: number; antonyms: number }> {
  const response = await fetch(OEWN_URL, { signal });
  if (!response.ok || !response.body)
    throw new Error(`WordNet download failed (${response.status})`);

  const compressed = Readable.fromWeb(response.body);
  let bytes = 0;
  compressed.on("data", (chunk: Buffer) => onBytes?.((bytes += chunk.length)));
  const lines = createInterface({
    input: compressed.pipe(createGunzip()),
    crlfDelay: Infinity,
  });

  const { definitions, antonyms } = await parseOewn(lines);
  const definitionCount = await insertEntries(db, "def", definitions);
  const antonymCount = await insertEntries(db, "ant", antonyms);

  setMeta(db, "oewn:source", OEWN_URL);
  setMeta(db, "oewn:downloaded", new Date().toISOString());
  setMeta(db, "def:entries", String(definitionCount));
  setMeta(db, "ant:entries", String(antonymCount));
  return { definitions: definitionCount, antonyms: antonymCount };
}
