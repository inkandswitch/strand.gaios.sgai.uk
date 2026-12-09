# RFC 0003: History

## Summary

This RFC defines the history of a draft (RFC 0002) across all of its
documents. Each draft creates two documents for the history:

- A collection journal, which gets a record of the documents' heads for
  every edit, in the order the edits were made. The collection journal's
  heads name a state of the whole collection, called collection heads.
- A history groups document, which groups the collection journal's records
  by person and time into the entries that are shown to people.

A new draft starts with copies of both from the draft it was drafted from.
The helper `watchHistory` reads a draft's entries, and the RFC 0002 helpers
that read the collection take collection heads.

## Motivation

Automerge records a very granular history per document. This leads to two
problems:

**History across documents.** When multiple documents are edited together the
order of the history matters. For example when you first define a new
function in file A and then import it in file B, it's important that we don't
show a history where file B was edited before file A.

Automerge can't line the documents up. Their changes are placed by their
authors' clocks, so edits made at the same time in different documents can't
be ordered exactly. So as a workaround we create *a collection journal
document* that records a history of the heads across all documents to
preserve the correct order.

**History is very large.** Automerge records each keystroke as a change,
so a document's history is too fine to show to a person. We need to group
changes into bigger chunks (for exampe group changes that happend within a
10 minute window) to make it easier to navigate. Because it's expensive to
compute the groups for a large document we create a  *history groups
document* which groups the collection journal's records by actor and time.
The groups are stored per actor so concurrent actors each write their own
group.

A new draft starts with copies of both documents from the draft it was
drafted from, so two drafts share their history up to where they diverged.

## Terms

| Term | Meaning |
|---|---|
| collection journal | A document with one change per edit. Each change records the heads of the documents that the edit touched. |
| history group | Consecutive records by one actor, with no gap longer than ten minutes. |
| history entry | What `watchHistory` returns: history groups from one or more actors, merged where they are no more than ten minutes apart. |
| collection heads | A state of the whole collection, named by heads of the draft's collection journal. The collection journal at those heads holds every document's heads. |
| current version | A draft without collection heads: what it reads now. Named by `null` wherever collection heads are named. |

## Interface

### Stored documents

Every draft document (RFC 0002) links to its collection journal and its
history groups document. Merge drafts are drafts, so they have both too.

```ts
// On every DraftDoc.
type HasHistory = {
  collectionJournalUrl: AutomergeUrl
  historyGroupsUrl: AutomergeUrl
}

type CollectionJournalDoc = {
  "@patchwork": { type: "collection-journal" }
  // Each document's heads, as of the latest record that touched it.
  documents: Record<AutomergeUrl, { heads: Record<string, true> }>
  // The contact behind each actor that wrote a record.
  authors: Record<string, AutomergeUrl>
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
  pull?: Pull                     // only on the group of a pull into a merge draft
}

// A pull into a merge draft (RFC 0002).
type Pull = {
  source: AutomergeUrl
  target: AutomergeUrl
  from: ("source" | "target")[]   // the inputs whose new changes it brought in
  first: boolean                  // the merge draft's first pull, made when it was created
}
```

Heads are stored as sets (`Record<string, true>`), so records written at the
same time by different actors merge into a version that contains both.

### Collection heads

```ts
// Heads of the draft's collection journal, or null for the current version.
type CollectionHeads = UrlHeads | null
```

RFC 0002's helpers and provider take collection heads:

