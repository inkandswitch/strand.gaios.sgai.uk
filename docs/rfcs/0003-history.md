# RFC 0003: History

## Summary

This RFC defines the history of main and of a draft (RFC 0002): a list of
entries, each a group of edits to the root's documents, and the ability to
check out main or a draft as it was at an entry. Main and each draft store
their history in two documents, a journal and a history groups document. The
draft provider answers `draft:history` with the entries, and accepts an `at`
argument on the selectors that read the root's documents.

## Motivation

Automerge records the history of each document separately. A project is
many documents, and people think of its history as one sequence: "this
morning I edited the introduction and two figures". To show that history,
and to go back to a point in it, the system needs:

- A version of the whole root at a point in time: each of its documents at
  the heads it had then.
- Edits grouped into entries that match how people work, across documents.
- A history for each draft that includes its parent's history from before
  the draft was created, so that two versions share the entries from before
  they diverged.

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
| history entry | What `draft:history` answers: history groups from one or more actors, merged where they are no more than ten minutes apart. |
| point | A history entry, named by its `id`. Checking out main or a draft at a point reads every document as it was at that entry. |
| current version | Main or a draft without a point: what it reads now. Named by `null` wherever a point is named. |

## Interface

### Stored documents

Main's journal is linked from the draft index (`DraftIndex.history`), and each
draft's from the draft (`DraftDoc.history`). Merges have no journal.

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
  draft: AutomergeUrl | null      // where the edit was made; null for main
  merge?: AutomergeUrl            // set on the record written when a merge is accepted
}

type HistoryGroupsDoc = {
  "@patchwork": { type: "history-groups" }
  groups: Record<string, HistoryGroup>   // keyed `${actor}:${first}`
}

type HistoryGroup = {
  actor: string
  author?: AutomergeUrl           // the actor's contact, when known
  draft: AutomergeUrl | null      // where its edits were made; null for main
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

### Selectors

| Selector | Kind | Answer |
|---|---|---|
| `draft:history { draft }` | stream | `HistoryEntry[]`, newest first |

These selectors from RFC 0002 accept a point:

| Selector | With `at` |
|---|---|
| `draft:checkout { draft, at }` | Checks out `draft` at the point. |
| `draft:documents { draft, at }` | Lists the root's documents at the point. |
| `repo:handle-descriptor { url, draft, at }` | Names `url` at the point, with heads, so it opens read-only. |

The draft provider's `at` attribute sets the point it starts at, and
`DraftsState.at` reports the point that's checked out.

```ts
type HistoryEntry = {
  id: string                      // the hash of its newest record or change: the point's name
  draft: DraftRef                 // where its edits were made; null for main
  start: number                   // Unix seconds, of its first edit
  time: number                    // Unix seconds, of its latest edit
  actors: string[]                // contact URLs, or actor IDs where unknown; the latest first
  documents: AutomergeUrl[]       // the documents it changed
}
```

## Behavior

### Recording

The draft provider writes a record for each edit that the local client
makes:

- It watches the documents that the checked-out draft writes to: the root's
  documents themselves on main, or the draft's copies.
- A change to one of them by the local client's actor, which touches more
  than the `@patchwork` key, becomes one record. The record stores the
  document's new heads in `documents`, is timestamped with the edit's time, and
  has `{ draft }` as its message.
- Edits that sync in from other clients write nothing. Those clients write
  their own records. Opening or reading a document writes nothing.
- Nothing is recorded while a point is checked out, or while a merge is
  checked out. A merge's edits are recorded when it's accepted.
- Each record extends the actor's latest history group, or starts a new one
  after a gap of more than ten minutes. An actor only writes its own groups,
  so two clients never write the same group.

### Journals of drafts and merges

- **Creating a draft copies its parent's journal and groups**, and creates
  main's journal first if it has none. Every journal of a root shares main's
  records up to the point where it was copied.
- **Accepting a merge merges the source's journal and groups into the
  target's.** It then writes one record with every document's merged heads,
  with `merge` set in the message. Merging makes no edit of its own for the
  recorder to see, so this record is what marks it.

### Reading the history

`draft:history { draft }` answers entries, newest first, and is pushed
again when they change.

1. History groups from the draft's groups document (or main's) are combined into
   entries. Groups from different actors that are no more than ten minutes
   apart become one entry, named by the newest record.
2. For the time before the journal began, entries are derived from the
   documents' Automerge changes and grouped the same way:
   - Main: every change to the root's documents.
   - Draft: the changes to its copies since they were copied, then its
     parent's entries from before the draft was created.
   - Merge: no entries.

Because a draft's journal starts as a copy of its parent's, two versions list the
same entries, with the same IDs, up to where they diverged.

### Checking out a point

Main or a draft checked out at a point reads each document as it was then,
and is read-only. Nothing is copied or written.

- If the point is a journal record, each document is read at exactly the
  heads the journal held at that record.
- Otherwise, each document is read with every change made no later than the
  point's time, within the version the draft reads that document at. Change
  times come from their authors' clocks, so this is approximate for
  documents edited at the same time.
- A document created after the point reads as it was when it was created.
- `draft:checkout` answers `null` for a merge with a point, and for a point
  that isn't in the draft's history.

## Alternatives considered

**Derive the history only from documents' changes.** This needs no stored
documents, and is still used for the time before a journal begins. It
places changes by their authors' clocks, so it can't name an exact version
of the whole root, and it has to read every change of every document to group
them.

**One shared journal per root.** Drafts would have to filter it, and a draft
that is never merged would leave records in main's history. A journal per
draft, copied from its parent's, gives each draft its own history and still
shares the common part.

**Group entries when they are read, not when they are written.** Grouping
on write keeps reading cheap: the provider reads a small groups document,
not every record. Groups from different actors are still merged on read,
because each actor writes only its own groups.

## Open questions

- A point named by a derived entry is approximate. Should the interface tell
  callers whether a point is exact?
- Journals grow with every edit. Do they need to be compacted?
- Should a merge have its own history, for the edits made while it's
  reviewed?

## Implementation

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Recording: [packages/drafts/src/providers/history-recorder.ts](../../packages/drafts/src/providers/history-recorder.ts)
- Journals and groups: [packages/drafts/src/journal.ts](../../packages/drafts/src/journal.ts)
- Reading and points: [packages/drafts/src/providers/overlay-history.ts](../../packages/drafts/src/providers/overlay-history.ts),
  [packages/drafts/src/history.ts](../../packages/drafts/src/history.ts)
