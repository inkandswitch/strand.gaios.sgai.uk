# RFC 0005: Comparison

## Summary

This RFC defines how two drafts are compared. The draft repo (RFC 0002)
holds which draft the checked-out draft is compared with, and helpers set
and clear it. A view that shows a document opens the other draft's version
of that document with `repoForDraft`, as an ordinary handle, and computes
the difference itself. The RFC also defines how to find which documents
differ between two drafts, and how a view shows a merge.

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

With drafts and `repoForDraft`, a view can open any draft's version of a
document as a handle. All that's left to hold is which draft is compared
with. Every rule about that depends on the checkout, so the draft repo
holds it next to the checkout.

## Terms

| Term | Meaning |
|---|---|
| comparison | The checked-out draft, A, compared with another draft, B. |
| version A | The checked-out draft. |
| version B | The draft that A is compared with, as it is now or at a point in its history. |
| side | A document as it is in A or in B. |
| before, after | In a merge, the target as of the merge draft's latest pull (before) and the merge draft (after). |
| view | A tool that shows a document. In a comparison, each side can have its own view. |

## Interface

This RFC adds to RFC 0002's draft provider and helpers.

| Attribute | Meaning |
|---|---|
| `compare` | The draft to compare with first. When absent, nothing is compared. |
| `compare-collection-heads` | The collection heads in that draft's history to compare with (RFC 0003). When absent, its current version. |

```ts
type DraftContext = {
  // ...the fields from RFC 0002 and RFC 0003
  comparison: Comparison
}

function setComparison(repo: Repo, draft: AutomergeUrl, collectionHeads?: CollectionHeads): Promise<boolean>
function clearComparison(repo: Repo): Promise<boolean>

type Comparison =
  | {
      kind: "compare"
      draft: AutomergeUrl                 // B
      collectionHeads: CollectionHeads    // B's collection heads
    }
  | {
      kind: "merge"
      mergeDraft: AutomergeUrl            // after
      source: AutomergeUrl
      target: AutomergeUrl                // before, as of the latest pull
    }
  | null                                  // nothing is compared
```

A is always the checked-out draft, at `DraftContext.collectionHeads`, so the
comparison only names B.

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

### Setting the comparison

- `setComparison(repo, draft, collectionHeads)` compares the checked-out
  draft with `draft`, at `collectionHeads` if given. `clearComparison`
  stops comparing.
- Checking out another draft keeps B.
- While a merge draft is checked out, it's always compared with its target,
  and `setComparison` and `clearComparison` return `false`. When it's no
  longer checked out, the previous comparison returns.
- A merge draft and its target compared with each other give
  `kind: "merge"`, whichever of the two is checked out.
- Comparing a draft with itself at the same point gives `null`.
- If B is deleted, the comparison becomes `null`.
- To compare two collection heads in one draft's history, check out the
  draft at one (A) and compare with the same draft at the other (B).
- The comparison is `null` until `status` is `ready`.
- A repo from `repoForDraft` has no comparison, and `setComparison` returns
  `false` for it.
- In an isolated tool, the comparison is kept in step with the host's over
  the same channel as the checkout (RFC 0002).

### Which documents differ

To find out, call `watchCollection` for A and for B (RFC 0002), with their
collection heads (RFC 0003), and compare the two lists by URL:

| In A | In B | Result |
|---|---|---|
| Same heads | Same heads | Unchanged |
| Different heads | Different heads | Changed |
| Present | Absent | Only in A |
| Absent | Present | Only in B |

- A document contains changes when any document below it differs. Follow
  `DocEntry.parent` to find the documents above.
- A change that was undone still counts as changed, because the heads differ.
- A document that is only in B has no title in A. To show its title, open it
  in B.
- In a merge, compare the merge draft's list with the target's as of the
  latest pull, whose heads are the `target` heads in `MergeRecord.pulled`
  (RFC 0002). The result describes what the merge does to the target:
  changed, added (only in the merge draft), and removed (only in the
  target).

### What a view does

A view that wants to show a comparison does this:

1. Opens its document as usual. That's its side, in A.
2. Calls `watchDraftContext(repo)` for `comparison`. When it's `null`, the
   view shows its document as usual.
3. Opens B's side with
   `repoForDraft(repo, comparison.draft, comparison.collectionHeads).find(url)`.
   If `watchCollection` for B doesn't list the document, the document is
   missing there.
4. Asks `compare-mode:view` which compare mode to draw (RFC 0006).
5. Computes the difference between the two handles and marks it with the CSS
   variables.
6. Edits either side through its handle, where `isReadOnly()` allows.

