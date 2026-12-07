# RFC 0002: Drafts and merges

## Summary

This RFC defines drafts. A draft is a version of all of a root's documents
(RFC 0001) that can be checked out and edited, so a draft of a project is a
draft of every document in it. A merge is a draft that reads as one draft
merged into another.

The RFC defines the documents that store drafts, and the draft provider: a
component that is mounted on a root, gives the components inside it a repo
that reads through the checked-out draft, and answers selectors to list,
check out, create, and merge drafts.

## Motivation

A draft in patchwork-pkg-base covers one document. A project in GAIOS is a
folder of many documents, and a change to a project often touches several
of them. People need to make a draft of the whole project, look at it,
compare it with main, and merge it.

Tools must keep working without changes. A text editor that opens a file
inside a draft must read the draft's version of that file and write to the
draft, without knowing that drafts exist.

## Terms

| Term | Meaning |
|---|---|
| root | The document the draft provider is mounted on. In GAIOS, a project's folder. |
| main | The root's documents as they are, without a draft. Named by `null`. |
| draft | A version of the root's documents that can be checked out and edited. It's made from main or from another draft (its parent), and stores its own copy of each document it changes. Named by its URL. |
| merge | A draft that reads as one draft (its source) merged into another (its target). Either can be main. A merge can be published, which lists it in the draft index for others to find. |
| draft index | The document that lists a root's drafts and published merges. The root links to it. |

Unless it says otherwise, "draft" in this RFC includes merges.

## Interface

### Stored documents

```ts
// On the root: a link to its draft index, written when the first draft is created.
type HasDraftIndex = {
  "@patchwork"?: { type?: string; draftIndexUrl?: AutomergeUrl }
}

type DraftIndex = {
  "@patchwork": { type: "draft-index" }
  drafts: AutomergeUrl[]
  merges: AutomergeUrl[]          // published merges only
  history?: HistoryRefs           // main's journal (RFC 0003)
}

type DraftDoc = {
  "@patchwork": { type: "draft" }
  name?: string                   // when absent, the draft is called "Draft"
  parent: AutomergeUrl | null     // the draft it was created from; null is main
  clones: Record<AutomergeUrl, CloneEntry>
  history?: HistoryRefs           // the draft's journal (RFC 0003)
}

type MergeDoc = {
  "@patchwork": { type: "merge" }
  source: AutomergeUrl | null
  target: AutomergeUrl | null
  clones: Record<AutomergeUrl, CloneEntry>
}

// A draft's version of one document, keyed by the document's URL.
type CloneEntry = {
  source?: AutomergeUrl           // the document the draft read from, if not the document itself
  clonedAt: UrlHeads              // the heads it was read at, or copied at
  cloneUrl?: AutomergeUrl         // the draft's own copy, once there is one
}
```

### The draft provider

The draft provider is a Patchwork component. You mount it on a root with
`<patchwork-view component="patchwork-draft-provider">`:

| Attribute | Meaning |
|---|---|
| `doc-url` | The root. Required. |
| `draft` | The draft to check out first. When absent, main is checked out. |
| `at` | The point in that draft's history to check out first (RFC 0003). |

The provider sets `element.repo` to a draft repo. Every component inside the
provider that resolves documents through that repo reads the checked-out
draft's version of each of the root's documents.

The provider answers these selectors:

| Selector | Kind | Answer |
|---|---|---|
| `drafts` | stream | `DraftsState` |
| `draft:documents { draft, at? }` | stream | `DocEntry[]` |
| `repo:handle-descriptor { url, draft?, at? }` | stream | `HandleDescriptor` |
| `draft:checkout { draft, at? }` | command | `true` |
| `draft:delete { draft }` | command | `true` |
| `draft:create { parent }` | command | The new draft's URL |
| `draft:rename { draft, name }` | command | `true` |
| `merge:create { source, target }` | command | The merge's URL |
| `merge:publish { merge }` | command | `true` |
| `merge:accept { merge }` | command | `true` |

It also answers `draft:history` (RFC 0003) and `merge:conflicts`
(RFC 0004).

