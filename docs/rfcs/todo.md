# RFC todos

Where the code doesn't yet do what an RFC describes, and what to change.

## RFC 0001: Document children

The RFC puts the `patchwork:children` plugin type and the walk
(`watchCollection`) in a children package. They're still a module of the drafts
package: [packages/drafts/src/children.ts](../../packages/drafts/src/children.ts).

### Decide first

- [ ] **How other packages use the children package.** `packages/` isn't a
  workspace, and the bundler ships every folder in it as a tool. Choose one:
  - Each consumer imports the children package's source and bundles its own
    copy, the way CatColab's gaios package imports `../frontend`. That's the
    least work. It's safe because the walk's only shared state is the plugin
    registry, which comes from `@inkandswitch/patchwork-plugins`.
  - The children package is published, or served through the import map
    like `@inkandswitch/patchwork-plugins`, and consumers depend on it.
  - The children package is a plugin that provides the walk at runtime, for
    example through a provider selector.
- [ ] **Whether the children package ships as a tool.** If it only holds
  code, `scripts/bundle.mjs` has to skip it, or it needs an entry point
  that registers nothing.

### Move the code

- [ ] Create `packages/children` with `children.ts` from the drafts package:
  `CHILDREN_PLUGIN_TYPE`, `ChildrenDescription`, `ChildrenOf`, `Open`,
  `DocTree`, `watchDocTree`, `walkDocTree`, `childrenOf`, `canonicalUrl`.
- [ ] Give the children package its own member type, with `url`, `heads` and
  `parent`. Today the walk imports `Member` from the drafts package's
  `overlay-types.ts`, whose `changed` flag belongs to drafts. The drafts
  package's `Member` should extend the new type.
- [ ] `sameHeads` isn't part of the walk, but `draft-clones.ts` and
  `providers/history-recorder.ts` import it from `children.js`. Keep it in
  the drafts package, or move it to the children package and re-export it
  from there.
- [ ] Update the imports in the drafts package:
  - `overlay-repo.ts`: `watchDocTree`, `DocTree`, `canonicalUrl`, `sameHeads`
  - `overlay-actions.ts`: `walkDocTree`, `canonicalUrl`
  - `draft-clones.ts`: `sameHeads`
  - `providers/history-recorder.ts`: `sameHeads`
- [ ] Move or add tests for the walk in the children package. They're
  currently covered only indirectly, by `overlays.test.ts` and
  `history.test.ts` in the drafts package, which register a folder children
  plugin themselves.

### Use it where the RFC says it's needed

- [ ] **Sidebar.** The sidebar decides which entries have children from
  their datatype being `folder` (`document-list.tsx`, `item.tsx`,
  `folder.tsx`). Make it ask the `patchwork:children` plugins instead, so a
  document like a tldraw board can show its children. The sidebar only
  loads children when a row is open, so it needs one level of children
  (`childrenOf`), not a full `watchCollection` walk.

### Update the docs

- [ ] RFC 0001's Implementation section: point at the children package once
  the code has moved.
- [ ] Once the code matches, take the note about differences out of
  [README.md](README.md)'s Status section.

## Names: RFCs 0001 to 0007

The RFCs no longer say overlay, workspace, member, preview, or pull request.
The code still does.

- [ ] **overlay → draft.** A merge is a kind of draft.
  - `patchwork-overlay-provider` → `patchwork-draft-provider`, and its
    `overlay` attribute → `draft`
  - `type Overlay` → `AutomergeUrl`; `OverlaysState` → `DraftContext`
  - Selectors: `overlays` → `drafts`, `overlay:checkout` →
    `draft:checkout`, `overlay:delete` → `draft:delete`, `overlay:members` →
    `draft:documents`, `overlay:history` → `draft:history`
  - The `overlay` field of `HistoryEntry` → `draft`
  - The GAIOS location hash: `overlay=` → `draft=`
  - Files: `overlay-types.ts`, `overlay-repo.ts`, `overlay-actions.ts`,
    `OverlayProvider.ts`, `overlay-history.ts`
- [ ] **workspace → draft index.** `Workspace` → `DraftIndex`, its `@patchwork`
  type `"workspace"` → `"draft-index"`, and the root's `workspaceUrl` →
  `draftIndexUrl`. Stored documents need a migration, or the code reads
  both names for a while.
- [ ] **member → document.** `Member` → `DocEntry`, which RFC 0001 now defines
  for the walk. The `members` fields of `JournalDoc`, `HistoryGroup` and
  `HistoryEntry` → `documents`. Stored journals need the same care as the
  draft index.
