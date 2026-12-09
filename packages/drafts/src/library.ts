import type { AutomergeUrl, DocHandle, Repo } from "@automerge/automerge-repo/slim";

import { createDraft, ensureWorkspace } from "./overlay-actions.js";
import { OverlayRepo, openOverlay } from "./overlay-repo.js";
import type { DraftDoc, HasWorkspace, Overlay } from "./overlay-types.js";
import { createHistoryRecorder } from "./providers/history-recorder.js";

/*
 * The drafts package as a library, for code that works with a project's
 * drafts without a draft provider around it: a worker, or a panel that makes
 * a draft without checking it out. It's registered as the `patchwork:library`
 * `gaios-drafts` (index.ts), and loaded with
 *
 *   (await getRegistry("patchwork:library").loadWhenReady("gaios-drafts")).module
 *
 * Nothing in it touches the DOM, so it loads in a worker. It takes the base
 * repo, never a draft repo: the drafts' own bookkeeping isn't read through a
 * draft.
 *
 * `LIBRARY_VERSION` goes up when something here changes in a way a caller
 * would notice.
 */

export const LIBRARY_VERSION = 1;

export { OverlayRepo, openOverlay, baseRepo } from "./overlay-repo.js";
export {
  createDraft,
  deleteOverlay,
  ensureWorkspace,
  findWorkspace,
  renameDraft,
} from "./overlay-actions.js";
export { createHistoryRecorder } from "./providers/history-recorder.js";
export { isDraftDoc, isMergeDoc } from "./overlay-types.js";
export type {
  DraftDoc,
  HasWorkspace,
  Member,
  MergeDoc,
  Overlay,
  Workspace,
} from "./overlay-types.js";

/** A repo on one draft of a project, and how to let it go. */
export type DraftRepo = {
  /** reads and writes `draft`'s version of the project's documents, and everything else as it is */
  repo: OverlayRepo;
  dispose(): void;
};

/**
 * A repo that stays on `draft` (main when null) of the project at `root`, as
 * a draft provider's repo is on the checked-out draft: the first write to one
 * of the project's documents copies it into the draft, and writes to anything
 * else land on the document itself. It resolves once the project has been
 * walked, so it knows which is which.
 *
 * With `author`, edits made through it are recorded in the draft's history,
 * as the provider records the page's own: one record per change this repo's
 * actor makes, with `author()` as who made it. Without it nothing is
 * recorded.
 */
export async function openDraftRepo(
  base: Repo,
  root: AutomergeUrl,
  draft: Overlay,
  options: { author?: () => AutomergeUrl | undefined } = {}
): Promise<DraftRepo> {
  const checkout = await openOverlay(base, draft);
  if (checkout?.kind === "merge") throw new Error(`[drafts] ${draft} is a merge, not a draft`);
  const repo = new OverlayRepo(base);
  repo.setRoot(root);
  await repo.checkout(checkout);
  // Until the project has been walked, every write copies (it can't tell
  // what's in the project yet). Wait, so what's written where is settled.
  await repo.members();
  const author = options.author;
  const recorder = author
    ? createHistoryRecorder({
        repo: base,
        overlayRepo: repo,
        workspace: async () => ensureWorkspace(base, await base.find<HasWorkspace>(root)),
        author,
      })
    : null;
  return {
    repo,
    dispose() {
      recorder?.dispose();
      repo.dispose();
    },
  };
}

/**
 * A new draft of `parent` (main when null) of the project at `root`, named
 * `name`, with `fields` written on it beside the drafts' own (an agent's
 * session, say). Nothing is checked out. Returns its url.
 */
export async function createNamedDraft(
  base: Repo,
  root: AutomergeUrl,
  parent: Overlay,
  name: string,
  fields: Partial<Pick<DraftDoc, "agent">> = {}
): Promise<AutomergeUrl> {
  const rootHandle: DocHandle<HasWorkspace> = await base.find<HasWorkspace>(root);
  const url = await createDraft(base, rootHandle, parent);
  const handle = await base.find<DraftDoc>(url);
  handle.change((d) => {
    const trimmed = name.trim();
    if (trimmed) d.name = trimmed;
    if (fields.agent) d.agent = fields.agent;
  });
  return url;
}