```ts
// A draft or a merge, by its URL, or null for main.
type DraftRef = AutomergeUrl | null

// A point in a draft's history (RFC 0003), or null for the current version.
type At = string | null

type DraftsState = {
  checkedOut: DraftRef
  at: At
  status: "loading" | "ready" | "unavailable"
  drafts: DraftEntry[]
  merges: MergeEntry[]
}

type DraftEntry = {
  url: AutomergeUrl
  name: string                    // the stored name, or "Draft"
  parent: AutomergeUrl | null     // the nearest listed draft it was created from; null is main
  created?: number                // Unix seconds, when known
}

type MergeEntry = {
  url: AutomergeUrl
  source: AutomergeUrl | null
  target: AutomergeUrl | null
  published: boolean
}

// One of the root's documents, as a draft has it (RFC 0001's DocEntry).
type DocEntry = {
  url: AutomergeUrl               // the same in every draft
  heads: UrlHeads                 // the version this draft reads
  parent: AutomergeUrl | null     // the document it was reached from; null for the root
  changed?: true                  // drafts only, not merges: the draft changed this document
}

// Where a draft's version of a document is stored.
type HandleDescriptor = { url: AutomergeUrl; cloneUrl?: AutomergeUrl }
```

## Behavior

### Model

1. **A root has drafts.** Its draft index lists its drafts and published
   merges. The draft index holds nothing else.
2. **Main isn't a draft.** It isn't stored or listed, can't be renamed, and
   is always named `null`.
3. **Drafts and merges are stored differently.** What they share is how
   they're read: the checked-out draft decides which version of each
   document is read, and copies a document on the draft's first write to
   it.
4. **Views use ordinary handles.** No selector carries document contents. A
   view that needs another draft's version of a document asks where it is
   stored, with `repo:handle-descriptor`, and opens it.

### Reading through a draft

The draft repo's `find` returns a handle that keeps the URL that was asked
for, but reads and writes the checked-out draft's version:

| Checked out | Document not yet written in the draft | Document written in the draft |
|---|---|---|
| main | The document itself. | Not applicable: writes go to the document. |
| draft | The parent's version, at the heads recorded when the draft was created (`CloneEntry.clonedAt`). | The draft's copy. |
| merge | The source's and target's versions merged, in memory. | The merge's copy, which keeps merging in new changes from the source and target. |

- **The first write copies the document.** The draft repo copies the
  document into a new document, records it in `clones`, points the handle
  at the copy, and applies the change there. A draft only stores the
  documents it changed.
- **Only the root's documents are copied.** A write to any other document,
  such as a contact or an account, goes to that document itself.
- **A merge's in-memory version is never saved until it is written.** It
  lives in a repo that doesn't store or sync. Reading a merge writes nothing.
- **Checking out moves handles in place.** `draft:checkout` points every
  open handle at the new draft. Tools aren't mounted again.
- **Opening waits for the first checkout.** Until the draft in the `draft`
  attribute is found, `find` waits and `status` is `loading`. After 5
  seconds, `status` is `unavailable`. If the draft appears later, it is
  still checked out.
- **Only the root's drafts count.** A document that has a draft index of its
  own is read as a plain document.

### Reading another draft's version

`repo:handle-descriptor { url, draft, at }` answers where `draft`'s version
of `url` is stored, whichever draft is checked out. Read `cloneUrl` when
it's set, and `url` otherwise. Open it on the base repo (`repo.baseRepo`),
not on the draft repo.

- Without `draft`, the selector answers for the checked-out draft. This is
  the only selector where leaving out `draft` differs from `null`.
- Asking for a descriptor copies the document into the draft first, as a
  write does, including in a merge. The answer is always a stored document
  that you can read and write like any other.
- With `at`, the descriptor's URL includes heads, so the document opens
  read-only.
- The answer is pushed again when the document's storage location changes.

### A draft's documents

`draft:documents { draft, at }` answers for any draft, not only the
checked-out one. It lists the root's documents in walk order (RFC 0001) and
is pushed again when the documents or any of their heads change.

A draft marks a document `changed` when the draft has changed it since the
draft was created: its copy reads different heads than `clonedAt`, or the
draft has no `CloneEntry` for it because the draft added it. A document that
was copied but not edited isn't marked. Documents of main and of merges are
never marked.

### Drafts

- `draft:create { parent }` creates a draft of `parent` (a listed draft, or
  `null` for main), lists it in the draft index, checks it out, and answers
  its URL. It creates the draft index if the root has none.
