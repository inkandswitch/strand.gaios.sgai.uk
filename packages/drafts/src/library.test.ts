import { beforeAll, describe, expect, it } from "vitest";
import { Automerge } from "@automerge/automerge-repo/slim";
import { Repo, initSubduction, type AutomergeUrl } from "@automerge/automerge-repo";
import { getRegistry } from "@inkandswitch/patchwork-plugins";

import { createNamedDraft, openDraftRepo } from "./library.js";
import type { DraftDoc, JournalDoc, Workspace } from "./overlay-types.js";

type Note = { "@patchwork": { type: "note" }; text: string };
type Folder = { "@patchwork": { type: "folder"; workspaceUrl?: AutomergeUrl }; docs: AutomergeUrl[] };

beforeAll(() => {
  initSubduction();
  getRegistry("patchwork:children").register(
    {
      type: "patchwork:children",
      id: "test-folder-children",
      name: "Folder children",
      datatypes: ["folder"],
      load: async () => (doc: Folder) => doc.docs,
    } as never,
    "test"
  );
});

function project() {
  const repo = new Repo();
  const note = repo.create<Note>({ "@patchwork": { type: "note" }, text: "main" });
  const outside = repo.create<Note>({ "@patchwork": { type: "note" }, text: "outside" });
  const root = repo.create<Folder>({ "@patchwork": { type: "folder" }, docs: [note.url] });
  return { repo, note, outside, root };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

describe("the drafts library", () => {
  it("makes a named draft without checking it out", async () => {
    const { repo, root } = project();
    const session = "automerge:session" as AutomergeUrl;
    const draft = await createNamedDraft(repo, root.url, null, "Agent: tidy up", { agent: session });
    const doc = (await repo.find<DraftDoc>(draft)).doc();
    expect(doc.name).toBe("Agent: tidy up");
    expect(doc.agent).toBe(session);
    expect(doc.parent).toBeNull();
    const workspace = await repo.find<Workspace>(root.doc()["@patchwork"].workspaceUrl!);
    expect(workspace.doc().drafts).toContain(draft);
  });

  it("writes the project's documents into the draft, and others where they are", async () => {
    const { repo, note, outside, root } = project();
    const draft = await createNamedDraft(repo, root.url, null, "Agent");
    const { repo: drafted, dispose } = await openDraftRepo(repo, root.url, draft);

    const inDraft = await drafted.find<Note>(note.url);
    expect(inDraft.url).toBe(note.url);
    inDraft.change((d) => {
      d.text = "drafted";
    });
    (await drafted.find<Note>(outside.url)).change((d) => {
      d.text = "changed";
    });
    await settle();

    expect(note.doc().text).toBe("main");
    expect(outside.doc().text).toBe("changed");
    const clone = (await repo.find<DraftDoc>(draft)).doc().clones[note.url]?.cloneUrl;
    expect(clone).toBeDefined();
    expect((await repo.find<Note>(clone!)).doc().text).toBe("drafted");
    dispose();
  });

  it("records its edits in the draft's history, by the author it's given", async () => {
    const { repo, note, root } = project();
    const draft = await createNamedDraft(repo, root.url, null, "Agent");
    const author = "automerge:agent-contact" as AutomergeUrl;
    const { repo: drafted, dispose } = await openDraftRepo(repo, root.url, draft, {
      author: () => author,
    });
    (await drafted.find<Note>(note.url)).change((d) => {
      d.text = "drafted";
    });
    await settle();

    const refs = (await repo.find<DraftDoc>(draft)).doc().history!;
    const journal = (await repo.find<JournalDoc>(refs.journal)).doc();
    const records = Automerge.getChangesMetaSince(journal as Automerge.Doc<unknown>, []).filter(
      (change) => change.message
    );
    expect(records).toHaveLength(1);
    expect(JSON.parse(records[0].message!).draft).toBe(draft);
    expect(Object.values(journal.authors)).toContain(author);
    dispose();
  });
});
