# RFC 0003: History

## Summary

This RFC defines the history of a draft (RFC 0002), main included: a list
of entries, each a group of edits to the root's documents, and the ability
to check out a draft as it was at an entry. Each draft stores its history in
two documents, a journal and a history groups document. A helper function,
`watchHistory`, reads the entries, and the RFC 0002 helpers that read the
root's documents accept a point.

## Motivation

Automerge records the history of each document separately. A root reaches
many documents, and people think of its history as one sequence: "this
morning I edited the introduction and two figures". To show that history,
and to go back to a point in it, the system needs:

- A version of the whole root at a point in time: each of its documents at
  the heads it had then.
- Edits grouped into entries that match how people work, across documents.
- A history for each draft that includes the history of the draft it was
  drafted from, up to when it was created, so that two versions share the
  entries from before they diverged.

Reading the history from the documents' own changes is possible but
approximate. Changes are placed by their authors' clocks, and edits made at
the same time in different documents can't be lined up exactly. A journal
records the exact heads of every document at each edit.

## Terms

| Term | Meaning |
|---|---|
| journal | A document with one change per edit. Each change records the heads of the documents that the edit touched. |
| record | One change in a journal. A record's hash names a version of the whole root. |
| history group | Consecutive records by one actor, with no gap longer than ten minutes. |
| history entry | What `watchHistory` returns: history groups from one or more actors, merged where they are no more than ten minutes apart. |
| point | A history entry, named by its `id`. Checking out a draft at a point reads every document as it was at that entry. |
| current version | A draft without a point: what it reads now. Named by `null` wherever a point is named. |

## Interface

### Stored documents

Each draft's journal is linked from the draft (`DraftDoc.history`). Merge
drafts have no journal.

```ts
type HistoryRefs = { journal: AutomergeUrl; groups: AutomergeUrl }

type JournalDoc = {
  "@patchwork": { type: "journal" }
  // Each document's heads, as of the latest record that touched it.
  documents: Record<AutomergeUrl, { heads: Record<string, true> }>
  // The contact behind each actor that wrote a record.
  authors: Record<string, AutomergeUrl>
}

// Each record's change message, as JSON.
type JournalMessage = {
  draft: AutomergeUrl             // where the edit was made
  mergeDraft?: AutomergeUrl       // set on the record written when a merge draft is accepted
}

type HistoryGroupsDoc = {
  "@patchwork": { type: "history-groups" }
  groups: Record<string, HistoryGroup>   // keyed `${actor}:${first}`
}

type HistoryGroup = {
  actor: string
  author?: AutomergeUrl           // the actor's contact, when known
  draft: AutomergeUrl             // where its edits were made
  start: number                   // Unix seconds, of its first record
  end: number                     // Unix seconds, of its latest record
  first: string                   // the hash of its first record
  last: string                    // the hash of its latest record
  documents: Record<AutomergeUrl, true>
  changes: number
}
```

Heads are stored as sets (`Record<string, true>`), so records written at the
same time by different actors merge into a version that contains both.

### Helper functions

History adds no selectors. The drafts package adds one helper function,
which takes a draft repo like the helpers in RFC 0002:

```ts
function watchHistory(
  repo: Repo,
  draft: DraftRef,
  onChange: (entries: HistoryEntry[]) => void,   // newest first
): () => void
```

These helpers from RFC 0002 accept a point:

| Helper | With `at` |
|---|---|
| `checkout(repo, draft, at)` | Checks out `draft` at the point. |
| `watchDraftDocuments(repo, draft, at, onChange)` | Lists the root's documents at the point. |
| `repoForDraft(repo, draft, at)` | Reads `draft` at the point. Its handles are read-only. |

The draft provider's `at` attribute sets the point it starts at, and
`DraftContext.at` reports the point that's checked out.

```ts
type HistoryEntry = {
  id: string                      // the hash of its newest record or change: the point's name
  draft: DraftRef                 // where its edits were made
  start: number                   // Unix seconds, of its first edit
  time: number                    // Unix seconds, of its latest edit
  actors: string[]                // contact URLs, or actor IDs where unknown; the latest first
  documents: AutomergeUrl[]       // the documents it changed
}
```

