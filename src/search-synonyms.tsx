import { Action, ActionPanel, Icon, List, environment } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  hasOfflineData,
  offlineAntonyms,
  offlineDefinitions,
  offlineStatus,
  offlineSynonyms,
  TOTAL_BYTES,
} from "./offline";

type Results = {
  synonyms: string[];
  antonyms: string[];
  definitions: { pos: string; text: string }[];
};

const EMPTY: Results = { synonyms: [], antonyms: [], definitions: [] };

const POS_NAMES: Record<string, string> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  s: "adjective",
  r: "adverb",
};

export default function SearchSynonyms() {
  const dir = environment.supportPath;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(EMPTY);
  // re-read on every render: Manage Dictionaries may have installed or deleted them
  // since this view opened
  const hasData = hasOfflineData(dir);

  // Everything is local, so lookups are synchronous — no debounce, no abort, no network.
  useEffect(() => {
    if (!hasData) return;
    setResults({
      synonyms: offlineSynonyms(query, dir),
      antonyms: offlineAntonyms(query, dir),
      definitions: offlineDefinitions(query, dir),
    });
  }, [query, hasData]);

  const actions = (word?: string) => (
    <ActionPanel>
      {word && <Action.Paste content={word} />}
      {word && <Action.CopyToClipboard content={word} />}
      <Action.Open
        title="Manage Dictionaries"
        icon={Icon.Gear}
        target="raycast://extensions/invm/thesaurus-rex/manage-dictionaries"
      />
    </ActionPanel>
  );

  const status = hasData ? offlineStatus(dir) : undefined;
  const empty =
    results.synonyms.length +
      results.antonyms.length +
      results.definitions.length ===
    0;

  return (
    <List onSearchTextChange={setQuery} searchBarPlaceholder="Search any word…">
      {empty && (
        <List.EmptyView
          icon={hasData ? Icon.MagnifyingGlass : Icon.Download}
          title={emptyTitle(query, hasData)}
          description={emptyDescription(query, hasData)}
          actions={actions()}
        />
      )}

      {results.synonyms.length > 0 && (
        <List.Section
          title="Synonyms"
          subtitle={`Moby Thesaurus II${status ? ` · ${status.entries.toLocaleString()} words` : ""}`}
        >
          {results.synonyms.map((word) => (
            <List.Item key={word} title={word} actions={actions(word)} />
          ))}
        </List.Section>
      )}

      {results.antonyms.length > 0 && (
        <List.Section
          title="Antonyms"
          subtitle="Open English WordNet · CC BY 4.0"
        >
          {results.antonyms.map((word) => (
            <List.Item key={word} title={word} actions={actions(word)} />
          ))}
        </List.Section>
      )}

      {results.definitions.length > 0 && (
        <List.Section
          title="Definitions"
          subtitle="Open English WordNet · CC BY 4.0"
        >
          {results.definitions.map(({ pos, text }, position) => (
            <List.Item
              key={`${position}-${text}`}
              title={text}
              accessories={[{ tag: POS_NAMES[pos] ?? pos }]}
              actions={actions(text)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);

function emptyTitle(query: string, hasData: boolean): string {
  if (!hasData) return "One download and you're set";
  return query.trim() ? "Nothing found" : "Type a word to look it up";
}

function emptyDescription(query: string, hasData: boolean): string | undefined {
  if (!hasData)
    return `Everything runs on this Mac, so the dictionaries have to come here first.\n\nRun Manage Dictionaries to download ${mb(TOTAL_BYTES)} MB, deletable any time.`;
  return query.trim() ? "No entry for this word." : undefined;
}
