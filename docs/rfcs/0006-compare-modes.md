# RFC 0006: Compare modes

## Summary

This RFC adds the `patchwork:compare-mode` plugin type. A compare mode is a
way to show two versions of a document, such as side by side, stacked, onion
skin, or swipe. A mode either lays out two views itself, one for each
version, or is drawn by a view that says it supports it. The RFC also
defines the `compare-mode:view` selector, which a view uses to ask which
mode to draw, and the selectors that a host uses to share mode choices and
options across panels.

## Motivation

Different datatypes need different ways to show two versions. Text reads
best with changes marked inline. Images are easier to compare in onion skin
or swipe. Many datatypes have no special support, but can still be shown in
two views next to each other.

The choice of mode is display state, separate from which two versions are
compared (RFC 0005). The previous interface mixed the two in
`compare:view`, and the list of modes was fixed in the host.

With a plugin type:

- A package can add a mode, and every view that supports it gets it.
- A mode that only lays out two views, such as side by side, works for any
  view without changes to that view.
- A view can turn modes off, or say that it draws a mode itself.

## Terms

| Term | Meaning |
|---|---|
| compare mode | A way to show two versions of a document. Registered as a `patchwork:compare-mode` plugin. |
| laid-out mode | A mode with `compose`. The host puts a view of each version in a slot, and the mode arranges the slots. |
| drawn mode | A mode that a view draws itself, inside one view. A mode without `compose` is always drawn. |
| slot | The element that holds one version's view in a laid-out mode. |
| panel | The host element that shows one document and answers `compare-mode:view` for it. |
| options | A mode's settings, such as the swipe position or the onion skin mix. |
| scope | Whether a mode's options are shared by every panel (`workspace`) or kept per panel (`panel`). |

## Interface

### Plugin type

```ts
type CompareModeDescription = PluginDescription & {
  type: "patchwork:compare-mode"
  id: string
  name: string
  icon: string                    // the URL of an SVG file
  default?: boolean               // offered to every view unless the view turns it off
}

// What the plugin loads.
type CompareModeImplementation<O = unknown> = {
  options?: O                     // the initial options
  scope?: "workspace" | "panel"   // default: "panel"
  // Arranges the two slots. When absent, a view draws the mode.
  compose?(slots: Slots, options: Options<O>, versions?: Versions): () => void
  // Renders the mode's controls into `element`.
  controls?(element: HTMLElement, options: Options<O>, versions?: Versions): () => void
}

// The two slots, children of one grid element. A is the version worked on,
// B the version it's compared with.
type Slots = { a: HTMLElement; b: HTMLElement }

// What the host calls the two versions, and the color it marks each with.
type Versions = { a: Version; b: Version }
type Version = { name: string; color?: string }

type Options<O> = {
  current(): O
  set(next: O): void
  subscribe(listener: (options: O) => void): () => void   // returns an unsubscribe function
}
```

`compose` and `controls` return a cleanup function. `compose` must restore
any styles it changed on the slots and their parent.

### Selector for views

The panel that shows a document answers:

| Selector | Kind | Answer |
|---|---|---|
| `compare-mode:view { modes?, draws?, collapses?, prefers? }` | stream | `{ mode, options } \| null` |

```ts
type CompareSelector = {
  type: "compare-mode:view"
  modes?: Record<string, boolean>   // turns modes on or off for this view, by ID
  draws?: string[]                  // laid-out modes that this view draws itself
  collapses?: string[]              // modes in which this view can hide unchanged content
  prefers?: string                  // the mode to start in
}

// The mode to draw and its options, or null when nothing is compared.
type CompareView = { mode: string; options: unknown } | null
```

### Selectors for hosts

In GAIOS, the frame owns the header and its mode picker, and the root's tool
owns the panels. The frame answers these selectors for the root's tool, so
that a mode picked in the header applies to every panel:

| Selector | Kind | Answer |
|---|---|---|
| `compare-mode:picked` | stream | `{ mode, count } \| null`: the mode last picked for every panel |
| `compare-mode:options { mode, defaults }` | stream | The options of a mode with `scope: "workspace"` |
| `compare-mode:set-options { mode, value }` | command | `true` |
| `compare-mode:report { offered, inUse }` | command | `true` |

