# Thesaurus Rex

Raycast extension: look up synonyms, antonyms and definitions for any word, copy or paste one into the frontmost app.

Out of the box it queries the [Datamuse API](https://www.datamuse.com/api/) over the network. Offline data is optional and downloaded only when you ask for it.

## Offline mode

Run **Download Offline Data** from the action panel (⌘K) while you have a connection. It fetches two public datasets and transforms them into a local SQLite database in the extension's support directory:

| Dataset | Supplies | Download |
| --- | --- | --- |
| [Moby Thesaurus II](https://www.gutenberg.org/ebooks/3202) (public domain) | synonyms | 24.9 MB |
| [Open English WordNet 2024](https://en-word.net/) (CC BY 4.0) | antonyms, definitions | 12.9 MB |

About 80 MB on disk once built, deletable at any time from the same action panel. Nothing is downloaded until you ask.

Once the data is present the extension is **offline-first**: lookups hit the local database and never touch the network. A pinned *Search Datamuse for "…"* row is the escape hatch when the local answer isn't good enough.

## Attribution

Moby Thesaurus II is public domain. Open English WordNet is © the Open English WordNet contributors, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Datamuse results come from the [Datamuse API](https://www.datamuse.com/api/).
