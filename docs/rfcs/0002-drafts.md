# RFC 0002: Drafts and merges

## Summary

A draft is a layer on top of a document. When you open a document in the context of a draft all the edits are intercepted and land in a cloned version of the document. Reads are also intercepted so from the perspective of an editor it looks like you are editing the original document. The draft applies to the root document and all it's child documents. 

Drafts can be merged back together. To merge two drafts, we create a merge draft
so you can preview it before applying the merge.

The RFC defines:

- document format of drafts
- draft provider which intercepts document lookup and edits to and in the checked out draft
- helper functions for creating, merging, checking out drafts

## Motivation

Previously, a draft covered a single document. This RFC extends drafts to
many documents: a draft is still attached to one root document, and covers
everything reached from it (RFC 0001).

We also wanted to preview merges. Until now you could only see what had
changed in a draft, not how it would look combined with recent changes to
the one it came from. A merge draft is now its own kind of draft, so you can see
the result before accepting it. It's stored, which matters for conflicts
(RFC 0004): resolutions can be saved and picked up again later.

The strict hierarchy, in which a draft could only go back into its origin,
is gone. Any draft can be merged into any other.

Main is now a draft like the rest. It's stored, named, and merged the same
way, so the interface needs no special case for it.

## Terms

| Term | Meaning |
|---|---|
| root | The document the draft index is attached to, all its children are part of the draft (RFC 0001). |
| draft | A version of the root's documents that can be checked out and edited. It's drafted from another draft, and stores its own copy of each document it changes. |
| main | A draft that represents the original version of the document, the draft doesn't contain any clones, it's just there to keep the interface uniform. |
| merge draft | A draft that reads as one draft (its source) merged into another (its target). Either can be main. A merge draft can be published, which lists it in the draft index for others to find. |
| draft index | The document that lists a root's drafts, and its published merge drafts, and says which draft is main. The root links to it. |

Unless it says otherwise, "draft" in this RFC includes merge drafts.

## Interface

### Stored documents

```ts
// On the root: a link to its draft index.
type HasDraftIndex = {
  "@patchwork"?: { type?: string; draftIndexUrl?: AutomergeUrl }
}

type DraftIndex = {
  "@patchwork": { type: "draft-index"; version: 1 }
  main: AutomergeUrl              // the main draft
  drafts: AutomergeUrl[]          // every draft, main included
  mergeDrafts: AutomergeUrl[]     // published merge drafts only
}

type DraftDoc = {
  "@patchwork": { type: "draft" }
  name?: string                   // when absent, main is called "Main" and other drafts "Draft"
  draftedFrom: AutomergeUrl | null  // the draft it was created from; null for main
  clones: Record<AutomergeUrl, CloneEntry>
  history?: HistoryRefs           // the draft's journal (RFC 0003)
}

type MergeDraftDoc = {
  "@patchwork": { type: "merge-draft" }
  source: AutomergeUrl
  target: AutomergeUrl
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

The draft provider wraps around other patchwork-view elements. Any patchwork
view that is rendered inside of it will resolve its documents in the context
of the draft. You mount it on a root with
`<patchwork-view component="patchwork-draft-provider">`:

| Attribute | Meaning |
|---|---|
| `doc-url` | The root. Required. |
| `draft` | The draft to check out first. When absent, main is checked out. |

The provider sets `element.repo` to a draft repo, and every component
inside the provider is handed that repo. Each of them reads the checked-out
draft's version if the document is in the draft. Documents that don't
belong to the draft will be edited normally.

The draft repo holds the context: the root, its draft index, and which
draft is checked out. The provider answers no selectors.
Components read and change the context through the helpers below, which
take the draft repo.

```ts
type DraftContext = {
  root: AutomergeUrl
  draftIndex: AutomergeUrl
  checkedOut: AutomergeUrl
  status: "loading" | "ready" | "unavailable"
}
```

### Helper functions

Everything else is a function in the drafts package. Each takes the draft
repo the component was handed, and finds the root, the draft index and the
checkout through it. They read and write the stored documents, so they work
in any realm whose repo has the documents.

```ts
// The context
function getDraftContext(repo: Repo): Promise<DraftContext>
function watchDraftContext(repo: Repo, onChange: (context: DraftContext) => void): () => void
function checkout(repo: Repo, draft: AutomergeUrl): Promise<boolean>

