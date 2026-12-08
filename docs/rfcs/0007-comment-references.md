# RFC 0007: Comment references

## Summary

This RFC adds the `patchwork:ref-view` plugin type, the `comments:create`
selector, and the `patchwork:show-comments` event. A `patchwork:ref-view`
plugin describes and previews what a comment thread refers to, such as a
range of text or a region of an image, so that a comments sidebar can list
threads across a collection, including threads on documents that aren't open.
`comments:create` lets any tool start a thread, and `patchwork:show-comments`
lets any tool open the sidebar on a thread.

## Motivation

A comment thread stores refs: Automerge URLs that point into a document,
such as a range of text (a sub-handle with two cursors) or an image region.
Only the tool that created a ref knows how to show it, and that tool is only
running while its document is open.

GAIOS shows the comments of a whole collection, or of the documents that are
visible, in one sidebar. For each thread, the sidebar needs to say what the
thread is about, for example a quote of the commented text or a thumbnail of
the image region, without opening the document's tool. It also needs to
hide threads whose target was deleted.

Tools also need a way to start a thread and to show a thread in the
sidebar, without depending on the sidebar's package.

## Terms

| Term | Meaning |
|---|---|
| thread | A `CommentThread`: a list of comments, and the refs they're about. |
| ref | An Automerge URL in a thread's `refs`. A ref is the bare URL of a document for a comment on the whole document, or a URL with a path for a comment on part of it. |
| commented document | The document a ref points into: the ref's URL without its path or heads. |
| ref view | A `patchwork:ref-view` plugin. It describes and previews the refs into documents of one datatype. |

## Interface

### Plugin type

```ts
type RefViewDescription = PluginDescription & {
  type: "patchwork:ref-view"
  supportedDatatypes: string[]
}

// What the plugin loads.
type RefView = {
  // One line that names the target. `refs` are the thread's refs into `doc`,
  // as handles. Answer null when the target is gone, and false to hide the
  // thread.
  describe(refs: DocHandle<unknown>[], doc: DocHandle<unknown>): string | null | false
  // Draws a small preview, about 44 × 28 pixels, into `element`.
  // Returns a cleanup function.
  thumbnail?(refs: DocHandle<unknown>[], doc: DocHandle<unknown>, element: HTMLElement): () => void
}
```

### Selector and event

| Name | Kind | Sent by | Answered by | Meaning |
|---|---|---|---|---|
| `comments:create { refs }` | command | Any tool | The frame | Starts a thread about `refs`. Answers the thread's URL, or `null`. |
| `patchwork:show-comments` | DOM event | Any tool | The frame | Opens the comments sidebar on `detail.threadUrl`. |

`patchwork:show-comments` is a `CustomEvent` with `bubbles: true` and
`composed: true`:

```ts
element.dispatchEvent(
  new CustomEvent("patchwork:show-comments", {
    bubbles: true,
    composed: true,
    detail: { threadUrl },
  })
)
```

## Behavior

### Finding and using a ref view

- The sidebar picks the ref view by the commented document's
  `@patchwork.type`. If several ref views support the type, it uses the
  first.
- The sidebar resolves each ref with `repo.find` and passes the handles to
  `describe`. Refs that are bare document URLs are a comment on the whole
  document and aren't passed to a ref view. The sidebar labels these threads
  "Whole document".
- `describe` must return without waiting. It reads the handles it's given.
- If `describe` returns `null`, the sidebar shows the thread as removed. If
  it returns `false`, the sidebar doesn't list the thread.
- `thumbnail` is optional. When it's absent, the sidebar shows only the
  description.
- If `describe` throws, or no ref view supports the datatype, the sidebar
  uses a default description:
  - A ref to a text range: a quote of the text.
  - A ref to an empty range, or to a document that's gone: "Removed".
  - Any other ref: "Part of the document", or "N parts".
- Loaded ref views are cached by datatype. The cache is cleared when the
  registry changes.

### Starting a thread

`comments:create { refs }` asks the frame to create a thread about `refs`.
In GAIOS, the frame:

1. Stores the thread in the collection's root document, under
   `@comments.threads`, through the checked-out draft's repo. Every
   thread in a collection is kept there, whichever document it's about.
2. Adds a draft comment by the signed-in contact.
3. Opens the comments sidebar on the thread.
4. Answers the thread's URL.

It answers `null` if it can't create a thread.

### Showing a thread

A tool dispatches `patchwork:show-comments` from its element to show a
thread, for example when a person clicks a comment marker. The event bubbles
to the frame, which opens the sidebar on that thread. Sending the event for
the same thread again is treated as a new request.

### Registered ref views

The file package registers `file-ref` for the `file` datatype. It describes
and previews an image pin or region, or a quote of a range of text.

## Alternatives considered

**Store a description with the thread.** A stored description goes out of
date when the target is edited, and can't say when the target was deleted.
A ref view reads the target as it is now.

**Store each thread in the commented document.** This is how
patchwork-pkg-base stores threads. Listing every thread in a collection then
means opening every document. Storing all threads in the root document makes
the collection's comments one read. The refs still point into each document.

**Let the sidebar open each document's tool to describe refs.** That loads a
full tool for every commented document, and doesn't work for documents that
no tool currently shows.

## Open questions

- `RefViewDescription` in the code doesn't include its `type` field. It
  should, to match the other plugin types.
- Should `describe` be allowed to return a promise, for datatypes that need
  to load other documents to describe a ref?
- The frame writes threads through the checked-out draft's repo
  (RFC 0002). A thread started in a draft is stored in the draft's copy of
  the root document, and reaches main only when the draft is merged. Should
  comments follow drafts like this, or always be stored on main?

## Implementation

- Ref views: [packages/comments/src/refs.ts](../../packages/comments/src/refs.ts)
- Event and selector names: [packages/comments/src/context.ts](../../packages/comments/src/context.ts)
- Frame: [packages/projects/src/comments.tsx](../../packages/projects/src/comments.tsx)
- File ref view: [packages/file/src/ref-view.ts](../../packages/file/src/ref-view.ts),
  registered in [packages/file/src/index.ts](../../packages/file/src/index.ts)
- Tool side: [packages/file/src/components/comments/threads.ts](../../packages/file/src/components/comments/threads.ts)
