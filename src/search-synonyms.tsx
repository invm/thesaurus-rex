import { List } from "@raycast/api";

// ponytail: scaffold stub — Datamuse lookup lands in the build phase
export default function SearchSynonyms() {
  return (
    <List searchBarPlaceholder="Search synonyms…">
      <List.EmptyView title="Type a word to find synonyms" />
    </List>
  );
}
