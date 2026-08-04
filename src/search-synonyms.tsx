import {
  Action,
  ActionPanel,
  Icon,
  List,
  environment,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { fetchSynonyms, Synonym } from "./datamuse";
import { downloadMoby, isDownloaded, offlineSynonyms } from "./moby";

export default function SearchSynonyms() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Synonym[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [isOffline, setOffline] = useState(false);
  const dir = environment.supportPath;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await fetchSynonyms(query, controller.signal));
        setOffline(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (await isDownloaded(dir)) {
          setResults(await offlineSynonyms(query, dir));
          setOffline(true);
        } else {
          await showToast({
            style: Toast.Style.Failure,
            title: "Lookup failed",
            message: `${error} — download the offline thesaurus to search without a connection`,
          });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300); // ponytail: debounce, keeps Datamuse to one call per pause

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function download() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Downloading offline thesaurus…",
    });
    try {
      await downloadMoby(dir);
      toast.style = Toast.Style.Success;
      toast.title = "Offline thesaurus ready";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Download failed";
      toast.message = String(error);
    }
  }

  const actions = (word?: string) => (
    <ActionPanel>
      {word && <Action.Paste content={word} />}
      {word && <Action.CopyToClipboard content={word} />}
      <Action
        title="Download Offline Thesaurus"
        icon={Icon.Download}
        onAction={download}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={
        isOffline ? "Search synonyms (offline)…" : "Search synonyms…"
      }
      throttle={false}
    >
      <List.EmptyView
        title={
          query.trim() ? "No synonyms found" : "Type a word to find synonyms"
        }
        icon={Icon.MagnifyingGlass}
        actions={actions()}
      />
      {results.map((synonym) => (
        <List.Item
          key={synonym.word}
          title={synonym.word}
          accessories={
            isOffline
              ? [{ icon: Icon.HardDrive, tooltip: "Offline" }]
              : undefined
          }
          actions={actions(synonym.word)}
        />
      ))}
    </List>
  );
}
