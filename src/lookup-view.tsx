import { Action, ActionPanel, Icon, List, environment } from "@raycast/api";
import { useEffect, useState } from "react";
import type { Entry } from "./offline";
import {
  hasOfflineData,
  offlineAntonyms,
  offlineDefinitions,
  offlineSynonyms,
  SOURCES,
  TOTAL_BYTES,
} from "./offline";

export type Kind = "synonyms" | "antonyms" | "definitions";

type Results = {
  synonyms: Entry[];
  antonyms: Entry[];
  definitions: (Entry & { pos: string })[];
};

const EMPTY: Results = { synonyms: [], antonyms: [], definitions: [] };

const POS_NAMES: Record<string, string> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  s: "adjective",
  r: "adverb",
};

/** One view behind every command (#11) — the focused ones just narrow `kinds`. */
export default function LookupView({ kinds }: { kinds: Kind[] }) {
  const dir = environment.supportPath;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(EMPTY);
  // re-read every render: Manage Dictionaries may have installed or deleted them meanwhile
  const hasData = hasOfflineData(dir);

  useEffect(() => {
    if (!hasData) return;
    setResults({
      synonyms: kinds.includes("synonyms") ? offlineSynonyms(query, dir) : [],
      antonyms: kinds.includes("antonyms") ? offlineAntonyms(query, dir) : [],
      definitions: kinds.includes("definitions")
        ? offlineDefinitions(query, dir)
        : [],
    });
  }, [query, hasData]);

  const actions = (word: string) => (
    <ActionPanel>
      <Action.Paste content={word} />
      <Action.CopyToClipboard content={word} />
    </ActionPanel>
  );

  const empty =
    results.synonyms.length +
      results.antonyms.length +
      results.definitions.length ===
    0;

  return (
    <List
      onSearchTextChange={setQuery}
      searchBarPlaceholder={`Search ${kinds.join(", ")}…`}
    >
      {empty && (
        <List.EmptyView
          icon={hasData ? Icon.MagnifyingGlass : Icon.Download}
          title={
            !hasData
              ? "One download and you're set"
              : query.trim()
                ? "Nothing found"
                : "Type a word to look it up"
          }
          description={
            !hasData
              ? `Everything runs on this Mac, so the dictionaries have to come here first.\n\nRun Manage Dictionaries to download ${(TOTAL_BYTES / 1_000_000).toFixed(1)} MB, deletable any time.`
              : undefined
          }
        />
      )}

      {results.synonyms.length > 0 && (
        <List.Section title="Synonyms">
          {results.synonyms.map((entry) => (
            <List.Item
              key={`${entry.source}-${entry.value}`}
              title={entry.value}
              accessories={[{ text: SOURCES[entry.source] }]}
              actions={actions(entry.value)}
            />
          ))}
        </List.Section>
      )}

      {results.antonyms.length > 0 && (
        <List.Section title="Antonyms">
          {results.antonyms.map((entry) => (
            <List.Item
              key={`${entry.source}-${entry.value}`}
              title={entry.value}
              accessories={[{ text: SOURCES[entry.source] }]}
              actions={actions(entry.value)}
            />
          ))}
        </List.Section>
      )}

      {results.definitions.length > 0 && (
        <List.Section title="Definitions">
          {results.definitions.map((entry, position) => (
            <List.Item
              key={`${position}-${entry.value}`}
              title={entry.value}
              accessories={[
                { tag: POS_NAMES[entry.pos] ?? entry.pos },
                { text: SOURCES[entry.source] },
              ]}
              actions={actions(entry.value)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
