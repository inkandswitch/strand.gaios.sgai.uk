# Performance: the fixes, measured

What was changed from [the report](report.md), and what it did. Measured
2026-12-04: the build before (`e88accb`, the 27 Nov baseline build) and the
build after, run against each other on the same day, alternating one
workflow at a time, in the same warm profile (`bench/compare.sh`). The data
is in [`data/2026-12-04-before.jsonl`](data/2026-12-04-before.jsonl) and
[`data/2026-12-04-after.jsonl`](data/2026-12-04-after.jsonl);
`node bench/lib/compare.mjs <before> <after>` makes the tables below.

**The projects have changed since 27 Nov.** The old build now opens the
small project in 17s (6.2s then) and the large one in 73–80s (32s then).
Most of the difference is the double load (#3): Subduction's blobs now cost
far more than they did. That's why both builds were run again, rather than
comparing with the 27 Nov numbers.

## In short

Every workflow that was slow is about three times faster, and the large
merge preview, which froze the tab for 14+ minutes, now finishes in 29s.

| | small: before → after | large: before → after |
|---|---|---|
| Open the project | 17s → 5.8s | 73–80s → 23–26s |
| Switch to a draft, first time | 4.7s → 1.5s | 21–26s → 5.8–6.0s |
| Switch to a second draft | 1.7s → 663ms | 12s → 3.5s |
| Compare a draft with Main | 926ms → 838ms | 4.8s → 1.9s; 14,013 → 80 finds |
| Click history entry 5 | 382ms → 377ms | 12s → 4.8s |
| Open a big file (22MB csv; 3MB notebook) | 1.9s → 275ms | 416ms → 156ms |
| Merge preview, draft → Main | 11s (10s frozen) → 5.7s (1s frozen) | never finished → 29s |

Times are the median of 5 runs to *settled* (1–2 runs for the large merge).
Every merge preview carries a ~5s floor from the harness: its step waits
up to 5s for a url change that has already happened.

## What changed

| # | change | where |
|---|---|---|
| 2 | `hasHeads` looks each head up with `getChangeMetaByHash` instead of rebuilding and hashing the change with `getChangeByHash`. Same answers, including a change that's queued but not applied (missing). | Automerge 3.5.0, `patches/` |
| 3 | No classic save while the classic load is in flight; afterwards one save, only if the handle has changes the stored copy lacks. | fork `StorageSource` |
| 3 | Load once: Subduction waits for the classic load of a document, then skips blobs whose changes the document already has (a commit's id is its change hash, a fragment's its head). Only without a blob interceptor, and not for a sibling's writes. | fork `subduction/source`, `StorageSource`, `Repo` |
| 3 | Stored documents load with `Automerge.load` (falling back to `loadIncremental` on a damaged chunk), which skips working out a patch per op. | fork `StorageSubsystem` |
| 5 | A repo with no storage and no peers (the merge's scratch repo) saves nothing through Subduction. | fork `Repo`, `subduction/source` |
| 5 | A document's version at given heads is built once per snapshot, shared by both repos reading a merge. | `drafts/draft-clones.ts` |
| 4 | A member read at a fork point is a view of the loaded document when it has the heads, not a find of the url with heads. Re-points of entries whose backing hasn't moved are skipped. | `drafts/overlay-repo.ts` |
| 1 | Conflicts skip members where one side has the other's changes; subscribers share one run; each member's answer is kept with its three heads; per member, the base, changes, diffs, versions and text lengths are worked out once; a merge with no changes of its own answers "open" without looking at what the inputs touched. | `drafts/conflicts.ts`, `drafts/providers/OverlayProvider.ts` |
| 1 | The text diff gives up on the minimal diff past 5,000 characters of difference (`scanLimit`), which can only widen a conflict. | `file/src/conflicts.ts` |
| 6 | Slot B isn't laid out until the view says which modes it draws (or 1.5s pass). Ghost names are asked once per folder, with the known names read untracked. | `projects/src/panel.tsx`, `sideboard/…/changes.ts` |
| 8 | Readers at a point in history are reference-counted and let go 10s after the last subscriber. | `drafts/providers/OverlayProvider.ts` |
| 10 | Automerge's `mostRecentPatch` cache records the heads before the change, so `diff` right after a change hits it. | Automerge 3.5.0, `patches/` |
| 10 | `parseAutomergeUrl` remembers what each document id and head decodes to. | fork `AutomergeUrl` |

The Automerge and automerge-repo fork changes are pnpm patches
(`patches/`, listed in `pnpm-workspace.yaml`); each patches both `src` and
`dist`, so they can go upstream as they are.

## Not done

- **#7, a view clones the member into the draft.** patchwork's view element
  finds `cloneUrl ?? url` in the base repo and hands that handle to the
  view, which writes to it directly; not cloning on read needs that to
  change. A design decision, as the report said.
- **#5, borrowing an input's handle on a merge.** If a write reached a
  member before it was persisted (in the window after switching
  checkouts, say), the descriptor would now name Main's own document
  rather than a scratch copy. Not worth that risk for the remaining ≈0.4s.
- **#8, the rest** (taking `at` out of the remount key, sharing
  `entries()`, walking a past tree lazily), **#9** (one provider per
  comparison), **#10** (`structuredClone` on swaps, `overlay:members`
  re-sends): M-sized, and they touch the UI. #9's "no recorder in a
  read-only provider" isn't safe as stated: slot B can be an editable
  draft, and its edits are recorded through that provider.

## What's slow now

- **Opening the large project: ~24s**, of which ~15s is Automerge parsing
  the ~780 stored documents every member walk loads (`load`, chunk
  hashing), and ~3.6s `applyMutation` diffing each newly loaded document for
  its change event. Faster than this means not loading every member up
  front.
- **The large merge preview: ~29s, frozen most of it**: the merged
  members built in memory and the conflict search (`autoOf`, `sharedHeads`
  and the file plugin's cursors) on the 26 notebooks both sides changed.
  Running it off the main thread, or member by member between frames, is
  the next step.
- **Switching to a draft the first time: ~6s** on the large project, mostly
  loading its 164–180 clones.

## Found on the way

- `conflictState` depended on the order of its diffs. A merge change that
  writes the value already showing diffs as nothing when it's the first
  `diff` of the document taken (automerge 3.3.0-fragments.1), and as the
  write after other diffs. The old code diffed the inputs' changes first;
  that order is now kept deliberately and commented.
- The drafts tests report 26–28 unhandled rejections (`members()` reading a
  tree disposed while it waited) on the old code and the new alike.
