# RFC 0004: Merge conflicts

## Summary

This RFC adds the `patchwork:merge-conflicts` plugin type and the
`merge:conflicts` selector. A package registers a `patchwork:merge-conflicts`
plugin for a datatype to report the places where a merge of two versions
probably isn't what either side meant. The draft provider (RFC 0002) runs
these plugins for each of the root's documents in a merge, works out whether each conflict
is resolved, and blocks `merge:accept` while any conflict is open. Nothing
about conflicts is stored.

## Motivation

Automerge always produces a merge result. It never reports a conflict. For
some datatypes the result is often wrong. In text, for example, Automerge
keeps both of two insertions at the same position:

```
base     EXAMPLE_DAY = date(2031, 10, 13)
source   EXAMPLE_DAY = date(2031, 12, 15)
target   EXAMPLE_DAY = date(2031, 11, 3)
merged   EXAMPLE_DAY = date(2031, 12, 1511, 3)
```

Only the datatype can say where a result like this needs a person to
decide. A text file needs a line-based check. A JSON document might need a
check for concurrent writes to one key. Other datatypes need none.

A merge must also show which conflicts are resolved, and how, to anyone who
opens it, including after either input changes again.

## Terms

| Term | Meaning |
|---|---|
| auto | The source's and target's versions of a document merged by Automerge, with nothing else changed. Conflicts are found in auto. |
| merged | The merge's version of a document: auto, plus any edits made in the merge. How each conflict was resolved is read from merged. |
| conflict | A place in auto where a plugin reports that the source's and target's changes don't fit together. |
| place | Where a conflict is: a path into the document, and in a text, a range between two Automerge cursors. |
| open | A conflict that no edit in the merge has resolved. |
| resolve | Edit a conflict's place in the merge. Taking a side writes that side's value at the place. |

## Interface

### Plugin type

```ts
type MergeConflictsDescription = PluginDescription & {
  type: "patchwork:merge-conflicts"
  datatypes: string[]
}

// What the plugin loads.
type FindConflicts = (versions: {
  source: Automerge.Doc<unknown>
  target: Automerge.Doc<unknown>
  auto: Automerge.Doc<unknown>
}) => Conflict[]

type Conflict = {
  at: Place
  source: unknown                 // the source's value at the place
  target: unknown                 // the target's value at the place
  both?: unknown                  // the value that keeps both, where that makes sense
}

// A path into the document. Inside a text, also the range strictly between
// the characters that the `from` and `to` cursors name ("start" and "end"
// for the ends of the text).
type Place = { path: (string | number)[]; from?: string; to?: string }
```

### Selector

The draft provider answers:

| Selector | Kind | Answer |
|---|---|---|
| `merge:conflicts { merge }` | stream | `MergeConflicts` |

```ts
// Every conflict of the merge, by document. Empty when no plugin reports any.
type MergeConflicts = Record<AutomergeUrl, (Conflict & { state: ConflictState })[]>

type ConflictState = "open" | "source" | "target" | "both" | "edited"
```

## Behavior

### Writing a plugin

- Find conflicts in `auto`, and return places that are valid in `auto`.
- Use Automerge cursors for positions in text, not offsets. Cursors stay
  valid in `merged`, which has all of auto's history, however much was
  edited after. Name the characters just outside the conflict, which neither
  side changed, so rewriting everything inside the place moves neither end.
- Return each side's value as the datatype shows it: the text of the lines
  for text, or the value of the key for JSON. A view offers these values as
  the options for resolving the conflict, with `both` as a third option
  where it's set.
- A conflict has no ID. It is identified by its place.

### Which documents are checked

- The provider only checks documents whose heads differ between the source
  and the target, and whose datatype has a plugin.
- A document whose datatype has no plugin merges as Automerge merges it, and
  reports nothing. This includes Automerge's own conflicts, concurrent
  writes to one key, where one value wins.
- `merge:conflicts` answers for any merge, checked out or not, published
  or not.
- The answer is computed again 150 ms after either input or the merge
  changes.

### How a conflict was resolved

The provider works out each conflict's state the same way for every
datatype:

| Is there an edit in the merge that touches the place, made after every input change that touches it? | Value at the place in merged | State |
|---|---|---|
| No | Any | `open` |
| Yes | The source's value | `source` |
| Yes | The target's value | `target` |
| Yes | `both` | `both` |
| Yes | Any other value | `edited` |

- **Edits in the merge** are the changes that merged has and the source and
  target don't. They are the complete record of resolutions, so nothing else
  is stored.
- **Touches** is read from `Automerge.diff`: a patch at the path, or inside
  the text between the cursors.
- **After** means the merge's edit has the input's change in its history. If
  either side changes the place again after it was resolved, the conflict is
  open again.
- **Taking a side** means writing that side's value at the place in the
  merge, even if auto already shows that value.

### Accepting

- `merge:accept` answers `null` while any conflict is open.
- `merge:publish` works with open conflicts, so someone else can resolve
  them.

### What a view does

A view that shows a document in a merge subscribes to
`merge:conflicts { merge }`, finds the entries for its document, and draws
them. It offers the source's value, the target's value, and `both` where
it's set, and allows editing as usual. To take an option, the view writes
that value at the conflict's place through its handle on the merge's version
of the document. The state updates from the next answer.

### Registered plugins

The file package registers `file-text-conflicts` for the `file` datatype. It
reports a conflict where the source and the target changed the same lines
since their common version, including identical changes, because Automerge
keeps both copies of those too. Its `both` value is the target's lines
followed by the source's.

## Alternatives considered

**Store conflicts and resolutions in the merge document.** Stored state can
go out of date when either input changes, and needs its own merge rules when
two people resolve the same conflict. The merge's own changes already record
every resolution, so the state is derived from them each time.

**Give conflicts IDs.** An ID would have to be stored or derived from the
content. A place made of cursors already identifies a conflict and stays
valid as the text around it changes.

**Declare conflict support on the datatype.** A separate plugin type lets
any package add conflict detection for a datatype, as with
`patchwork:children` (RFC 0001).

**Report Automerge's own conflicts by default.** Concurrent writes to one key
are often harmless, such as two people moving the same item. Reporting all
of them would block many merges. A plugin can report them for the datatypes
where they matter.

## Open questions

- Should a plugin be able to report a conflict across documents, such as a
  file renamed in one version and edited in the other?
- Should the answer include auto's and merged's values, so a view doesn't
  have to read them itself?
- Is 150 ms the right delay for large merges?

## Implementation

- Plugin type and states: [packages/drafts/src/conflicts.ts](../../packages/drafts/src/conflicts.ts)
- Selector: [packages/drafts/src/providers/OverlayProvider.ts](../../packages/drafts/src/providers/OverlayProvider.ts)
- Text plugin: [packages/file/src/conflicts.ts](../../packages/file/src/conflicts.ts)
