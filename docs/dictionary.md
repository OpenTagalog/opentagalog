# Dictionary

The dictionary page (`/dictionary/`) lets readers organise the same entries four ways: by **topic**, by **lesson or episode**, **Tagalog A to Z** (ng after n, as in the Abakada) and **English A to Z**. It also has search, filters for words, phrases and verbs, an "only words from lessons" filter, and a shareable address that remembers the view.

## Single source of truth

- `content/dictionary/entries.yaml` is the written dictionary. Edit this file to add, correct or recategorise entries.
- Vocabulary in lessons and key phrases in episodes are merged in at build time. Where a lesson word matches a dictionary entry (same Tagalog), the entry links to the lesson and gains its pronunciation and IPA. Words taught in lessons that are not in the YAML appear under the topic "From the course".

## Entry fields

| Field | Meaning |
|-------|---------|
| `id` | Unique id |
| `tagalog`, `english` | Headword and meaning |
| `kind` | `word`, `phrase` or `verb` |
| `topics` | One or more topics (the "by topic" groups) |
| `forms` | For verbs: `past`, `present`, `future` as written by the owner |
| `check` | A known doubt to resolve. Shows a "to verify" marker with the reason |
| `sensitive` | Hidden unless the reader ticks the box for crude or very explicit anatomy words |
| `source` | `owner-notes` or `course` |
| `review` | `draft` until a native or fluent speaker has checked it |

`npm run validate` checks ids, required fields and duplicate headword and meaning pairs.

## Origin

Imported on 2026-12-09 from the owner's own word list (`Words.odt`, written by the owner), converted into YAML and organised by the owner's original categories. `phrases.odt` is a subset of the same content and was not imported separately.

Not imported: the "Basic rules" paragraph on verb tenses. It is a simplification and belongs in a grammar lesson that a native speaker reviews.

## To verify

Eleven entries carry a `check` note where the meaning or spelling looks doubtful, for example `Mas | less`, `Apdo | Liver` and `Pantog | Gallbladder`. They were left exactly as written and flagged, not silently corrected. A native speaker should resolve them.
