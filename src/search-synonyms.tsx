import {
  Action,
  ActionPanel,
  Icon,
  List,
  confirmAlert,
  environment,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  downloadDatasets,
  hasOfflineData,
  offlineAntonyms,
  offlineDefinitions,
  offlineStatus,
  offlineSynonyms,
  removeOfflineData,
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
  const [hasData, setHasData] = useState(() => hasOfflineData(dir));
  const [isDownloading, setDownloading] = useState(false);

  // Everything is local, so lookups are synchronous — no debounce, no abort, no network.
  useEffect(() => {
    if (!hasData) return;
    setResults({
      synonyms: offlineSynonyms(query, dir),
      antonyms: offlineAntonyms(query, dir),
      definitions: offlineDefinitions(query, dir),
    });
  }, [query, hasData]);

  const download = useCallback(async () => {
    setDownloading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Downloading word data",
      message: `0 of ${mb(TOTAL_BYTES)} MB`,
    });
    try {
      const counts = await downloadDatasets(dir, (bytes) => {
        toast.message = `${mb(bytes)} of ${mb(TOTAL_BYTES)} MB`;
      });
      toast.style = Toast.Style.Success;
      toast.title = "Ready";
      toast.message = `${counts.synonyms.toLocaleString()} words with synonyms, ${counts.definitions.toLocaleString()} defined`;
      setHasData(true);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Download failed";
      toast.message = String(error);
    } finally {
      setDownloading(false);
    }
  }, [dir]);

  const remove = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Delete word data?",
      message:
        "Frees about 80 MB. The extension can't look anything up until you download it again.",
      icon: Icon.Trash,
    });
    if (!confirmed) return;
    await removeOfflineData(dir);
    setHasData(false);
    setResults(EMPTY);
    await showToast({ title: "Word data deleted" });
  }, [dir]);

  const actions = (word?: string) => (
    <ActionPanel>
      {word && <Action.Paste content={word} />}
      {word && <Action.CopyToClipboard content={word} />}
      {!hasData && (
        <Action
          title="Download Word Data"
          icon={Icon.Download}
          onAction={download}
        />
      )}
      {hasData && (
        <Action
          title="Delete Word Data"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={remove}
        />
      )}
    </ActionPanel>
  );

  const status = hasData ? offlineStatus(dir) : undefined;
  const empty =
    results.synonyms.length +
      results.antonyms.length +
      results.definitions.length ===
    0;

  return (
    <List
      isLoading={isDownloading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search any word…"
    >
      {empty && (
        <List.EmptyView
          icon={hasData ? Icon.MagnifyingGlass : Icon.Download}
          title={emptyTitle(query, hasData)}
          description={emptyDescription(query, hasData, isDownloading)}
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

function emptyDescription(
  query: string,
  hasData: boolean,
  isDownloading: boolean,
): string | undefined {
  if (isDownloading) return "Downloading — this takes about a minute.";
  if (!hasData)
    return `Everything runs on this Mac, so the words have to come here first.\n\nPress ⌘K to download ${mb(TOTAL_BYTES)} MB, deletable any time.`;
  return query.trim() ? "No entry for this word." : undefined;
}
