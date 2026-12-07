# RFC 0001: Document children

## Summary

This RFC adds the `patchwork:children` plugin type. A package registers a
`patchwork:children` plugin for a datatype to list the documents that are part of the document.
The children package defines the plugin type and provides the walk,
`watchDocTree`, which finds all of a root's documents.

## Motivation

Currently we have no generic way to answer the question what are the children of a given document. Two examples where this is problematic:

**sidebar** renders a tree view of the root folder. It hardcodes the folder datatype as the only document that has children. Other documents like a tldraw can't expose shapes as children in the hierarchy. 

**drafts** when you create a draft we clone the document but we also need to clone the children that are part of the document. Right now we don't know what the children are so we clone any document that's loaded within the context of the document. This is very fragile because if a document isn't rendered it doesn't get cloned. There are also many contextual documents like the contact that shouldn't be cloned so currently we have to add explicit exceptions for these documents.



## Terms

| Term | Meaning |
|---|---|
| child | A document that belongs to another document, as that document's `patchwork:children` plugin reports it. |
| walk | Visiting a root's documents: the root, its children, their children, and so on. |

## Interface

```ts
type ChildrenDescription = PluginDescription & {
  type: "patchwork:children"
  // The datatypes this plugin answers for. "*" answers for every datatype.
  datatypes: string[]
}

// What the plugin loads: the children of `doc`, in order.
type ChildrenOf = (doc: unknown) => AutomergeUrl[]

// One of the documents the walk found.
type DocEntry = {
  url: AutomergeUrl
  heads: UrlHeads                 // the version the walk read
  parent: AutomergeUrl | null     // the document it was reached from; null for the root
}
```

A package registers the plugin like any other plugin:

```js
{
  type: "patchwork:children",
  id: "folder-children",
  name: "Folder children",
  datatypes: ["folder"],
  async load() {
    const { folderChildren } = await import("./children.js")
    return folderChildren
  },
}
```

`ChildrenOf` receives the document's contents, not a handle. It must be a
pure function of those contents: it doesn't load other documents and it has
no side effects.

## Behavior

### What a plugin returns

- Return only documents that belong to `doc`. Don't return documents that
  `doc` only refers to, such as contacts, accounts, tools, or comment
  threads.
- A child is a document, not a version of it. The walk removes any path or
  heads from the URLs a plugin returns, and skips values that aren't valid
  Automerge URLs.
- Return children in the order the datatype shows them. The walk keeps this
  order.
- If a plugin throws, the walk logs a warning and continues without that
  plugin's children.

### How the walk works

The children package provides `watchDocTree(root, open, onChange)`, which
walks from `root` and keeps the result current:

1. The walk opens each document with `open`, finds the plugins whose
   `datatypes` include the document's `@patchwork.type` or `"*"`, and calls
   each one. If several plugins answer for a document, the walk uses the
   children of all of them, without duplicates.
2. The first path to a document wins. Each document appears once, and a
   cycle ends where it returns to a document already visited.
3. A document that fails to load is a leaf.
4. The walk watches every document it found. When one changes, or a
   `patchwork:children` plugin is registered or removed, the walk runs again
   after 50 ms. `onChange` is called when the set of documents or their
   heads change.
5. The result is a `DocEntry` for each document: the root first, then the
   others depth-first in child order.

The caller decides how documents are opened. The draft provider (RFC 0002)
passes an `open` function that reads through the checked-out draft, so the
walk finds the documents as that draft has them. In a merge, for example,
the walk sees a file that only the merge's source added.

### Registered plugins

The folder package registers the two plugins that exist today:

| Plugin | Datatypes | Children |
|---|---|---|
| `folder-children` | `folder` | The URL of each entry in `docs`, in order. |
| `directory-children` | `directory` (pushwork) | The URL in each key that isn't reserved, at every depth. |

## Alternatives considered

**Children carry their datatype.** An earlier version returned
`{ url, type }` for each child, so the walk could skip loading documents
whose datatype has no plugin. The draft provider now loads every document to
read its heads anyway, so the type field didn't save any loading and was
removed.

**A method on the datatype.** `children` could be a method of
`DatatypeImplementation`. A separate plugin type lets a package add children
for a datatype it doesn't own, such as pushwork's `directory`, without
changing that datatype.

**The walk in the drafts package.** The draft provider was the first code
to walk the tree, so the plugin type and the walk started as a module in the
drafts package (`children.ts`). But the sidebar needs the same walk to show
a document's children, and nothing about the walk is specific to drafts. In
the children package, a package that needs a root's documents depends on
the children package alone. A datatype's package still registers its plugin
by type name and imports nothing.

## Open questions

- Should a plugin be able to return children that load lazily, so a walk of
  a large tree doesn't open every document?
- Should `ChildrenOf` receive the handle, so a plugin can read a document's
  history or metadata?

## Implementation

- Plugin type and walk: [packages/drafts/src/children.ts](../../packages/drafts/src/children.ts),
  to move to the children package (see [todo.md](todo.md))
- Folder and directory plugins: [packages/folder/src/children.js](../../packages/folder/src/children.js),
  registered in [packages/folder/src/index.js](../../packages/folder/src/index.js)
