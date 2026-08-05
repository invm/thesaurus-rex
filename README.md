# Thesaurus Rex

Raycast extension: look up synonyms, antonyms and definitions for any word, copy or paste one into the frontmost app.

Fully offline. Nothing is sent anywhere — the dictionaries are downloaded once, on request, and every lookup after that runs on your Mac.

## First run

Run **Download Dictionaries** from the action panel (⌘K). It fetches two public datasets and transforms them into a local SQLite database in the extension's support directory:

| Dataset | Supplies | Download |
| --- | --- | --- |
| [Moby Thesaurus II](https://www.gutenberg.org/ebooks/3202) (public domain) | synonyms | 24.9 MB |
| [Open English WordNet 2024](https://en-word.net/) (CC BY 4.0) | antonyms, definitions | 12.9 MB |

About 80 MB on disk once built, deletable at any time from the same action panel. Until it is downloaded the extension has nothing to look words up in.

## Attribution

Moby Thesaurus II is public domain. Open English WordNet is © the Open English WordNet contributors, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