| Where | With `collectionHeads` |
|---|---|
| `checkout(repo, draft, collectionHeads?)` | Checks out `draft` at the collection heads. |
| `watchCollection(repo, draft, onChange, collectionHeads?)` | Lists the collection's documents at the collection heads. |
| `repoForDraft(repo, draft, collectionHeads?)` | Reads `draft` at the collection heads. Its handles are read-only. |
| the provider's `collection-heads` attribute | The collection heads to check out first. |
| `DraftContext.collectionHeads` | The collection heads that are checked out. |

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
  startHeads: UrlHeads            // the collection journal's heads before the entry's first record
  endHeads: UrlHeads              // the collection journal's heads after its last record: what to check out
  draft: AutomergeUrl             // where its edits were made
  start: number                   // Unix seconds, of its first edit
  time: number                    // Unix seconds, of its latest edit
  actors: string[]                // contact URLs, or actor IDs where unknown; the latest first
  documents: AutomergeUrl[]       // the documents it changed
  pull?: Pull                     // the entry is a pull into a merge draft
}
```

## Behavior

### Recording

The draft repo writes a record in its draft's collection journal for each
edit made through it.

- A record stores the edited document's new heads.
- If an edit adds a document to the collection, the record stores
  that document's heads at the time it was added.
- The time of the edit is used as the timestamp for updating the journal
- Edits that only change the `@patchwork` key are not recorded.
- Edits synced in from other clients are not recorded. Each client records
  its own edits.
- Each record is added to the actor's latest history group. If the actor's
  previous record is more than ten minutes old, a new group starts.
- Each actor writes only its own groups.

### Collection journals of drafts and merge drafts

- **Collection journal per draft.** Every draft has a collection journal
  from when it's created. A new draft's collection journal and groups are
  copies of those of the draft it's drafted from, so two drafts share their
  records up to where they diverged. Main's starts when the provider creates
  main (RFC 0002), with one record that stores the heads of every one of the
  collection's documents.
- **Merge drafts.** A merge draft is a draft of its target, so its
  collection journal and groups start as copies of the target's.
- **Pulling.** Each pull into a merge draft (RFC 0002) merges the source's
  and the target's collection journals and groups into the merge draft's.
  It then writes one record with the heads of every document the pull
  changed in the merge draft, in a history group of its own with `pull`
  set. A pull makes no edit for the recorder to see, so this record is what
  marks it.
- **Accepting a merge draft.** `acceptMergeDraft` merges the merge draft's
  collection journal and groups into the target's. The target can't have
  changed since the latest pull, so this adds the source's records, the
  pulls and the edits made in the merge draft, and writes no record of its
  own.

### Reading the history

`watchHistory(repo, draft, onChange)` calls `onChange` with the draft's
entries, newest first, and again when they change. It works for any draft,
not only the checked-out one.

- History groups from the draft's groups document are combined into
  entries. Groups from different actors that are no more than ten minutes
  apart become one entry. A group with `pull` set is never combined: each
  pull is an entry of its own, so the history shows which edits came before
  and after it.
- An entry's `endHeads` are the last record of each of its groups. Its
  `startHeads` are the heads of the records that the entry's records depend
  on, leaving out the entry's own records. When two actors' groups in one
  entry interleave, one group's first record can depend on the other
  group's records, so the first records' parents alone aren't enough. The
  entry's changes are the difference between the two, which
  RFC 0005 shows by comparing the draft at `startHeads` with the draft at
  `endHeads`.
- An entry's `startHeads` are not always the `endHeads` of the entry listed
  below it. Records that sync in late, for example from someone who edited
  offline, and records joined in by `acceptMergeDraft` don't descend from
  the entries next to them in the list. Comparing with the entry below
  would show that entry's changes as undone.
- The entry that holds the collection journal's first record has empty
  `startHeads`. At empty heads the collection has no documents, so the
  first entry shows every document as added.
- History starts when the draft's collection journal does. Edits made before
  it are not listed.
- Because a draft's collection journal starts as a copy of the one it was
  drafted from, two drafts list the same entries, with the same collection
  heads, up to where they diverged.

### Checking out collection heads

A draft checked out at collection heads reads each document at the heads
that the draft's collection journal, at those collection heads, stores for
it. It's read-only. Nothing is copied or written.

- Every document in the collection at those collection heads has heads in
  the collection journal: the first record stores them all, and later
  records store the heads of documents that become part of the collection.
- `checkout` returns `false` for heads that aren't in the draft's
  collection journal.

### Showing a merge draft's history

A history view on a merge draft makes each pull and what's behind it clear:

- It shows an entry with `pull.first` as the merge itself, such as "Merged
  Draft into Main", and later pulls as bringing in new changes from the
  inputs in `pull.from`.
- Entries whose `draft` is the merge draft, between one pull and the next,
  are edits made against what the first of them pulled, such as conflict
  resolutions (RFC 0004). The inputs' own entries, merged in by a pull,
  keep their inputs as `draft` and their own times.
- When `watchMergeDraft` (RFC 0002) reports that an input is behind, it
  says so above the newest entry, offers to pull with `pullMergeDraft`, and
  says that the merge can't be accepted until then.
- After the merge draft is accepted, its pulls and edits are entries in the
  target's history, with `draft` set to the merge draft. They're shown
  the same way.

## Alternatives considered

**Derive the history from documents' changes.** This needs no stored
documents, and would show edits from before the collection journal began. It
places changes by their authors' clocks, so it can't name an exact state of
the whole collection, and it has to read every change of every document to
group them.

**One shared collection journal per collection.** Drafts would have to
filter it, and a draft that is never merged would leave records in main's
history. A collection journal per draft, copied from the one it was drafted
from, gives each draft its own history and still shares the common part.

**No history groups document.** `watchHistory` could build the history
groups from the collection journal each time it reads. It would then have
to read every record. With the groups document, each actor updates its own
groups as it writes records, and `watchHistory` only reads that small
document and combines the groups of different actors into entries.

## Open questions

- Collection journals grow with every edit. Do they need to be compacted?

## Implementation

The code doesn't match this RFC yet. See [todo.md](todo.md).

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Recording: [packages/drafts/src/providers/history-recorder.ts](../../packages/drafts/src/providers/history-recorder.ts)
- Collection journals and groups: [packages/drafts/src/journal.ts](../../packages/drafts/src/journal.ts)
- Reading and collection heads: [packages/drafts/src/providers/overlay-history.ts](../../packages/drafts/src/providers/overlay-history.ts),
  [packages/drafts/src/history.ts](../../packages/drafts/src/history.ts)
