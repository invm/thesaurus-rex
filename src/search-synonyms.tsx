import {
  Action,
  ActionPanel,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { fetchSynonyms, Synonym } from "./datamuse";

export default function SearchSynonyms() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Synonym[]>([]);
  const [isLoading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await fetchSynonyms(query, controller.signal));
      } catch (error) {
        if (controller.signal.aborted) return;
        await showToast({
          style: Toast.Style.Failure,
          title: "Lookup failed",
          message: String(error),
        });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300); // ponytail: debounce, keeps Datamuse to one call per pause

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search synonyms…"
      throttle={false}
    >
      <List.EmptyView
        title={
          query.trim() ? "No synonyms found" : "Type a word to find synonyms"
        }
        icon={Icon.MagnifyingGlass}
      />
      {results.map((synonym) => (
        <List.Item
          key={synonym.word}
          title={synonym.word}
          actions={
            <ActionPanel>
              <Action.Paste content={synonym.word} />
              <Action.CopyToClipboard content={synonym.word} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