// Reading
function watchDrafts(repo: Repo, onChange: (drafts: DraftList) => void): () => void
function watchDraftDocuments(
  repo: Repo,
  draft: AutomergeUrl,
  onChange: (documents: DocEntry[]) => void,
): () => void
function repoForDraft(repo: Repo, draft: AutomergeUrl): Repo & { dispose(): void }

// Drafts
function createDraft(repo: Repo, draftedFrom: AutomergeUrl): Promise<AutomergeUrl | null>
function renameDraft(repo: Repo, draft: AutomergeUrl, name: string): Promise<boolean>
function deleteDraft(repo: Repo, draft: AutomergeUrl): Promise<boolean>

// Merge drafts
function createMergeDraft(repo: Repo, source: AutomergeUrl, target: AutomergeUrl): Promise<AutomergeUrl | null>
function publishMergeDraft(repo: Repo, mergeDraft: AutomergeUrl): Promise<boolean>
function acceptMergeDraft(repo: Repo, mergeDraft: AutomergeUrl): Promise<boolean>
```

RFC 0003 adds `watchHistory`, and points in a draft's history: an `at`
argument to `checkout`, `watchDraftDocuments` and `repoForDraft`, an `at`
attribute on the provider, and `DraftContext.at`. RFC 0004 adds
`watchConflicts`.

- `watch…` functions call `onChange` with the current value, then on every
  change, and return a function that stops watching.
- A function that can't do what it's asked returns `null` or `false`, and
  writes nothing.
- `checkout(repo, draft)` changes the checkout of the draft repo it's
  given. Every component that shares that repo moves with it. It returns
  `false` for a repo from `repoForDraft`, which always stays on its draft.
- None of the other helpers check anything out, except `deleteDraft` and
  `acceptMergeDraft` when they remove the checked-out draft or merge draft.
  To work in a new draft or merge draft, call `checkout` with what
  `createDraft` or `createMergeDraft` returns.

```ts
type DraftList = {
  main: AutomergeUrl              // the main draft
  drafts: DraftEntry[]            // main included
  mergeDrafts: MergeDraftEntry[]
}

type DraftEntry = {
  url: AutomergeUrl
  name: string                    // the stored name, or "Main" or "Draft"
  draftedFrom: AutomergeUrl | null  // the nearest listed draft it descends from; null for main
  created?: number                // Unix seconds, when known
}

type MergeDraftEntry = {
  url: AutomergeUrl
  source: AutomergeUrl
  target: AutomergeUrl
  published: boolean
}

