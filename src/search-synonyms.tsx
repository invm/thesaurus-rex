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
import { fetchSynonyms, Synonym } from "./datamuse";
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
  synonyms: Synonym[];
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
  const [isLoading, setLoading] = useState(false);
  const [hasData, setHasData] = useState(() => hasOfflineData(dir));
  // one-way escape hatch (#7): asking Datamuse sticks until the query changes
  const [escaped, setEscaped] = useState(false);

  const offlineFirst = hasData && !escaped;

  useEffect(() => setEscaped(false), [query]);

  useEffect(() => {
    if (!offlineFirst) return;
    setResults({
      synonyms: offlineSynonyms(query, dir),
      antonyms: offlineAntonyms(query, dir),
      definitions: offlineDefinitions(query, dir),
    });
    setLoading(false);
  }, [query, offlineFirst]);

  useEffect(() => {
    if (offlineFirst) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        setResults({
          ...EMPTY,
          synonyms: await fetchSynonyms(query, controller.signal),
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        await showToast({
          style: Toast.Style.Failure,
          title: "Lookup failed",
          message: hasData
            ? String(error)
            : `${error} — offline data works without a connection`,
        });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300); // ponytail: debounce, keeps Datamuse to one call per pause

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, offlineFirst]);

  const download = useCallback(async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Downloading offline data",
      message: `0 of ${mb(TOTAL_BYTES)} MB`,
    });
    try {
      const counts = await downloadDatasets(dir, (bytes) => {
        toast.message = `${mb(bytes)} of ${mb(TOTAL_BYTES)} MB`;
      });
      toast.style = Toast.Style.Success;
      toast.title = "Offline data ready";
      toast.message = `${counts.synonyms.toLocaleString()} synonym entries, ${counts.definitions.toLocaleString()} defined words — no connection needed`;
      setHasData(true);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Download failed";
      toast.message = `${error} — nothing was changed, searches still use Datamuse`;
    }
  }, [dir]);

  const remove = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Delete offline data?",
      message:
        "Frees about 80 MB. Searches will need a connection until you download it again.",
      icon: Icon.Trash,
    });
    if (!confirmed) return;
    await removeOfflineData(dir);
    setHasData(false);
    setResults(EMPTY);
    await showToast({ title: "Offline data deleted" });
  }, [dir]);

  const actions = (word?: string) => (
    <ActionPanel>
      {word && <Action.Paste content={word} />}
      {word && <Action.CopyToClipboard content={word} />}
      {!hasData && (
        // size lives in the empty-view copy and the progress toast — the lint rule
        // can't check title case through a template literal
        <Action
          title="Download Offline Data"
          icon={Icon.Download}
          onAction={download}
        />
      )}
      {hasData && (
        <>
          <Action
            title="Search Datamuse for This Word"
            icon={Icon.Globe}
            onAction={() => setEscaped(true)}
          />
          <Action
            title="Delete Offline Data"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={remove}
          />
        </>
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
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={
        offlineFirst ? "Search offline…" : "Search synonyms…"
      }
      throttle={false}
    >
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
          subtitle={
            offlineFirst
              ? `Moby Thesaurus II · offline${status ? ` · ${status.entries.toLocaleString()} words` : ""}`
              : "Datamuse"
          }
        >
          {results.synonyms.map((synonym) => (
            <List.Item
              key={synonym.word}
              title={synonym.word}
              actions={actions(synonym.word)}
            />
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

      {offlineFirst && query.trim() && (
        <List.Section title="Not what you wanted?">
          <List.Item
            icon={Icon.Globe}
            title={`Search Datamuse for "${query.trim()}"`}
            subtitle="Needs a connection"
            actions={actions()}
          />
        </List.Section>
      )}
    </List>
  );
}

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);

function emptyTitle(query: string, hasData: boolean): string {
  if (!query.trim())
    return hasData
      ? "Type a word to look it up"
      : "Works right now — offline is optional";
  return "Nothing found";
}

function emptyDescription(query: string, hasData: boolean): string | undefined {
  if (hasData) return undefined;
  return query.trim()
    ? "Searches use the Datamuse API and need a connection. Press ⌘K to download the offline data."
    : `Synonyms come from the Datamuse API over the network. Want synonyms, antonyms and definitions without a connection? Press ⌘K to download the offline data — a one-time ${mb(TOTAL_BYTES)} MB download that takes about 80 MB on this Mac and can be deleted any time. Nothing is downloaded until you ask.`;
}