## Behavior

### Recording

The draft repo writes a record for each edit made through it, in whichever
realm it runs. That includes a repo from `repoForDraft`, which records in
its own draft's journal.

- It watches the documents its draft writes to: its own version of each
  document (RFC 0002).
- A change to one of them by the repo's actor, which touches more
  than the `@patchwork` key, becomes one record. The record stores the
  document's new heads in `documents`, is timestamped with the edit's time, and
  has `{ draft }` as its message.
- Edits that sync in from other clients write nothing. Those clients write
  their own records. Opening or reading a document writes nothing.
- Nothing is recorded by a repo at a point, which is read-only, or by a
  repo on a merge draft. A merge draft's edits are recorded when it's
  accepted.
- Each record extends the actor's latest history group, or starts a new one
  after a gap of more than ten minutes. An actor only writes its own groups,
  so two clients never write the same group.

### Journals of drafts and merge drafts

- **Journal per draft.** Every draft has a journal from when it's created. A
  new draft's journal and groups are copies of those of the draft it's
  drafted from, so two drafts share their records up to where they diverged.
  Main's start empty, when the provider creates main (RFC 0002).
- **Accepting a merge draft.** `acceptMergeDraft` merges the source's
  journal and groups into the target's. It then writes one record with every
  document's merged heads, with `mergeDraft` set in the message. Merging makes no edit of
  its own for the recorder to see, so this record is what marks it.

### Reading the history

`watchHistory(repo, draft, onChange)` calls `onChange` with the draft's
entries, newest first, and again when they change. It works for any draft,
not only the checked-out one.

1. History groups from the draft's groups document are combined into
   entries. Groups from different actors that are no more than ten minutes
   apart become one entry, named by the newest record.
2. For the time before the journal began, entries are derived from the
   Automerge changes to the draft's own version of each document, grouped
   the same way, followed by the entries of the draft it was drafted from,
   from before it was created. Main's own versions are the documents
   themselves and it wasn't drafted from anything, so its entries are every
   change to the root's documents. A merge draft has no entries.

Because a draft's journal starts as a copy of the one it was drafted from,
two drafts list the same entries, with the same IDs, up to where they
diverged.

### Checking out a point

A draft checked out at a point reads each document as it was then, and is
read-only. Nothing is copied or written.

- If the point is a journal record, each document is read at exactly the
  heads the journal held at that record.
- Otherwise, each document is read with every change made no later than the
  point's time, within the version the draft reads that document at. Change
  times come from their authors' clocks, so this is approximate for
  documents edited at the same time.
- A document created after the point reads as it was when it was created.
- `checkout` returns `false` for a merge draft with a point, and for a
  point that isn't in the draft's history.

## Alternatives considered

**Derive the history only from documents' changes.** This needs no stored
documents, and is still used for the time before a journal begins. It
places changes by their authors' clocks, so it can't name an exact version
of the whole root, and it has to read every change of every document to group
them.

**One shared journal per root.** Drafts would have to filter it, and a draft
that is never merged would leave records in main's history. A journal per
draft, copied from the one it was drafted from, gives each draft its own
history and still shares the common part.

**Group entries when they are read, not when they are written.** Grouping
on write keeps reading cheap: `watchHistory` reads a small groups document,
not every record. Groups from different actors are still merged on read,
because each actor writes only its own groups.

## Open questions

- A point named by a derived entry is approximate. Should the interface tell
  callers whether a point is exact?
- Journals grow with every edit. Do they need to be compacted?
- Should a merge draft have its own history, for the edits made while it's
  reviewed?

## Implementation

The code still keeps main's journal on the draft index, and names main
`null`. The provider records history and answers `draft:history`. See
[todo.md](todo.md).

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Recording: [packages/drafts/src/providers/history-recorder.ts](../../packages/drafts/src/providers/history-recorder.ts)
- Journals and groups: [packages/drafts/src/journal.ts](../../packages/drafts/src/journal.ts)
- Reading and points: [packages/drafts/src/providers/overlay-history.ts](../../packages/drafts/src/providers/overlay-history.ts),
  [packages/drafts/src/history.ts](../../packages/drafts/src/history.ts)
