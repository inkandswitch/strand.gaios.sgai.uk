# Performance: what's slow in strand, and why

Status: findings only. Nothing here has been changed in the source. Every
fix's numbers come from a patch applied to a *copy of the built app*, to
prove the cause, then thrown away.

Measured 2026-11-27 on branch `perf/benchmarks` (`e88accb` plus the bench
harness), with the production build in Google Chrome. How we measured,
and how to run it again, is in [`bench/README.md`](../../bench/README.md) and
[`bench/AGENTS.md`](../../bench/AGENTS.md).

## In one paragraph

Almost all of the time goes to the page's main thread, in Automerge and
automerge-repo: the service worker and the SharedWorker sit idle. Four
things do most of the damage. **Conflict detection** in a merge preview
blows up on large notebooks and freezes the tab for 14+ minutes.
**automerge-repo loads every document twice and saves it again in full**
every time a project is opened. **`Automerge.hasHeads` rebuilds and hashes
changes** just to answer yes or no, and it's called tens of thousands of
times. **The overlay provider re-points every handle on every write to a
draft**, and simply *looking* at a member writes to the draft. Most fixes are
small (hours, in one place) and were each proven with a patch.

## The workflows, before

| workflow | small project | large project |
|---|---|---|
| Open the project (warm: everything already in IndexedDB) | 6.2s; 5.1s of it the page frozen | **32s**; 17s frozen, 4,645 finds |
| Open a file (.py, README) | 287ms | 331ms |
| Open a big file (22MB csv; 3MB notebook) | 708ms, settled 783ms | 242ms |
| Open the history panel | 78ms | 121ms, 771 finds |
| Click history entry 1 / entry 5 | 395ms / 270ms settled | 890ms / **5.5s** settled, ~6,900 finds each |
| Switch to a draft, first time this session | 1.0s, settled 1.8s | **6.4s, settled 10s**; 4.8s frozen |
| Back to Main / same draft again | 118ms / 265ms | 337ms / 746ms |
| Switch to a second draft | 372ms, settled 768ms | 1.0s, **settled 5.8s** |
| Compare a draft with Main (folder review) | 137ms, settled 630ms | 150ms, settled 2.1s; 14,013 finds, 9,524 messages |
| Merge preview, draft → Main | **7.1s** | **never finishes**: frozen 14+ min |

Times are the median of 5 runs (3 for scrolling the large review, 1 for the
large merge, cut off at 90s). "Visible" is when the expected UI appears;
"settled" is when the page has been quiet for half a second; where only one
time is given they're the same. "Frozen" is the sum of long tasks, when the
page can't respond to input. Every run, step by step, is in
[`data/baseline-2026-11-27.jsonl`](data/baseline-2026-11-27.jsonl)
(`node bench/lib/table.mjs` turns it into a table).

