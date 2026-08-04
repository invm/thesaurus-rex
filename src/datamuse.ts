export type Synonym = { word: string; score: number };

const ENDPOINT = "https://api.datamuse.com/words";

export function parseSynonyms(json: unknown): Synonym[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((item): item is Synonym => typeof item?.word === "string")
    .map(({ word, score }) => ({
      word,
      score: typeof score === "number" ? score : 0,
    }));
}

export async function fetchSynonyms(
  word: string,
  signal?: AbortSignal,
): Promise<Synonym[]> {
  const query = word.trim();
  if (!query) return [];
  const url = `${ENDPOINT}?rel_syn=${encodeURIComponent(query)}&max=50`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Datamuse responded ${response.status}`);
  return parseSynonyms(await response.json());
}