`count` increases with each pick, so picking the same mode again is a new
value. `compare-mode:report` tells the frame which modes, by ID, the panels
offer and which they're in, so the header can show them.

## Behavior

### Which modes a view is offered

A mode is offered to a view when both of these are true:

1. It's turned on: `modes[id]` if the view sets it, or else the mode's
   `default`, or else off.
2. It can be shown: it has `compose`, or the view draws it. A view draws a
   mode without `compose` when it sets `modes[id]` to `true`. A view draws a
   mode with `compose` when the mode is in `draws`.

### Which mode a panel uses

The panel uses the first of these that is offered:

1. The mode picked for this panel.
2. The mode last picked for every panel (`compare-mode:picked`).
3. The view's `prefers`.
4. `side-by-side`.
5. The first offered mode.

### Laid-out and drawn modes

- **Laid-out mode:** the panel puts A's view in slot A and B's view in slot
  B, and calls `compose`. B's view is inside a draft provider checked out
  on B and compared with A (RFC 0005). Both views are told the mode, so each can mark the
  differences in its own document.
- **Drawn mode:** the panel shows only A's view, and tells it the mode. The
  view opens B's version itself (RFC 0005) and draws both.
- A view that doesn't send `compare-mode:view` within 1.5 seconds is laid out
  in the panel's mode, so views that know nothing about compare modes still
  get side by side.

### What a view is told

- Only the document's own views are told the mode: A's view, and B's view in
  a laid-out mode. A view nested inside B's view is told `null`, because it
  isn't comparing anything.
- In a mode listed in `collapses`, the options also include `collapsed`, a
  boolean that says whether to hide unchanged content. The host controls it.
- The answer is pushed again when the mode or its options change.

### Options and scope

- Options start as a copy of the implementation's `options`.
- With `scope: "panel"`, each panel has its own options, and the mode's
  controls show with the panel's controls.
- With `scope: "workspace"`, every panel shares one set of options, and the
  controls show with the workspace's controls. Onion skin uses this, so one
  mix applies to every open document.

### Registered modes

The compare-modes package registers these modes:

| ID | Name | Default | Kind | Options |
|---|---|---|---|---|
| `side-by-side` | Side by side | Yes | Laid out | None |
| `stacked` | Stacked | Yes | Laid out | None |
| `onion-skin` | Onion skin | No | Laid out | The mix, `scope: "workspace"` |
| `swipe` | Swipe | No | Laid out | The swipe position |
| `inline` | Combined | No | Drawn | None |

For example, the image viewer turns on `onion-skin` and `swipe` and prefers
`onion-skin`. The text editor turns on `inline`, `side-by-side`, and
`stacked`, draws `side-by-side` itself, and prefers `inline`.

## Alternatives considered

**A fixed list of modes in the host.** This was the previous design. A new
mode needed a change to the host, and a view couldn't say which modes it
supports.

**Every mode drawn by the view.** Then every view would have to implement
side by side and stacked. Laid-out modes give every view these modes
without changes.

**Pass the mode with the comparison.** The mode is display state for one
panel, or for the workspace. The comparison is the same for every panel.
Keeping them in separate selectors means a change of mode doesn't affect
what's compared.

## Open questions

- The host selectors (`compare-mode:picked`, `compare-mode:options`,
  `compare-mode:set-options`, `compare-mode:report`) are the previous
  `workspace:compare*` messages, renamed. They haven't been simplified yet.
- Should `collapsed` be a separate field of the answer instead of a field
  added to the mode's options?
- Should a view be able to provide a mode, for example a datatype-specific
  mode registered by the same package?

## Implementation

- Plugin type and modes: [packages/compare-modes/src/types.ts](../../packages/compare-modes/src/types.ts),
  [packages/compare-modes/src/modes.ts](../../packages/compare-modes/src/modes.ts)
- Panel: [packages/projects/src/panel.tsx](../../packages/projects/src/panel.tsx),
  [packages/projects/src/compare.ts](../../packages/projects/src/compare.ts)
- Host selectors: [packages/projects/src/workspace.ts](../../packages/projects/src/workspace.ts)
- Views: [packages/file/src/components/ImageFileViewer.tsx](../../packages/file/src/components/ImageFileViewer.tsx),
  [packages/file/src/components/draft-diff.ts](../../packages/file/src/components/draft-diff.ts)