- [ ] **document tree → collection** (RFC 0001). `watchDocTree` →
  `watchCollection`, `DocTree` → `Collection`, and `walkDocTree` to match.
  The drafts package's documents of a draft are the draft's collection.
- [ ] **journal → collection journal** (RFC 0003). `JournalDoc` →
  `CollectionJournalDoc`, and its `@patchwork` type → `"collection-journal"`.
  Stored journals need the same care as the draft index.
- [ ] **parent → draftedFrom** (RFC 0002). The `parent` field of the stored
  draft and of `DraftEntry`, and the argument of `draft:create`. Stored
  drafts need the same care as the draft index. `DocEntry.parent` stays: it's
  the document an entry was reached from.
- [ ] **preview and pull request → merge draft.** Unpublished and published
  merges go away (see RFC 0002 below), so the wording goes with them.
- [ ] Every view that uses these selectors: projects, review, file, sideboard,
  comments, and CatColab's gaios package (`compare.tsx` uses `overlays`
  and `overlay:members`).

## RFC 0002: Drafts and merges

- [ ] **Drop `repo:handle-descriptor`.**
  - patchwork-providers: a view is handed its nearest provider's `.repo`
    object, not an `OverlayRepo` shim that sends the selector. Remove the
    shim and `<repo-provider>`'s answer to the selector.
  - Isolated tools: decide how Patchwork builds a draft repo inside an
    isolated realm, and the channel that keeps its checkout in step with
    the host's draft repo in both directions. The drafts package's
    `OverlayRepo` only needs a repo, the root and the checkout.
  - Remove the provider's selectors: `drafts` and `draft:checkout` become
    `getDraftContext`, `watchDraftContext` and `checkout`, which call the
    draft repo directly.
  - Export `repoForDraft(repo, draft)` from the drafts package, with the
    `collectionHeads` argument RFC 0003 adds. It returns the provider's
    reader for `draft` (`readerFor` and `holdReader`), released by
    `dispose()`.
  - Move file (`draft-diff.ts`), projects (`folder-panel.tsx`), sideboard
    (`changes.ts`) and CatColab's gaios package (`compare.tsx`) to
    `repoForDraft`, then remove `descriptorFor`, `HandleDescriptor` and the
    selector's case in the provider. Keep `onRemap`: the history recorder
    uses it.
  - Join two copies of one document made concurrently (RFC 0002). I found
    no code for this: one `cloneUrl` wins, and the other copy is no longer
    read.

- [ ] **Main is a stored draft.** Replace `null` for main with main's draft
  URL everywhere: `type Overlay`, `MergeDoc` and `MergeEntry` sources and
  targets, `draftedFrom`, and the `draft` of journal messages, history
  groups and history entries.
  - The draft index gets `main`, and lists main in `drafts`. Main's journal
    moves from `DraftIndex.history` to main's draft (see `HasHistory` under
    RFC 0003).
  - The provider creates the draft index and main's draft when it's mounted
    on a root without one, not at the first `draft:create`.
  - When two draft indexes were made concurrently, join them (RFC 0002).
  - Existing roots: create main's draft and move the journal over. Stored
    journal records and groups say `draft: null` for main; read that as
    main.
  - `draft:delete` refuses main. `draft:rename` works on main.
  - Views that check for `null`: the drafts picker, compare, the sideboard,
    and CatColab's gaios package.

- [ ] **Merge drafts are drafts.** Replace `MergeDoc` with a `DraftDoc`
  whose `draftedFrom` is the target and whose `merge` record names the
  source and the heads of the latest pull.
  - The draft index lists merge drafts in `drafts`. Remove `merges` and
    `publishMerge`, and the preview case for unlisted merges. Existing
    merges need a migration, or are read as merge drafts pulled at the
    inputs' current heads.
  - The merge draft reads each document it hasn't written as the inputs
    merged at the pulled heads, not at their current heads. Its copies stop
    merging in new changes from the inputs on their own.
  - Add `pullMergeDraft`, `watchMergeDraft` and `repoForMergeInput`.
  - `acceptMergeDraft` returns `false` while the merge draft is behind, and
    no longer writes its own journal record (RFC 0003).
  - `createDraft` refuses a merge draft as `draftedFrom`.
  - Views: the drafts picker lists merge drafts as drafts, and the merge
    flow creates a merge draft, accepts it straight away when it has no
    conflicts, and asks before keeping it when it has some.

- [ ] **Loading status from automerge-repo.** Drop `LOAD_TIMEOUT_MS` in
  `OverlayProvider.ts` and set `status` from `findWithProgress` on the
  draft's document (RFC 0002).

## RFC 0003: History