Not in the table: comparing for the *first* time in a profile, when the
compared documents load for the first time, took **20s** (17s frozen, 39,000
finds) in our first pass; scrolling the review onto PNG sections costs
another few seconds each time (#9). Scrolling text sections is cheap.

The projects:

| | members | content | drafts |
|---|---|---|---|
| small `3rnLLbbB…` | 19 (4 folders) | 24MB, one 22MB csv | 6, each cloning all 19 |
| large `jmig8pEv…` | 768 (56 folders, 510 png, 21 notebooks) | 71MB | 10, cloning 200–756 each |

## Findings, ranked

Ranked by impact (how long people wait × how often × how it grows with the
project), then by how easy the fix is. Effort: **S** hours, **M** a day or
two, **L** more. "Proven" means a patch to a copy of the build showed the
cost go away.

| # | finding | where | impact | effort | risk |
|---|---|---|---|---|---|
| 1 | Merge conflicts computation explodes | `packages/drafts`, `packages/file` | critical: large merge preview unusable | M (several S parts) | low |
| 2 | `hasHeads` rebuilds and hashes changes | Automerge JS / automerge-repo fork | high: load, switch, open, scroll, merge | S | low |
| 3 | Every document loaded twice, then saved again in full | automerge-repo fork | high: every load; first visit to a draft | S (re-save), M (load once) | low–medium |
| 4 | Re-point storm on draft writes, heads-pinned finds | `packages/drafts` | high: draft switching | S | low |
| 5 | Merge preview builds and saves a scratch copy of every member, twice | `packages/drafts`, fork | high for merges | S–M | medium |
| 6 | Compare: provider per section, ghost names quadratic | `packages/projects`, `packages/sideboard` | medium: 2.1s repeat, 20s first time | S | low |
| 7 | Viewing a member writes a clone into the draft | `packages/drafts` | medium, and a correctness concern | S–M | medium |
| 8 | History: recomputed per subscriber, readers leak, whole tree loaded at a point | `packages/drafts`, `packages/projects` | medium; memory grows | M | low |
| 9 | PNG sections in a review each keep a full provider | `packages/projects`, `packages/drafts` | medium on image-heavy reviews | S–M | low |
| 10 | Smaller: duplicate patch diff, url parsing, structuredClone on swaps | fork, `packages/drafts` | low each | S | low |

### 1. Merge conflicts computation explodes

**Symptom.** "Merge into → Main" from `evaluate-script` on the large project:
the page stops answering about 2s after the click and is still frozen 14
minutes later (Chrome at ~3.2GB). On the small project it finishes, using
about 5.6s of CPU.

**Root cause.** `merge:conflicts` is worked out separately for each
subscriber (the header's MergeUnit, the sideboard, every open file view),
restarted 150ms after any member change, and nothing is cached between runs
(`packages/drafts/src/providers/OverlayProvider.ts:320-352, 443-470`). Each
run, for each member that differs:

- clones and merges the two sides (`packages/drafts/src/conflicts.ts:33`),
  and the file plugin finds the common ancestor (another clone and merge) and
  diffs the whole text twice with `@codemirror/merge`'s `diff`, which has no
  `scanLimit` or `timeout` (`packages/file/src/conflicts.ts:33-60, 69-79`);
- for each conflict, `conflictState` repeats `sharedHeads` (clone and
  merge), and `touches` runs `Automerge.diff` for every change since the
  base, then `positionIn` takes an `Automerge.view` per *patch*
  (`conflicts.ts:77-102, 126-163, 208-219`). On notebooks a change has
  ~1,000 patches.

In the first 87 seconds on the large project: 84 whole-text diffs over 3.5M
characters (≈33s) and 1,753 `positionIn` calls at ≈25ms (≈41s, still
climbing), from two runs going at once. Most of it can't find anything: of
157 differing members, 144 have the plugin, but only **26 changed on both
sides**; in 117 only Main moved.

**Fixes** (all proven together in dist):
- Skip members where only one side changed. S.
- One conflicts computation per merge, shared by subscribers, cached by
  member and heads, so reruns redo only what moved. M.
- In `conflictState`, compute the base, the changes and their diffs once
  per member and per change, not per conflict and per patch; compare patch
  positions numerically instead of through `view`. S–M.
- Bound the text diff (`scanLimit`/`timeout`, or diff by line). S.

With these (and #5) the large preview completes; the page answers again
after ≈64s, still too slow: ≈11s per run goes to diffing the 26 members
that really changed, and a second run repeats it. Caching across runs is
the next step.

### 2. `hasHeads` rebuilds and hashes changes

**Root cause.** Automerge JS `hasHeads` calls `getChangeByHash` for each
head, which rebuilds the whole change in wasm and sha256-hashes it, to
answer "do I have this change?". Callers: `find()` of a url with heads
(automerge-repo `DocumentQuery.progressAtHeads`, on every peek/whenReady/
heads-changed), the sync bookkeeping (`#hasPendingSupplierHeads`,
`#hasCaughtUpToAnySupplier`), and our `#takeIn` in merges.

**Evidence.** Large load: 5,110 calls, ≈3.0s. Draft switch: ≈2,800 calls,
≈2.2s. Scrolling a review: 10,600 calls, ≈7.7s. Opening the 22MB csv:
477ms of 706ms. Microbenchmark over all 768 members: `hasHeads` 474ms,
`getChangeMetaByHash` 7ms. The 22MB csv alone: 75ms per call.

**Fix** (proven): implement `hasHeads` with `getMissingDeps` (or
`getChangeMetaByHash`). 3.0s → 28ms on load; the csv opens in 182ms. S, in
Automerge JS (or patched in the fork until then). Watch changes that are
queued but not yet applied.

### 3. Every document loaded twice, then saved again in full

**Root cause.** The tab's Repo has both the classic `StorageSource`
(`AR/StorageSource.ts:35-75`, wired at `AR/Repo.ts:278-284`) and
Subduction. Both load every document:

- Subduction's `#loadBlobsIntoHandle` (`AR/subduction/source.ts:1674-1784`)
  reads every commit and fragment and applies them with one
  `loadIncremental`, 795 times on a large load (133MB parsed, ≈11.3s); 794
  of those were ids the document already had. The Subduction format loads
  ≈2.5× slower than the classic snapshot (per-change hashing).
- the classic source loads its own copy (782 documents, 128MB) and
  `A.merge`s it in.
- because Subduction fills the handle first and fires `heads-changed`
  before the classic load has recorded what's stored, the classic source
  decides everything is unsaved and does a **full `A.save` of every
  document**: 704 on a large load, ≈5.7s, plus the IndexedDB writes
  (`AR/storage/StorageSubsystem.ts:214-225, 359-396`).

The same double load is ≈3.9s of the first switch to a large draft (its
164–180 clones).

**Fixes** (proven):
- No classic saves before the classic load has finished; afterwards only
  if heads moved. 704 full saves → 1. S, fork.
- Load the classic snapshot first and skip blobs the document already has;
  or keep a compacted snapshot inside Subduction storage and stop passing
  `storage` to the classic source (needs a one-time migration). M / M–L,
  fork.

Together with #2: **large load 32s → 10.6s to visible**, small 6.1s →
2.6s, large draft switch 9.3s → 3.0s (one profile, shared machine).

### 4. Re-point storm on draft writes, and heads-pinned finds

**Root cause.** A member of a draft that has no clone yet is read at its
fork point by `base.find(url#heads)` (`packages/drafts/src/overlay-repo.ts:413-414`),
which goes through `hasHeads` (#2) every time. Every write to the checked-out
draft's document (a clone being added, or a sync of it) fires
`#onOverlayChange` (`:335-340`), which runs a full `#repointAll`: one
`#backing` per entry, twice, because the draft's reader watches the same
handle. `#open` also re-points right after computing the backing (`:359,
379`).

**Evidence.** 11 writes to the large draft: 17,525 finds, 11,550 `hasHeads`,
8.2s of long tasks; that's the ~18,000 finds measured on switch-draft. The
first visit to `api-example` made 11 clones (see #7), 13 re-points over
9,600 entries and 6.0s of `hasHeads`.

**Fixes** (proven):
- In `#backing`, find the plain url, check the heads against the cached
  metadata (`hasAll`, `history.ts:484`), then `.view(heads)`; fall back to
  the pinned find only if heads are missing. S.
- In `#repoint`, skip when the backing hasn't moved (compare with
  `entry.applied`, bump `seq` first). S.

Storm: 8.2s → 0ms of long tasks, 17,525 → 981 finds. switch-draft-again:
590 → 128ms of long tasks.

### 5. Merge preview builds a scratch copy of every member, twice

**Root cause.** `MergedMember.#start` (`packages/drafts/src/overlay-repo.ts:633-661`)
clones and merges both sides and installs the result into a scratch repo,
for every member, in each of two OverlayRepos (the provider's and
`readerFor(merge)`): 1,475 on the large project. For 669 of 704 large
members one side already contains the other (547 have equal heads), so
the merge changes nothing. The scratch repo is `new Repo({isEphemeral:true})`
with no storage, but still gets a `SubductionSource` on a dummy adapter, so
every scratch document is bundled, compressed and hashed in full, then read
back (`AR/subduction/source.ts:1930, 2054-2105`; `AR/Repo.ts:206`). Fork-point
versions are rebuilt with `saveBundle` + `loadIncremental` by both repos
(`draft-clones.ts:69-97`).

**Evidence.** Small project: scratch saves 3.0s + read-back 1.07s + install
0.38s ≈ 80% of the merge's CPU.

**Fixes** (proven): a Repo without storage runs no Subduction save or load
(S, fork); when one side contains the other, read that side's handle
directly, and merge only when both moved (S–M); share fork-point versions
between the two repos (S). Small merge: 5.6s → 0.99s of CPU, never
unresponsive.

### 6. Compare: a provider per section, and quadratic ghost names

**Root causes.**
- Until a view has said which compare mode it draws, `modeOf` falls back
  to side-by-side (`packages/projects/src/panel.tsx:81, 101-109`), so
  `laidOut()` mounts slot B (`:226-230, 319-336`) with an `OtherOverlay`
  (`overlays.tsx:61-80`): a whole overlay provider, which walks all 768
  members, starts a history and a recorder. Each drawn section does it
  once.
- The sideboard names "ghosts" (members only on one side) in an effect that
  reads `names()` and re-requests every unnamed ghost on each `setNames`
  (`packages/sideboard/src/sideboard/document-list/changes.ts:139-180`):
  96 ghosts → 4,656 requests (96·97/2), each a descriptor lookup and a
  find. This, not `overlay:members`, is where the ~10k messages come from.

**Fixes** (proven): lay nothing out until the view has said its mode (S):
providers 6 → 0. Ask once per ghost per comparison (S): messages 9,524 →
370. Together, compare-with-main: 14,013 → 159 finds, and ≈2.2s → 0.76s of
main-thread time. The first comparison in a profile (20s) is mostly
documents loading for the first time, which #2 and #3 address.

### 7. Viewing a member writes a clone into the draft

Every view resolves its document through `repo:handle-descriptor`, which
for a draft member without a clone calls `#cloneOnWrite`
(`packages/drafts/src/overlay-repo.ts:305, 501-509`): **reading clones**.
That write sets off #4, and it changes shared drafts as people look at
them: during this investigation `evaluate-script` went from 164 to 180
clones, `api-example` and `explore/wider-grid` gained clones, though nobody
edited anything. On a merge the same path would `persist()` a full clone
into the merge and re-point every repo reading it (`:475-480, 598-610`); it
didn't fire in our runs only because the merged member wasn't ready yet.

**Fix:** answer the fork-point version on read; clone only on a real write;
coalesce `#onOverlayChange` to the members whose entry changed. S–M; medium
risk because it touches when writes land. Worth doing for correctness as
much as speed.

### 8. History

- Each click on an entry remounts every panel (`versionKey` includes `at`,
  `packages/projects/src/types.ts:114`, with `<Show keyed>` in `dock.tsx:443`,
  `project.tsx:304`), so `entries()`, `point()` and `sourcesOf` run 3× per
  click: ≈6,900 finds. Cheap in CPU (finds hit loaded handles), ≈90ms.
- `readerFor(overlay, at)` makes a whole `OverlayRepo` per visited point and
  never drops it (`OverlayProvider.ts:422-439, 473-480`): **memory grows with
  every history entry clicked**.
- A point a year back walks the whole tree as it was, and loads every
  document that was a member then: 164 documents no longer in the project,
  44MB, ≈1.9s of loading (history-entry-5's 12s to settle).

**Fixes:** reference-count and dispose readers (S); take `at` out of the
remount key (S–M); share one `entries()` per overlay across subscribers,
memoize `point()` (M); walk the tree at a point lazily, only what's shown
(M).

### 9. PNG sections each keep a full provider

Images prefer the swipe mode, which the panel lays out, so their slot B
(#6) stays, with its own overlay provider: scrolling past 10 PNG sections
made 20 providers, 20 tree walks (15,360 finds) and 15,360 recorder reads.
**Fix:** one shared `OtherOverlay` per comparison, or a refcounted reader per
root, overlay and point (M); no recorder or history in a read-only provider
(S).

### 10. Smaller costs

- `Document.applyMutation` computes patches a second time with `A.diff`; its
  `mostRecentPatch` cache never hits (`before` is recorded while
  `state.heads` is undefined). ≈0.7s on a large load. S, fork.
- `parseAutomergeUrl` checks the bs58 checksum with JS sha256 on every call:
  ≈0.7s of a compare, 2.4s of a review scroll. Memoize. S, fork (strand
  already memoizes `documentOf`).
- `swapBackingDocHandle` `structuredClone`s the whole document on each swap:
  50–110ms per switch (`packages/drafts/src/overlay-handle.ts:122-131`).
- `overlay:members` re-sends all 768 members on any heads move, and each
  subscriber scans them: real but tens of ms.

## Looked at and ruled out

- **The service worker and SharedWorker**: idle during every workflow.
- **Lazy drawing of the review** pulling in too many sections: 264
  sections, 6 drawn, 2–3 in view.
- **Diffing in compare views**: 3–17ms per step, including the 3MB
  notebook.
- **The history recorder's scans**: 10–12ms.

## Suggested order

1. **The S-sized core fixes, #2 and the re-save half of #3.** Small,
   low-risk, and every workflow gets faster. Measured together: loads ~3×
   faster.
2. **#4 and #6.** Small changes in our packages; draft switching and
   compare stop doing tens of thousands of redundant finds.
3. **#1 and #5**, so merge previews work on large projects. The biggest
   win for a feature that's broken today, at a day or two.
4. **#7**, deciding with the design when a draft should get a clone.
5. **#3's single load, #8, #9, #10.**

After each, rerun the baselines (`cd bench && sh baseline.sh results/<date>`, about an hour) and compare with
[`data/baseline-2026-11-27.jsonl`](data/baseline-2026-11-27.jsonl).

## Caveats

- One machine (16 cores, Linux), headless Chrome, warm profile. Cold loads
  (empty IndexedDB) weren't benchmarked; the census walked the large project
  cold in 48s.
- Root-cause numbers come from agents sharing the CPU: counts are exact,
  milliseconds approximate. Only the baseline table was measured alone.
- The drafts changed during the work (#7), so draft numbers depend on how
  many members had been cloned by then.
- Patched numbers combine fixes in one build; they say the cause is right,
  not exactly what a careful source fix will gain.
