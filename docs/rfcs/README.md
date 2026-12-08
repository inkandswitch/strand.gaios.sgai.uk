# RFCs

These RFCs describe the interfaces that GAIOS adds to Patchwork. Each RFC
covers one interface that a package can implement or call: a plugin type, a
provider and its selectors, or a stored document format. Changes that only
affect the GAIOS user interface are not covered.

| RFC | Title | Interface |
|---|---|---|
| [0001](0001-document-children.md) | Document children | `patchwork:children` plugin type |
| [0002](0002-drafts.md) | Drafts and merges | Draft provider, draft helpers, draft index, draft and merge draft documents |
| [0003](0003-history.md) | History | Collection journal and history groups documents, `watchHistory`, collection heads |
| [0004](0004-merge-conflicts.md) | Merge conflicts | `patchwork:merge-conflicts` plugin type, `merge:conflicts` selector |
| [0005](0005-comparison.md) | Comparison | Compare provider, how a view shows two versions |
| [0006](0006-compare-modes.md) | Compare modes | `patchwork:compare-mode` plugin type, `compare-mode:*` selectors |
| [0007](0007-comment-references.md) | Comment references | `patchwork:ref-view` plugin type, `comments:create`, `patchwork:show-comments` |

The RFCs build on each other in this order. RFC 0002 depends on RFC 0001,
and RFCs 0003 to 0006 depend on RFC 0002.

## Status

All seven interfaces are implemented in this repository, and the RFCs
describe them so that they can be reviewed and moved into
patchwork-pkg-base. Some RFCs name things differently from the code, or
place them elsewhere: overlay is now draft, workspace is draft index, and
member is one of the collection's documents. [todo.md](todo.md) lists what the
code still has to change.

## Sections

Each RFC has these sections:

- **Summary**: what the interface is, in one paragraph.
- **Motivation**: the problem it solves.
- **Terms**: the terms the RFC uses. Each term has one meaning across all
  RFCs.
- **Interface**: the types, plugin descriptions, and selectors.
- **Behavior**: what an implementation must do.
- **Alternatives considered**: other designs and why they were not chosen.
- **Open questions**: what is not decided yet.
- **Implementation**: where the code is.

## Shared terms

These terms are used in more than one RFC.

| Term | Meaning |
|---|---|
| selector | The object a component sends in a `patchwork:subscribe` event. Its `type` field names the request. |
| stream | A selector that the provider answers with a value, and answers again each time the value changes. |
| command | A selector that the provider answers once. A command that fails answers `null`. |
| root | The document a collection starts from, and that a draft provider is mounted on. |
| collection | A root and every document reachable from it through `patchwork:children` plugins (RFC 0001). In GAIOS, a project. |
| draft | A version of a collection that can be checked out and edited. A merge draft reads as one draft merged into another (RFC 0002). |
| main | The draft whose documents are the collection's documents themselves (RFC 0002). |
| version | One of the collection's documents, or all of them, as one draft reads them. |
| collection heads | A state of a collection in a draft's history, named by heads of the draft's collection journal (RFC 0003). |
