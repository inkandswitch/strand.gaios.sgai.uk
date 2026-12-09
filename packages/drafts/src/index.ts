import type { Plugin } from "@inkandswitch/patchwork-plugins";

export const plugins: Plugin<any>[] = [
  {
    type: "patchwork:component",
    id: "patchwork-overlay-provider",
    name: "Overlay Provider",
    async load() {
      const { OverlayProvider } = await import("./providers/OverlayProvider.js");
      return OverlayProvider;
    },
  },
  {
    type: "patchwork:datatype",
    id: "patchwork:draft",
    name: "Draft",
    async load() {
      const { DraftDatatype } = await import("./DraftDatatype.js");
      return DraftDatatype;
    },
    unlisted: true,
  },
  {
    // The helpers, for code with no draft provider around it (library.ts).
    type: "patchwork:library",
    id: "gaios-drafts",
    name: "Drafts",
    async load() {
      return await import("./library.js");
    },
  },
];

export type {
  At,
  CloneEntry,
  DraftDoc,
  DraftEntry,
  HistoryEntry,
  Member,
  MergeDoc,
  MergeEntry,
  Overlay,
  OverlaysState,
  OverlayStatus,
} from "./overlay-types.js";
export { isDraftDoc, isMergeDoc } from "./overlay-types.js";
