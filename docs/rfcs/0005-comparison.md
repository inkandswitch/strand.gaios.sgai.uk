# RFC 0005: Comparison

## Summary

This RFC defines how two versions of a root are compared. The compare
provider holds which two versions are compared, and nothing else. A view
that shows a document finds the other version of that document through the
draft provider (RFC 0002), opens it as an ordinary handle, and computes the
difference itself. The RFC also defines how to find which of the collection's
documents differ between two versions, and how a view shows a merge.

## Motivation

People need to see what a draft changed compared with main, what changed
between two collection heads in history, and what a merge will do to its
target. This applies to the whole collection and to each document in it.

In the previous interface, the compare provider did most of this work. It
sent the other version's contents in messages (`compare:version`), told
views what was editable and what was missing (`compare:view`), computed
changes with marks and placeholders for removed content
(`compare:changes`), handled merging (`merge:start`, `merge:commit`), and
ran hidden draft providers and tree walks of its own. Views had to
understand all of these messages, and couldn't edit the other version with
their normal editing code.

With drafts and `repoForDraft`, a view can open any version of a
document as a handle. The compare provider only needs to say which two
versions are compared.

## Terms

| Term | Meaning |
|---|---|
| comparison | Two versions of the collection, A and B. |
| version A | The checked-out draft or main, at the checked-out collection heads. The version that is worked on. |
| version B | The version that A is compared with: a draft or main, at collection heads or not. |
| side | One version of one document in a comparison: A's or B's. |
| before, after | In a merge, the target (before) and the merge (after). |
| view | A tool that shows a document. In a comparison, each side can have its own view. |

## Interface

### The compare provider

The compare provider is a Patchwork component, mounted inside a draft
provider with `<patchwork-view component="patchwork-compare-provider">`.

| Attribute | Meaning |
|---|---|
| `against` | The draft to compare with first: a draft or merge URL, or `main` for the main draft. When absent, nothing is compared. |
| `against-collection-heads` | The collection heads in that draft's history to compare with (RFC 0003). |

| Selector | Kind | Answer |
|---|---|---|
| `compare` | stream | `Comparison` |
| `compare:set { draft, collectionHeads? }` | command | `true` |
| `compare:clear` | command | `true` |

```ts
type Comparison =
  | {
      kind: "compare"
      a: AutomergeUrl
      b: AutomergeUrl
      aCollectionHeads: CollectionHeads
      bCollectionHeads: CollectionHeads
    }
  | {
      kind: "merge"
      a: AutomergeUrl             // the merge (after)
      b: AutomergeUrl             // its target (before)
      source: AutomergeUrl
      target: AutomergeUrl
      published: boolean
    }
  | null                          // nothing is compared
```

### CSS variables

The host sets these variables. Views use them to mark differences, so that
colors are the same in every view and nothing about colors is sent in
messages.

| Variable | Meaning |
|---|---|
| `--compare-a` | The color of version A. |
| `--compare-b` | The color of version B. |
| `--compare-added` | Content that a merge adds to its target. |
| `--compare-removed` | Content that a merge removes from its target. |
| `--compare-conflict` | A conflict (RFC 0004), open or resolved. |

## Behavior

### The compare provider

- `compare:set { draft, collectionHeads }` compares the checked-out version
  with `draft` at `collectionHeads`, or its current version when
  `collectionHeads` is absent.
- `compare:clear` stops comparing.
- While a merge is checked out, the comparison is always the merge against
  its target, with `kind: "merge"`. `compare:set` and `compare:clear` answer
  `null` then. When the merge is no longer checked out, the previous
  comparison returns.
- Comparing a version with itself (main or the same draft, at the same
  collection heads) compares nothing.
- If B is a draft that's removed from the draft index, the provider stops
  comparing.
- To compare two collection heads in one draft's history, check out the
  draft at one (A) and compare with the same draft at the other (B).
- `compare` doesn't answer until the draft provider's `status` is `ready`.

### Which documents differ

No selector answers "what changed". To find out, subscribe to
`draft:documents` for A and for B (RFC 0002), and compare the two lists by
URL:

| In A | In B | Result |
|---|---|---|
| Same heads | Same heads | Unchanged |
| Different heads | Different heads | Changed |
| Present | Absent | Only in A |
| Absent | Present | Only in B |