A compare mode that lays out two views puts B's view inside its own draft
provider, with `draft` set to B and `compare` set to A. That view follows
the same steps, with A and B swapped. The panel sets slot B's `--compare-a`
and `--compare-b` the other way round, so each draft keeps its color.

### Showing a merge

When `comparison.kind` is `"merge"`, a view also does this:

1. Takes the merge draft as after and the target as of the latest pull as
   before. It opens before with
   `repoForMergeInput(repo, comparison.mergeDraft, "target")` (RFC 0002).
   When the merge draft is checked out, after is its own side. Otherwise it
   opens after with `repoForDraft`. Changes to the target since the latest
   pull aren't shown until they're pulled.
2. Shows before first and after second. This is the opposite order from
   other comparisons.
3. Keeps before read-only. Fixes go into the merge draft.
4. Heads the sides "Before" and "After", in neutral colors, not in the
   drafts' colors.
5. Marks changes against before, with `--compare-added` and
   `--compare-removed`.
6. In modes that show one text, shows after, with what the merge does to
   before marked in it.
7. Calls `watchConflicts(repo, mergeDraft, onChange)` and draws its
   document's conflicts (RFC 0004).

### Links in GAIOS

The GAIOS frame stores the checkout and the comparison in the location hash,
so a comparison can be shared as a link. Each parameter sets the draft
provider attribute of the same meaning:

| Parameter | Attribute | Meaning |
|---|---|---|
| `draft=<url>` | `draft` | The checked-out draft. When absent, main. |
| `heads=<heads>` | `collection-heads` | The checked-out collection heads, as in an Automerge URL. When absent, the current version. |
| `compare=<url>` or `compare=main` | `compare` | Version B. `main` names the main draft. When absent, nothing is compared. |
| `compare-heads=<heads>` | `compare-collection-heads` | B's collection heads. When absent, B's current version. |

## Alternatives considered

**A separate compare provider.** The previous design mounted a compare
provider inside the draft provider. It only held B, and had to watch the
draft provider to follow the checkout, merge drafts and deleted drafts.
Holding B in the draft repo puts those rules in one place, and leaves no
provider that views have to send messages to.

**Name both sides in the comparison.** A is always the checked-out draft,
which `DraftContext` already holds. Naming it again in the comparison could
only disagree with it.

**Send the other version's contents.** This was `compare:version`. It needed
a second code path in every view, and the other version couldn't be edited.
Opening a handle uses the code a view already has.

**Let the compare provider compute changes.** This was `compare:changes`. A
generic list of changes can't describe every datatype well, and each view
already knows how to compute a difference for its own datatype. The lists
of documents from `watchCollection` are enough for the collection-level
summary.

**Send version names and colors in messages.** Names come from
`watchDrafts`, and colors from CSS variables. Removing them from messages
means a view doesn't change when the host renames or recolors drafts.

## Migration

| Removed | Replacement |
|---|---|
| `patchwork-compare-provider` and its `against` attribute | The draft provider's `compare` attribute |
| `compare` selector | `DraftContext.comparison` |
| `compare:set` | `setComparison` |
| `compare:clear`, and `compare:set { draft: null }` | `clearComparison` |
| `compare:edit` | Edit the other side's handle. |
| `compare:version` and the other version's bytes | `repoForDraft(repo, draft).find(url)` |
| `compare:view` with `missing`, `editable`, `merging`, `names`, `collapsed` | `DraftContext.comparison`, `compare-mode:view`, and the handle itself |
| `compare:against` with `previewing`, `merging`, `after` | `DraftContext.comparison` |
| `compare:changes` with marks, placeholders, and `mode` | `watchCollection` for each side |
| `merge:start`, `merge:cancel`, `merge:commit` | `createMergeDraft`, `deleteDraft`, `acceptMergeDraft` (RFC 0002) |
| Version names and colors in messages | `watchDrafts`, CSS variables |

## Open questions

- Should the collection-level comparison of document lists be a shared library,
  so every host computes it the same way?
- Should B be allowed to be a merge draft other than one compared with its
  target, to compare a merge draft with any draft?

## Implementation

The code doesn't match this RFC yet. See [todo.md](todo.md).

- Compare provider: [packages/review/src/provider.ts](../../packages/review/src/provider.ts)
- A view that follows these steps: [packages/file/src/components/draft-diff.ts](../../packages/file/src/components/draft-diff.ts)
- Links: [packages/projects/src/location.ts](../../packages/projects/src/location.ts)
- CSS variables: [packages/projects/src/styles.css](../../packages/projects/src/styles.css)