- Creating a draft copies no documents. The draft records, for each
  document, the version it starts from, and reads that version until its
  first write.
- `draft:rename { draft, name }` sets `name`.
- A draft's `parent` only records what it was created from. A draft can be
  merged into any draft or into main.
- When a draft's parent is no longer listed, `DraftEntry.parent` names the
  nearest ancestor that is listed.

### Merges

- **`merge:create { source, target }`** answers the published merge for that
  source and target if there is one. Otherwise it creates a new, unpublished
  merge. Either way it checks the merge out. `source` and `target` are
  listed drafts or main, and must differ. Neither can be a merge.
- **A merge follows both inputs.** It always shows what accepting it would
  leave the target as. Edits made in the merge, including conflict
  resolutions (RFC 0004), stay in the merge until it is accepted.
- **`merge:publish { merge }`** lists the merge in the draft index. Edits
  already made in it stay.
- **`merge:accept { merge }`** works on a published or unpublished merge:
  1. Each document's merged version is merged into the target's version of
     it: the document itself for main, or the target draft's copy.
  2. The source's journal is merged into the target's (RFC 0003), and the
     target's journal records one entry with every document's new heads.
  3. The merge is removed from the draft index. If the source is a draft,
     the source and every other merge it's an input of are removed too.
  4. The target is checked out.

  `merge:accept` answers `null` while the merge has open conflicts
  (RFC 0004).
- **There is one published merge for each source and target.** Unpublished
  merges aren't listed, so each `merge:create` without a published merge
  creates a new one.
- **A merge can't be skipped.** To merge a draft directly, send
  `merge:create` and then `merge:accept`.
- **Either input can be main.** A merge with main as the source updates a
  draft with main's changes.
- `DraftsState.merges` lists the published merges, and also the checked-out
  merge while it's unpublished, so it can be named like any other merge.

### Deleting

`draft:delete { draft }` removes a draft or a merge from the draft index.

- Deleting a draft also removes every merge it's the source or target of.
- Nothing is merged. Documents and copies stay where they are.
- If the deleted draft was checked out, the provider checks out main, or
  the merge's source if a merge was deleted.
- Deleting an unpublished merge only checks something else out. It isn't
  listed, and its document is left as it is.

### Commands

- A command that can't be done answers `null`.
- A selector with an invalid argument, such as a `draft:create` whose parent
  isn't a listed draft, also answers `null`, without doing anything.
- `draft:checkout`, `draft:delete`, `merge:publish`, and `merge:accept`
  accept an unpublished merge as well as a listed draft or merge.

## Alternatives considered

**Store the list of drafts in the root.** The root is one of its own
documents, so drafts copy it. A list stored in the root would be copied into
drafts and merged with the content. The list is in a separate draft index
instead.

**Keep main as a stored draft.** A stored main draft meant every consumer had
to check `isMain` and handle a document that behaves differently from other
drafts. Representing main as `null` removes that case.

**Merge directly, without a merge document.** A merge document gives a place
to review the result, resolve conflicts, and edit before the target changes.
It also lets a merge be shared by publishing it. Merging directly is
`merge:create` followed by `merge:accept`.

**Store conflicts and resolutions.** See RFC 0004.

**Pass the other version's contents in messages.** The previous
`compare:version` selector sent document bytes. Views then needed a separate
code path for the other version, and couldn't edit it. A descriptor lets a
view open the other version as an ordinary handle.

## Open questions

- Unpublished merges are left behind when they are cancelled. Should they be
  deleted, or collected later?
- A merge's source and target can't be another merge. Is there a case that
  needs this?
- Should a draft record that it was merged, instead of only being removed
  from the draft index?
- Should a merge be stored as a draft with a source and target, rather than
  a document type of its own?

## Implementation

The code still uses the earlier names: overlay for draft, workspace for draft
index, member for one of the root's documents. See [todo.md](todo.md).

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Provider: [packages/drafts/src/providers/OverlayProvider.ts](../../packages/drafts/src/providers/OverlayProvider.ts)
- Draft repo: [packages/drafts/src/overlay-repo.ts](../../packages/drafts/src/overlay-repo.ts)
- Commands: [packages/drafts/src/overlay-actions.ts](../../packages/drafts/src/overlay-actions.ts)
- Design notes: [docs/drafts-and-compare.md](../drafts-and-compare.md)
