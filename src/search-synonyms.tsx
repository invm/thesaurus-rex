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
  MOBY_BYTES,
  offlineStatus,
  offlineSynonyms,
  removeOfflineData,
} from "./offline";

type Source = "offline" | "datamuse";

export default function SearchSynonyms() {
  const dir = environment.supportPath;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Synonym[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [hasData, setHasData] = useState(() => hasOfflineData(dir));
  const [source, setSource] = useState<Source>("datamuse");
  // one-way escape hatch (#7): asking Datamuse for a word sticks until the query changes
  const [escaped, setEscaped] = useState(false);

  const offlineFirst = hasData && !escaped;

  useEffect(() => setEscaped(false), [query]);

  useEffect(() => {
    if (!offlineFirst) return;
    setResults(offlineSynonyms(query, dir));
    setSource("offline");
    setLoading(false);
  }, [query, offlineFirst]);

  useEffect(() => {
    if (offlineFirst) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await fetchSynonyms(query, controller.signal));
        setSource("datamuse");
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
      title: "Downloading offline thesaurus",
      message: `0 of ${mb(MOBY_BYTES)} MB`,
    });
    try {
      const count = await downloadDatasets(dir, (bytes) => {
        toast.message = `${mb(bytes)} of ${mb(MOBY_BYTES)} MB`;
      });
      toast.style = Toast.Style.Success;
      toast.title = "Offline thesaurus ready";
      toast.message = `${count.toLocaleString()} words — searches now work without a connection`;
      setHasData(true);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Download failed";
      toast.message = `${error} — nothing was changed, searches still use Datamuse`;
    }
  }, [dir]);

  const remove = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Delete offline thesaurus?",
      message:
        "Frees about 60 MB. Searches will need a connection until you download it again.",
      icon: Icon.Trash,
    });
    if (!confirmed) return;
    await removeOfflineData(dir);
    setHasData(false);
    await showToast({ title: "Offline thesaurus deleted" });
  }, [dir]);

  const actions = (word?: string) => (
    <ActionPanel>
      {word && <Action.Paste content={word} />}
      {word && <Action.CopyToClipboard content={word} />}
      {!hasData && (
        <Action
          // size lives in the empty-view copy and the progress toast, not here —
          // the lint rule can't check title case through a template literal
          title="Download Offline Thesaurus"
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
            title="Delete Offline Thesaurus"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={remove}
          />
        </>
      )}
    </ActionPanel>
  );

  const status = hasData ? offlineStatus(dir) : undefined;

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={
        offlineFirst ? "Search synonyms offline…" : "Search synonyms…"
      }
      throttle={false}
    >
      {results.length === 0 && (
        <List.EmptyView
          icon={hasData ? Icon.MagnifyingGlass : Icon.Download}
          title={emptyTitle(query, hasData)}
          description={emptyDescription(query, hasData)}
          actions={actions()}
        />
      )}
      <List.Section
        title="Synonyms"
        subtitle={
          source === "offline"
            ? `Moby Thesaurus II · offline${status ? ` · ${status.entries.toLocaleString()} words` : ""}`
            : "Datamuse"
        }
      >
        {results.map((synonym) => (
          <List.Item
            key={synonym.word}
            title={synonym.word}
            actions={actions(synonym.word)}
          />
        ))}
      </List.Section>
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
      ? "Type a word to find synonyms"
      : "Works right now — offline is optional";
  return "No synonyms found";
}

function emptyDescription(query: string, hasData: boolean): string | undefined {
  if (hasData) return undefined;
  return query.trim()
    ? "Searches use the Datamuse API and need a connection. Press ⌘K to download the offline thesaurus."
    : `Synonyms come from the Datamuse API over the network. Want them without a connection? Press ⌘K and download the offline thesaurus — a one-time ${mb(MOBY_BYTES)} MB download that takes about 60 MB on this Mac and can be deleted any time. Nothing is downloaded until you ask.`;
}