- A document contains changes when any document below it differs. Follow
  `DocEntry.parent` to find the documents above.
- A change that was undone still reads as changed, because the heads differ.
- A document that is only in B has no title in A. To show its title, open it
  in B.
- In a merge, the same comparison describes what the merge does to the
  target: changed, added (only in the merge), and removed (only in the
  target).

### What a view does

A view that wants to show a comparison does this:

1. Opens its document as usual. That is its own side.
2. Subscribes to `compare`, and to `drafts` to find which draft it's in
   (`checkedOut` and `collectionHeads`). The other side is whichever of A and
   B isn't its own. To tell two collection heads in one draft apart, compare
   `collectionHeads` with `aCollectionHeads`.
3. Opens the other side with `repoForDraft(repo, draft, collectionHeads).find(url)`. If
   `draft:documents` for the other side doesn't list the document, the
   document is missing there.
4. Asks `compare-mode:view` which compare mode to draw (RFC 0006).
5. Computes the difference between the two handles and marks it with the CSS
   variables.
6. Edits either side through its handle, where `isReadOnly()` allows.

A compare mode that lays out two views puts B's view inside its own draft
provider, checked out on B. That view follows the same steps from the other
side.

### Showing a merge

When `compare.kind` is `"merge"`, a view also does this:

1. Shows before (B, the target) first and after (A, the merge) second. This
   is the opposite order from other comparisons.
2. Keeps before read-only. Fixes go into the merge.
3. Heads the sides "Before" and "After", in neutral colors, not in the
   versions' colors.
4. Marks changes against before, with `--compare-added` and
   `--compare-removed`.
5. In modes that show one text, shows after, with what the merge does to
   before marked in it.
6. Subscribes to `merge:conflicts { merge }` and draws its document's
   conflicts (RFC 0004).

### Links in GAIOS

The GAIOS frame stores the comparison in the location hash, so a comparison
can be shared as a link:

| Parameter | Meaning |
|---|---|
| `draft=<url>` | The checked-out draft. When absent, main. |
| `heads=<heads>` | The checked-out collection heads, as in an Automerge URL. When absent, the current version. |
| `compare=<url>` or `compare=main` | Version B. `main` names the main draft. When absent, nothing is compared. |
| `compare-heads=<heads>` | B's collection heads. When absent, B's current version. |

## Alternatives considered

**Send the other version's contents.** This was `compare:version`. It needed
a second code path in every view, and the other version couldn't be edited.
Opening a handle uses the code a view already has.

**Let the compare provider compute changes.** This was `compare:changes`. A
generic list of changes can't describe every datatype well, and each view
already knows how to compute a difference for its own datatype. The lists
of documents from `draft:documents` are enough for the collection-level
summary.

**Send version names and colors in messages.** Names come from `drafts`,
and colors from CSS variables. Removing them from messages means a view
doesn't change when the host renames or recolors versions.

## Migration

| Removed | Replacement |
|---|---|
| `compare:edit` | Edit the other side's handle. |
| `compare:version` and the other version's bytes | `repoForDraft(repo, draft).find(url)` |
| `compare:view` with `missing`, `editable`, `merging`, `names`, `collapsed` | `compare`, `compare-mode:view`, and the handle itself |
| `compare:against` with `previewing`, `merging`, `after` | `compare` |
| `compare:changes` with marks, placeholders, and `mode` | `draft:documents` for each side |
| `compare:set { draft: null }` to stop comparing | `compare:clear` |
| `merge:start`, `merge:cancel`, `merge:commit` | `merge:create`, `draft:delete`, `merge:accept` (RFC 0002) |
| Version names and colors in messages | `drafts`, CSS variables |

## Open questions

- Should the collection-level comparison of document lists be a shared library,
  so every host computes it the same way?
- Should B be allowed to be a merge, to compare a merge with a draft?

## Implementation

- Provider: [packages/review/src/provider.ts](../../packages/review/src/provider.ts)
- A view that follows these steps: [packages/file/src/components/draft-diff.ts](../../packages/file/src/components/draft-diff.ts)
- Links: [packages/projects/src/location.ts](../../packages/projects/src/location.ts)
- CSS variables: [packages/projects/src/styles.css](../../packages/projects/src/styles.css)
