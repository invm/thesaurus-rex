# Thesaurus Rex

Raycast extension: look up synonyms for any word, copy or paste one into the frontmost app.

Synonym data comes from the [Datamuse API](https://www.datamuse.com/api/), with an optional on-demand offline fallback based on the public-domain Moby Thesaurus II.

## Offline mode

Run **Download Offline Thesaurus** from the action panel (⌘K) while you still have a connection. It streams the 24MB Moby Thesaurus II from Project Gutenberg into the extension's support directory.

After that, any lookup that fails to reach Datamuse falls back to the local copy — results are marked with a disk icon and the search bar reads "offline". Without the download, a failed lookup just reports the error.
