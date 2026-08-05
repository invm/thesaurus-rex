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

/** Collapsed section size: focused commands can afford more rows than the combined view. */
const collapsedLimit = (kinds: Kind[]) => (kinds.length > 1 ? 5 : 25);

/** One view behind every command (#11) — the focused ones just narrow `kinds`. */
export default function LookupView({ kinds }: { kinds: Kind[] }) {
  const dir = environment.supportPath;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(EMPTY);
  const [expanded, setExpanded] = useState<Kind[]>([]);
  // re-read every render: Manage Dictionaries may have installed or deleted them meanwhile
  const hasData = hasOfflineData(dir);

  useEffect(() => setExpanded([]), [query]);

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

  const limit = collapsedLimit(kinds);

  // Moby alone answers "run" with 1,061 words, which buried every other section (#11)
  const section = (
    kind: Kind,
    title: string,
    entries: (Entry & { pos?: string })[],
  ) => {
    if (entries.length === 0) return null;
    const isExpanded = expanded.includes(kind);
    const shown = isExpanded ? entries : entries.slice(0, limit);
    const hidden = entries.length - shown.length;
    return (
      <List.Section title={title} subtitle={`${entries.length}`}>
        {shown.map((entry, position) => (
          <List.Item
            key={`${kind}-${position}-${entry.value}`}
            title={entry.value}
            accessories={[
              ...(entry.pos
                ? [{ tag: POS_NAMES[entry.pos] ?? entry.pos }]
                : []),
              { text: SOURCES[entry.source] },
            ]}
            actions={actions(entry.value)}
          />
        ))}
        {hidden > 0 && (
          <List.Item
            key={`${kind}-more`}
            icon={Icon.Ellipsis}
            title={`Show ${hidden} more`}
            actions={
              <ActionPanel>
                <Action
                  title={`Show ${hidden} More`}
                  icon={Icon.Ellipsis}
                  onAction={() => setExpanded([...expanded, kind])}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    );
  };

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

      {/* definitions first: knowing what the word means comes before alternatives */}
      {section("definitions", "Definitions", results.definitions)}
      {section("synonyms", "Synonyms", results.synonyms)}
      {section("antonyms", "Antonyms", results.antonyms)}
    </List>
  );
}
