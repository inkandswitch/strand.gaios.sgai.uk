# RFC todos

Where the code doesn't yet do what an RFC describes, and what to change.

## RFC 0001: Document children

The RFC puts the `patchwork:children` plugin type and the walk
(`watchDocTree`) in a children package. They're still a module of the drafts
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
  (`childrenOf`), not a full `watchDocTree` walk.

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
  - `type Overlay` → `DraftRef`; `OverlaysState` → `DraftsState`
  - Selectors: `overlays` → `drafts`, `overlay:checkout` →
    `draft:checkout`, `overlay:delete` → `draft:delete`, `overlay:members` →
    `draft:documents`, `overlay:history` → `draft:history`
  - The `overlay` argument of `repo:handle-descriptor` and `compare:set` →
    `draft`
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
- [ ] **preview and pull request → unpublished and published merge.** Only
  wording in the code and UI. `MergeEntry.published` stays.
- [ ] Every view that uses these selectors: projects, review, file, sideboard,
  comments, and CatColab's gaios package (`compare.tsx` uses `overlays`,
  `overlay:members` and `repo:handle-descriptor { overlay }`).