// One of the root's documents, as a draft has it (RFC 0001's DocEntry).
type DocEntry = {
  url: AutomergeUrl               // the same in every draft
  heads: UrlHeads                 // the version this draft reads
  parent: AutomergeUrl | null     // the document it was reached from; null for the root
  changed?: true                  // drafts only, not merge drafts: the draft changed this document
}
```

## Behavior

### Overview

1. **Draft index.** The root document links to a draft index document. The
   draft index lists the root's drafts and published merge drafts, and says
   which draft is main.
2. **Main.** Main is stored like any other draft, and can be renamed, merged
   into and merged from. Its documents are the root's documents themselves,
   so it never copies them, and anything that reads the root without a draft
   provider (a link, sync, another tool) reads main. Main is checked out
   when no draft is named, and it can't be deleted.
3. **Reading and copying.** Drafts and merge drafts are stored differently
   but read the same way: the checked-out draft decides which version of
   each document is read, and a document is copied into the draft the first
   time the draft writes to it.
4. **Provider and helpers.** The draft provider sets the repo of the
   components inside it to a draft repo, which resolves the root's documents
   to the checked-out draft's version and holds which draft is checked out.
   Checking out, listing, creating, renaming, deleting and merging drafts
   are done by helper functions that take the draft repo. To read another
   draft's version of a document, a view uses `repoForDraft`.
5. **Helper versions.** Every tool bundles its own copy of the helpers, so
   tools can run different versions of them against the same documents.
   Helpers only write to a draft index whose `version` they know, and ignore
   what they don't understand when they read.

### Reading through a draft

The draft repo's `find` returns a handle that keeps the URL that was asked
for, but reads and writes the checked-out draft's version:

| Checked out | Document not yet written in the draft | Document written in the draft |
|---|---|---|
| main | The document itself. | Not applicable: writes go to the document. |
| draft | The version it was drafted from, at the heads recorded when the draft was created (`CloneEntry.clonedAt`). | The draft's copy. |
| merge draft | The source's and target's versions merged, in memory. | The merge draft's copy, which keeps merging in new changes from the source and target. |

- **Copy on first write.** On the first write to a document, the draft repo
  copies it into a new document, records the copy in `clones`, points the
  handle at the copy, and applies the change there. A draft only stores the
  documents it changed. Main has no `clones`: its documents are the root's
  documents.
- **Other documents.** Only the root's documents are copied. A write to any
  other document, such as a contact or an account, goes to that document.
- **Merge drafts in memory.** A merge draft's merged version is an
  in-memory handle that isn't stored or synced. It's only saved when
  something writes to it, so reading a merge draft writes nothing.
- **Checkout.** `checkout` points every open handle at the new draft. Tools
  aren't mounted again.
- **Loading.** Until the draft in the `draft` attribute is found, `find`
  waits. `status` follows automerge-repo's `findWithProgress` for the
  draft's document: `loading`, then `ready`, or `unavailable` when no
  storage or peer has it. If the draft shows up later, it's still checked
  out.
- **Concurrent copies.** If two clients copy the same document into a draft
  before they see each other's copy, `clones` keeps one of them, and the
  draft repo merges the other into it.
- **Nested roots.** A document that has a draft index of its own is read as
  a plain document. Only the root's drafts apply.
- **Isolated tools.** A component in another realm, such as an isolated
  tool, can't be given the draft repo. Its realm builds its own draft repo
  over that realm's repo, and keeps its checkout in step with the
  provider's draft repo, in both directions, over a channel that Patchwork
  provides between realms.

### Reading another draft's version

`repoForDraft(repo, draft)` returns a repo that stays on `draft`. Its
`find` reads `draft`'s version of each document the same way the provider's
repo reads the checked-out draft (see the table above).

- Checking out another draft doesn't move its handles.
- A write copies the document into `draft` on its first write, as in the
  checked-out draft.
- Call `dispose()` when you're done with it.
- In an isolated tool, `repo` is that realm's draft repo, and the repo it
  returns is built in that realm too.
- To show a whole view on another draft, mount the view in a draft provider
  of its own with the `draft` attribute (RFC 0005).

### A draft's documents

`watchDraftDocuments(repo, draft, onChange)` works for any draft, not
only the checked-out one. It lists the root's documents in walk order
(RFC 0001), and calls `onChange` again when the documents or any of their
heads change. It walks the root with RFC 0001's children plugins, so they
must be loaded in the caller's realm.

A draft marks a document `changed` when the draft has changed it since the
draft was created: its copy reads different heads than `clonedAt`, or the
draft has no `CloneEntry` for it because the draft added it. A document that
was copied but not edited isn't marked. Documents of main and of merge
drafts are never marked.

### Drafts

- **Creating the draft index.** When the provider is mounted on a root
  without a draft index, it creates one, creates a draft document for main,
  and links the root to the index.
- **Concurrent draft indexes.** If two clients create a draft index for the
  same root before they sync, the root ends up linking to one of them. The
  provider moves the other index's drafts and merge drafts into it, and
  merges the other main's name and journal (RFC 0003) into the kept main.
- `createDraft(repo, draftedFrom)` creates a draft of `draftedFrom`, a
  listed draft or main, lists it in the draft index, and returns its URL.
- **No copies on creation.** Creating a draft copies no documents. The draft
  records, for each document, the version it starts from, and reads that
  version until its first write.
- `renameDraft(repo, draft, name)` sets the draft's `name`, main's included.
- **Merging anywhere.** A draft's `draftedFrom` only records what it was
  created from. A draft can be merged into any other draft, main included.
- **Deleted ancestors.** When the draft it was drafted from is no longer
  listed, `DraftEntry.draftedFrom` names the nearest draft it descends from
  that is listed.
- **Unreadable entries.** `watchDrafts` ignores anything in the draft index
  it can't read: a URL that isn't a draft, a duplicate, or a merge draft
  whose source or target isn't listed.

### Merge drafts

- `createMergeDraft(repo, source, target)` returns the published merge draft
  for that source and target if there is one, and otherwise creates a new,
  unpublished merge draft. `source` and `target` must be different listed
  drafts, either of which can be main. Neither can be a merge draft.
- **Following both inputs.** A merge draft always shows what the target
  would look like after accepting it, and follows changes to both inputs.
  Edits made in the merge draft, including conflict resolutions (RFC 0004),
  stay in the merge draft until it's accepted.
- `publishMergeDraft(repo, mergeDraft)` lists the merge draft in the draft
  index. Edits already made in it are kept.
- `acceptMergeDraft(repo, mergeDraft)` works on published and unpublished
  merge drafts. It:
  1. Merges each document's merged version into the target's own version of
     it: the target's copy, or for main the document itself.
  2. Merges the source's journal into the target's (RFC 0003), and records
     one entry in the target's journal with every document's new heads.
  3. Removes the merge draft from the draft index. If the source isn't main,
     it also removes the source and every other merge draft the source is an
     input of.

  If the merge draft was checked out, `acceptMergeDraft` then checks out the
  target. It returns `false` while the merge draft has open conflicts
  (RFC 0004), which it finds with RFC 0004's conflict plugins.
- **One published merge draft per pair.** There's at most one published
  merge draft per source and target. Unpublished merge drafts aren't listed,
  so without a published merge draft, each `createMergeDraft` creates a new
  one.
- **No direct merge.** To merge a draft, call `createMergeDraft` and then
  `acceptMergeDraft`.
- **Main as an input.** Either input can be main. A merge draft from main
  into a draft brings main's changes into the draft.
- **Making a draft main.** To make a draft main, merge it into main. If the
  draft already has all of main's changes (merge main into it first), main's
  documents end up the same as the draft's. `DraftIndex.main` doesn't
  change.
- **Listing.** `DraftList.mergeDrafts` lists the published merge drafts,
  plus the checked-out merge draft if it's unpublished.

### Deleting

`deleteDraft(repo, draft)` removes a draft or a merge draft from the draft
index. Main can't be deleted: `deleteDraft` returns `false` for it.

- **Its merge drafts.** Deleting a draft also removes every merge draft it's
  the source or target of.
- **No merging.** Nothing is merged. Documents and copies stay where they
  are.
- **Checked-out draft.** If the deleted draft was checked out, `deleteDraft`
  checks out main, or the merge draft's source if a merge draft was deleted.
- **Unpublished merge drafts.** An unpublished merge draft isn't listed, so
  deleting it removes nothing. If it's checked out, `deleteDraft` checks out
  its source.
- **Removed elsewhere.** When another client removes the checked-out draft
  or merge draft from the index, the draft repo checks out main, or the
  merge draft's source.

### Errors

- A helper with an invalid argument, such as a `createDraft` whose
  `draftedFrom` isn't a listed draft, returns `null` or `false` without
  writing anything.
- `checkout`, `deleteDraft`, `publishMergeDraft` and `acceptMergeDraft`
  accept an unpublished merge draft as well as a listed draft or merge
  draft.

## Implementation

The code still uses the earlier names: overlay for draft, workspace for draft
index, member for one of the root's documents, and parent for draftedFrom.
Main isn't stored as a draft yet: the code names it `null`. See
[todo.md](todo.md).

- Types: [packages/drafts/src/overlay-types.ts](../../packages/drafts/src/overlay-types.ts)
- Provider: [packages/drafts/src/providers/OverlayProvider.ts](../../packages/drafts/src/providers/OverlayProvider.ts)
- Draft repo: [packages/drafts/src/overlay-repo.ts](../../packages/drafts/src/overlay-repo.ts)
- Commands, already functions that the provider calls: [packages/drafts/src/overlay-actions.ts](../../packages/drafts/src/overlay-actions.ts)
- Design notes: [docs/drafts-and-compare.md](../drafts-and-compare.md)
