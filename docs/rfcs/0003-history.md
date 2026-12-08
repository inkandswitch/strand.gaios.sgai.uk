# RFC 0003: History

## Summary

This RFC defines the history of a draft (RFC 0002): a list
of entries, each a group of edits to the root's documents, and points, which
name a version of the whole root by the heads of the draft's journal. Each
draft stores its history in two documents, a journal and a history groups
document. A helper function, `watchHistory`, reads the entries, and the
RFC 0002 helpers that read the root's documents take a point.

## Motivation

Automerge records the history of each document separately. This leads to two
problems:

**History across documents.** When multiple documents are edited together the
order of the history matters. For example when you first define a new
function in file A and then import it in file B, it's important that we don't
show a history where file B was edited before file A.

Automerge can't line the documents up. Their changes are placed by their
authors' clocks, so edits made at the same time in different documents can't
be ordered exactly. So as a workaround we create *a journal document* that
records a history of the heads across all documents to preserve the correct
order.

**Changes are very granular.** Automerge records each keystroke as a change,
so a document's history is too fine to show to a person. Edits need to be
grouped into entries that match how people work: a stretch of editing by one
person, across documents. Because it's expensive to compute the groups for a large document we create a  *history groups document* which groups the journal's
records by person and time.

A new draft starts with copies of both documents from the draft it was
drafted from, so two drafts share their history up to where they diverged.

## Terms

| Term | Meaning |
|---|---|
| journal | A document with one change per edit. Each change records the heads of the documents that the edit touched. |
| record | One change in a journal. It stores the heads of the documents that an edit touched. |
| history group | Consecutive records by one actor, with no gap longer than ten minutes. |
| history entry | What `watchHistory` returns: history groups from one or more actors, merged where they are no more than ten minutes apart. |
| point | A version of the whole root, named by heads of the draft's journal. The journal at those heads holds every document's heads. |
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

### Points

```ts
// Heads of the draft's journal, or null for the current version.
type At = UrlHeads | null
```

RFC 0002's helpers and provider take a point:

| Where | With `at` |
|---|---|
| `checkout(repo, draft, at?)` | Checks out `draft` at the point. |
| `watchDraftDocuments(repo, draft, onChange, at?)` | Lists the root's documents at the point. |
| `repoForDraft(repo, draft, at?)` | Reads `draft` at the point. Its handles are read-only. |
| the provider's `at` attribute | The point to check out first. |
| `DraftContext.at` | The point that's checked out. |

### Helper functions

History adds no selectors. The drafts package adds one helper function,
which takes a draft repo like the helpers in RFC 0002:

```ts
function watchHistory(
  repo: Repo,
  draft: AutomergeUrl,
  onChange: (entries: HistoryEntry[]) => void,   // newest first
): () => void

type HistoryEntry = {
  heads: UrlHeads                 // the journal's heads at the end of the entry: the point to check out
  draft: AutomergeUrl             // where its edits were made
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
- When an edit makes a document one of the root's documents, for example by
  linking it from a folder, its record also stores that document's heads.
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
  Main's starts when the provider creates main (RFC 0002), with one record
  that stores the heads of every one of the root's documents.
- **Accepting a merge draft.** `acceptMergeDraft` merges the source's
  journal and groups into the target's. It then writes one record with every
  document's merged heads, with `mergeDraft` set in the message. Merging
  makes no edit of its own for the recorder to see, so this record is what
  marks it.

### Reading the history

`watchHistory(repo, draft, onChange)` calls `onChange` with the draft's
entries, newest first, and again when they change. It works for any draft,
not only the checked-out one.

- History groups from the draft's groups document are combined into
  entries. Groups from different actors that are no more than ten minutes
  apart become one entry. An entry's `heads` are the last record of each of
  its groups.
- History starts when the draft's journal does. Edits made before it are
  not listed. A merge draft has no journal, so it has no entries.
- Because a draft's journal starts as a copy of the one it was drafted from,
  two drafts list the same entries, with the same heads, up to where they
  diverged.

### Checking out a point

A draft checked out at a point reads each document at the heads that the
draft's journal, at the point's heads, stores for it. It's read-only.
Nothing is copied or written.

- Every document reached at the point has heads in the journal: the first
  record stores them all, and later records store the heads of documents
  that become part of the root.
- `checkout` returns `false` for a merge draft with a point, and for heads
  that aren't in the draft's journal.

## Alternatives considered

**Derive the history from documents' changes.** This needs no stored
documents, and would show edits from before the journal began. It places
changes by their authors' clocks, so it can't name an exact version of the
whole root, and it has to read every change of every document to group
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

- Journals grow with every edit. Do they need to be compacted?
- Should a merge draft have its own history, for the edits made while it's
  reviewed?

## Implementation

The code still keeps main's journal on the draft index, and names main
`null`. The provider records history and answers `draft:history`. Points are
named by an entry's newest record or change, and history from before the
journal is derived from documents' changes. See [todo.md](todo.md).

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Recording: [packages/drafts/src/providers/history-recorder.ts](../../packages/drafts/src/providers/history-recorder.ts)
- Journals and groups: [packages/drafts/src/journal.ts](../../packages/drafts/src/journal.ts)
- Reading and points: [packages/drafts/src/providers/overlay-history.ts](../../packages/drafts/src/providers/overlay-history.ts),
  [packages/drafts/src/history.ts](../../packages/drafts/src/history.ts)