- [ ] **`watchHistory` replaces `draft:history`.** Export it from the drafts
  package, built from `overlay-history.ts`, and move the drafts picker and
  history views to it.
- [ ] **The draft repo records history.** Move `history-recorder.ts` from
  the provider into the draft repo, so each draft repo records the edits
  made through it: in an isolated realm, and through `repoForDraft`. Today
  only the provider records, and only for the checked-out draft.
- [ ] **Collection heads replace points.** `at` becomes `collectionHeads`:
  the heads of the draft's collection journal (`UrlHeads`, or `null` for the
  current version). This covers the arguments of `checkout`,
  `watchCollection` and `repoForDraft`, the provider's `collection-heads`
  attribute, and `DraftContext.collectionHeads`. `HistoryEntry.id` becomes
  `endHeads`: the last record of each of the entry's groups. Links
  carry `heads=` instead of `at=<id>`; old links need to be read or dropped.
  RFC 0005's comparison follows: `Comparison.collectionHeads`,
  `compare-collection-heads` and `compare-heads=`.
- [ ] **Entries have start heads.** Add `HistoryEntry.startHeads`: the
  heads of the records the entry's records depend on, leaving out the
  entry's own, or empty for the entry with the collection journal's first
  record. The
  history view (`history.tsx`) compares an entry with the next older
  entry's `id`; compare `startHeads` with `endHeads` instead.
- [ ] **No derived history.** Remove the entries derived from documents'
  changes in `overlay-history.ts`, and the time-based reading of a point.
  History starts with the collection journal.
- [ ] **Complete first record.** Main's collection journal starts with a
  record of every document's heads in the collection, and the recorder
  stores a document's heads when it joins the collection. Existing journals
  need that first record added.
- [ ] **`HasHistory`.** Replace `HistoryRefs` and the optional `history`
  fields with `collectionJournalUrl` and `historyGroupsUrl` on every draft
  document, created with the draft.
- [ ] **Merge drafts have history.** A merge draft gets a collection journal
  and history groups, copied from the target's when it's created. The
  recorder records edits in merge drafts. Each pull merges the inputs'
  journals and groups in and writes a record in a group with `pull` set,
  which `watchHistory` never combines with others. Accepting merges the
  merge draft's journal and groups into the target's instead of writing a
  record, and the `merge` field of journal messages goes.
- [ ] **History view shows pulls.** `history.tsx` shows the first pull as
  the merge and later pulls as new changes, and, when `watchMergeDraft`
  reports the merge draft is behind, says so above the newest entry with a
  pull action.
- [ ] **No journal message.** `writeRecord` stops writing `JournalMessage`
  as the change message: nothing reads it. The draft still goes into the
  history group.

## RFC 0004: Merge conflicts

- [ ] **`watchConflicts` replaces `merge:conflicts`.** Export it from the
  drafts package, built from the provider's conflict code and `conflicts.ts`,
  and share one computation per draft repo and merge draft. It reads the
  inputs as of the latest pull with `repoForMergeInput`, and recomputes only
  when the merge draft changes. `acceptMergeDraft`
  finds conflicts itself and returns `false` while any is open. Move the
  views that subscribe to `merge:conflicts` to it: file (`draft-diff.ts`),
  projects (`header.tsx`) and sideboard (`changes.ts`). Then remove the
  selector.

## RFC 0005: Comparison

- [ ] **The draft repo holds the comparison.** Remove the compare provider
  (`packages/review/src/provider.ts`). The draft provider takes `compare`
  and `compare-collection-heads`, `DraftContext` gets `comparison`, and the
  drafts package exports `setComparison` and `clearComparison`.
  - `Comparison` names only B: `{ kind: "compare", draft, collectionHeads }`.
    The merge kind has `mergeDraft`, `source` and `target`, and applies
    whichever of the merge draft and its target is checked out. Views open
    before with `repoForMergeInput(repo, mergeDraft, "target")`.
  - The isolated-realm channel (RFC 0002) carries the comparison too.
  - Move the views that use `compare`, `compare:set` and `compare:clear`:
    comments (`hooks.ts`), file (`draft-diff.ts`), projects (`header.tsx`,
    `history.tsx`, `overlay-state.ts`, `project.tsx`), sideboard
    (`changes.ts`) and CatColab's gaios package (`compare.tsx`).
  - Laid-out compare modes (RFC 0006): mount B's draft provider with
    `compare` set to A, and swap `--compare-a` and `--compare-b` on slot B.
  - GAIOS links set the provider's attributes: `heads=` →
    `collection-heads`, `compare-heads=` → `compare-collection-heads`.
