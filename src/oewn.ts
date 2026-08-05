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
// attributes are not in a fixed order — `<Sense id=… subcat=… synset=…>` is common,
// so id and synset are matched independently rather than as one adjacent pair
const SENSE = /<Sense\b/;
const SENSE_ID = /\bid="([^"]*)"/;
const SENSE_SYNSET = /\bsynset="([^"]*)"/;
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

const STAGING = `
  DROP TABLE IF EXISTS stage_sense;
  DROP TABLE IF EXISTS stage_definition;
  DROP TABLE IF EXISTS stage_antonym;
  CREATE TABLE stage_sense (id TEXT PRIMARY KEY, lemma TEXT, synset TEXT, pos TEXT) WITHOUT ROWID;
  CREATE TABLE stage_definition (synset TEXT PRIMARY KEY, text TEXT) WITHOUT ROWID;
  CREATE TABLE stage_antonym (lemma TEXT, target TEXT);
`;

const DROP_STAGING = `
  DROP TABLE IF EXISTS stage_sense;
  DROP TABLE IF EXISTS stage_definition;
  DROP TABLE IF EXISTS stage_antonym;
`;

/**
 * Streams the XML into staging tables rather than JS maps — holding sense→lemma and
 * synset→definition in memory peaked at 481MB and blew Raycast's heap. SQLite does the
 * remembering; a relation pointing forward to a later sense is resolved by a join afterwards.
 */
export async function stageOewn(
  db: DatabaseSync,
  lines: AsyncIterable<string> | Iterable<string>,
): Promise<void> {
  db.exec(STAGING);
  const addSense = db.prepare(
    "INSERT OR IGNORE INTO stage_sense (id, lemma, synset, pos) VALUES (?, ?, ?, ?)",
  );
  const addDefinition = db.prepare(
    "INSERT OR IGNORE INTO stage_definition (synset, text) VALUES (?, ?)",
  );
  const addAntonym = db.prepare(
    "INSERT INTO stage_antonym (lemma, target) VALUES (?, ?)",
  );

  let lemma = "";
  let pos = "";
  let synset = "";

  db.exec("BEGIN");
  try {
    for await (const line of lines) {
      const lemmaMatch = LEMMA.exec(line);
      if (lemmaMatch) {
        lemma = unescapeXml(lemmaMatch[1]).toLowerCase();
        pos = lemmaMatch[2];
        continue;
      }
      if (SENSE.test(line) && lemma) {
        const id = SENSE_ID.exec(line);
        const synsetRef = SENSE_SYNSET.exec(line);
        if (id && synsetRef) addSense.run(id[1], lemma, synsetRef[1], pos);
        continue;
      }
      const antonymMatch = ANTONYM.exec(line);
      if (antonymMatch && lemma) {
        addAntonym.run(lemma, antonymMatch[1]);
        continue;
      }
      const synsetMatch = SYNSET.exec(line);
      if (synsetMatch) {
        synset = synsetMatch[1];
        continue;
      }
      const definitionMatch = DEFINITION.exec(line);
      // INSERT OR IGNORE keeps the first Definition per synset; later ones are alternate wordings
      if (definitionMatch && synset) {
        addDefinition.run(synset, unescapeXml(definitionMatch[1]).trim());
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Walks a lemma-ordered query and yields one row per lemma, holding only the current group. */
function* grouped(
  rows: Iterable<{ lemma: string; value: string }>,
): Generator<[string, string[]]> {
  let current = "";
  let values: string[] = [];
  for (const { lemma, value } of rows) {
    if (lemma !== current) {
      if (current && values.length) yield [current, values];
      current = lemma;
      values = [];
    }
    if (value && !values.includes(value)) values.push(value);
  }
  if (current && values.length) yield [current, values];
}

/** Resolves the staged rows into `entries` and drops the staging tables. */
export async function buildFromStaging(
  db: DatabaseSync,
): Promise<{ definitions: number; antonyms: number; synonyms: number }> {
  const definitionRows = db
    .prepare(
      `SELECT s.lemma AS lemma, s.pos || ? || d.text AS value
         FROM stage_sense s JOIN stage_definition d ON d.synset = s.synset
        ORDER BY s.lemma`,
    )
    .iterate(DEFINITION_SEPARATOR) as Iterable<{
    lemma: string;
    value: string;
  }>;
  const definitions = await insertEntries(
    db,
    "def",
    "wordnet",
    grouped(definitionRows),
  );

  // words sharing a synset are genuine synonyms — this is what ranks above Moby
  const synonymRows = db
    .prepare(
      `SELECT a.lemma AS lemma, b.lemma AS value
         FROM stage_sense a JOIN stage_sense b ON b.synset = a.synset
        WHERE b.lemma <> a.lemma
        ORDER BY a.lemma`,
    )
    .iterate() as Iterable<{ lemma: string; value: string }>;
  const synonyms = await insertEntries(
    db,
    "syn",
    "wordnet",
    grouped(synonymRows),
  );

  const antonymRows = db
    .prepare(
      `SELECT a.lemma AS lemma, s.lemma AS value
         FROM stage_antonym a JOIN stage_sense s ON s.id = a.target
        WHERE s.lemma <> a.lemma
        ORDER BY a.lemma`,
    )
    .iterate() as Iterable<{ lemma: string; value: string }>;
  const antonyms = await insertEntries(
    db,
    "ant",
    "wordnet",
    grouped(antonymRows),
  );

  db.exec(DROP_STAGING);
  // staging leaves ~25MB of free pages behind; VACUUM hands them back to the disk
  db.exec("VACUUM");
  return { definitions, antonyms, synonyms };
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
): Promise<{ definitions: number; antonyms: number; synonyms: number }> {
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

  await stageOewn(db, lines);
  const counts = await buildFromStaging(db);

  setMeta(db, "oewn:source", OEWN_URL);
  setMeta(db, "oewn:downloaded", new Date().toISOString());
  setMeta(db, "def:entries", String(counts.definitions));
  setMeta(db, "ant:entries", String(counts.antonyms));
  setMeta(db, "wordnet:entries", String(counts.synonyms));
  return counts;
}
