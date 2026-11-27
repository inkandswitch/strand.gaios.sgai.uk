// Instrument bench/agents/merge/dist with counters (globalThis.__probe).
//   node instrument.mjs            probes only
//   node instrument.mjs fix1,fix2  probes plus proof patches (see FIXES)
// Always starts from the pristine copies in ./orig (made on first run).
import {readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync} from "node:fs"
import {dirname, join} from "node:path"
const here = dirname(new URL(import.meta.url).pathname)
const dist = join(here, "dist")
const fixes = new Set((process.argv[2] ?? "").split(",").filter(Boolean))

const PROBE = `
const __P = (globalThis.__probe ??= (() => {
  const p = {c: {}, ms: {}, inflight: {}, maxIn: {}, last: 0};
  const dump = () => {
    p.last = performance.now();
    const ms = Object.fromEntries(Object.entries(p.ms).map(([k, v]) => [k, Math.round(v)]));
    console.log("__probe " + Math.round(p.last) + " " + JSON.stringify({c: p.c, ms, maxIn: p.maxIn}));
  };
  p.dump = dump;
  p.n = (k, d = 1) => { p.c[k] = (p.c[k] | 0) + d; if (performance.now() - p.last > 2000) dump(); };
  p.add = (k, t) => { p.ms[k] = (p.ms[k] || 0) + t; };
  p.t = (k, f) => { const t = performance.now(); try { return f(); } finally { p.add(k, performance.now() - t); p.n(k); } };
  p.ta = async (k, f) => {
    p.inflight[k] = (p.inflight[k] | 0) + 1; p.maxIn[k] = Math.max(p.maxIn[k] | 0, p.inflight[k]);
    const t = performance.now();
    try { return await f(); } finally { p.inflight[k]--; p.add(k, performance.now() - t); p.n(k); }
  };
  let s = ""; setInterval(() => { const x = JSON.stringify(p.c); if (x !== s) { s = x; dump(); } }, 2000);
  return p;
})());
`

function patch(rel, edits) {
	const file = join(dist, rel), orig = join(here, "orig", rel)
	if (!existsSync(orig)) { mkdirSync(dirname(orig), {recursive: true}); copyFileSync(file, orig) }
	let src = readFileSync(orig, "utf8")
	for (const [from, to, tag] of edits) {
		if (tag && !fixes.has(tag)) continue
		const n = src.split(from).length - 1
		if (n !== 1) throw new Error(`${rel}: ${n} matches for ${JSON.stringify(from.slice(0, 80))}`)
		src = src.replace(from, () => to)
	}
	writeFileSync(file, src)
	console.log("patched", rel)
}

const wrapSync = (sig, name, args, key = `"${name}"`) => [
	`function ${name}(${sig}) {`,
	`function ${name}(${sig}) { return __P.t(${key}, () => ${name}__raw(${args})); }\nfunction ${name}__raw(${sig}) {`,
]
const wrapAsync = (sig, name, args) => [
	`async function ${name}(${sig}) {`,
	`async function ${name}(${sig}) { return __P.ta("${name}", () => ${name}__raw(${args})); }\nasync function ${name}__raw(${sig}) {`,
]


// More probes, then the proof patches (applied only when named on the command line).
const MORE_DRAFTS = [
	[`        const targetDoc = (await target.find(member.url)).doc();
        const mergedDoc = (await merged.find(member.url)).doc();`, `        const targetDoc = (await target.find(member.url)).doc();
        const __sh = Automerge.getHeads(sourceDoc), __th = Automerge.getHeads(targetDoc);
        const __kind = Automerge.hasHeads(targetDoc, __sh) ? "sourceInTarget" : Automerge.hasHeads(sourceDoc, __th) ? "targetInSource" : "diverged";
        __P.n("conflictsOf." + __kind);
        /*SKIP*/
        const mergedDoc = (await merged.find(member.url)).doc();`],
	[`        if (!found.length) continue;
        out[member.url]`, `        __P.n("conflicts.found", found.length);
        if (!found.length) continue;
        out[member.url]`],
	[`  const since = changesSince(merged, base);`, `  const since = changesSince(merged, base);\n  __P.n("conflictState.since", since.length);`],
	[`    patches = Automerge.diff(doc, change.deps, [change.hash]);
  } catch {
    return false;
  }`, `    patches = __P.t("touches.diff", () => Automerge.diff(doc, change.deps, [change.hash]));
  } catch {
    return false;
  }
  __P.n("touches.patches", patches.length);`],
	[`    const then = Automerge.view(doc, [change.hash]);
    const length = textOf(get(then, path))?.length ?? 0;`, `    const then = __P.t("positionIn.view", () => /*VIEW*/Automerge.view(doc, [change.hash]));
    const length = __P.t("positionIn.length", () => textOf(get(then, path))?.length ?? 0);`],
	[`    const range = rangeOf(doc, at);
    if (position >= range.from`, `    const range = __P.t("touches.rangeOf", () => /*RANGE*/rangeOf(doc, at));
    if (position >= range.from`],

	// fix "skip": a member only one side changed can't conflict
	[`        /*SKIP*/`, `        if (__kind !== "diverged") continue;`, "skip"],

	// fix "share": one conflicts computation per merge, whoever asks
	[`            if (!live || !merge) return;
            const conflicts = await conflictsOf(merge);
            const key = JSON.stringify(conflicts);`, `            if (!live || !merge) return;
            const conflicts = await sharedConflicts(merge);
            const key = JSON.stringify(conflicts);`, "share"],
	[`            __P.n("mergeConflicts.soon");
            clearTimeout(timer);`, `            __P.n("mergeConflicts.soon");
            scc().delete(url);
            clearTimeout(timer);`, "share"],
	[`  function readerFor(overlay, at) {`, `  // hoisted: the provider returns before code after it runs
  function scc() { return scc.m ??= new Map(); }
  function sharedConflicts(merge) {
    const sharedConflictsCache = scc();
    let p = sharedConflictsCache.get(merge.url);
    if (p) { __P.n("conflicts.shared"); return p; }
    p = conflictsOf(merge);
    sharedConflictsCache.set(merge.url, p);
    p.catch(() => sharedConflictsCache.get(merge.url) === p && sharedConflictsCache.delete(merge.url));
    return p;
  }
  function readerFor(overlay, at) {`, "share"],

	// fix "touch": a text place's ends found once per change, in the change's
	// own version, and each patch's index compared with them; not a view and
	// two cursor lookups per patch.
	[`    const position = positionIn(doc, change, at.path, index);
    const range = __P.t("touches.rangeOf", () => /*RANGE*/rangeOf(doc, at));
    if (position >= range.from && position <= range.to) return true;`, `    __P.n("touches.patchChecks");
    const range = (change.__thenRange ??= __P.t("touches.thenRange", () => rangeOf(Automerge.view(doc, [change.hash]), at)));
    if (index >= range.from && index <= range.to) return true;`, "touch"],
	// fix "member": what conflictState works out per member (the base, the
	// changes since, each change's patches and version) once, not per conflict.
	[`  const base = sharedHeads(source, target);
  const inputs = new Set(
    [...changesSince(source, base), ...changesSince(target, base)].map((change) => change.hash)
  );
  const since = changesSince(merged, base);`, `  let __m = __memberCache.get(merged);
  if (!__m || __m.source !== source || __m.target !== target) {
    const base = sharedHeads(source, target);
    const inputs = new Set(
      [...changesSince(source, base), ...changesSince(target, base)].map((change) => change.hash)
    );
    __m = { source, target, base, inputs, since: changesSince(merged, base) };
    __memberCache.set(merged, __m);
  } else __P.n("conflictState.memberCached");
  const { inputs, since } = __m;`, "member"],
	[`function conflictState(conflict, versions) {`, `const __memberCache = new WeakMap();\nfunction conflictState(conflict, versions) {`, "member"],
	[`patches = __P.t("touches.diff", () => Automerge.diff(doc, change.deps, [change.hash]));`, `patches = (change.__patches ??= __P.t("touches.diff", () => Automerge.diff(doc, change.deps, [change.hash])));`, "member"],
	[`const range = (change.__thenRange ??= __P.t("touches.thenRange", () => rangeOf(Automerge.view(doc, [change.hash]), at)));`, `const __rs = (change.__ranges ??= new Map()), __rk = JSON.stringify(at);
    let range = __rs.get(__rk);
    if (!range) { range = __P.t("touches.thenRange", () => rangeOf((change.__then ??= __P.t("touches.view", () => Automerge.view(doc, [change.hash]))), at)); __rs.set(__rk, range); }`, "member"],
	// fix "borrow": a member where one input has the other's changes reads that
	// input's own handle; nothing is cloned, merged or installed until a write
	// (persist) or until the other input moves past it.
	[`  #persisted = false;`, `  #persisted = false;\n  #borrowed = false;`, "borrow"],
	[`      const merged = __P.t("mm.cloneMerge", () => Automerge.merge(Automerge.clone(target), source));
      this.#handle = install(scratchRepo(), merged);`, `      const lend = Automerge.hasHeads(target, Automerge.getHeads(source)) ? this.#inputs[0].borrowable() : Automerge.hasHeads(source, Automerge.getHeads(target)) ? this.#inputs[1].borrowable() : null;
      if (lend) { __P.n("mm.borrowed"); this.#handle = lend; this.#borrowed = true; }
      else {
      const merged = __P.t("mm.cloneMerge", () => Automerge.merge(Automerge.clone(target), source));
      this.#handle = install(scratchRepo(), merged);
      }`, "borrow"],
	[`  #takeIn() {
    const handle = this.#handle;
    if (!handle || this.#disposed) return;`, `  #takeIn() {
    const handle = this.#handle;
    if (!handle || this.#disposed) return;
    if (this.#borrowed) {
      if (this.#inputs.every((input) => Automerge.hasHeads(handle.doc(), Automerge.getHeads(input.doc())))) return;
      __P.n("mm.unborrow");
      this.#borrowed = false;
      this.#handle = install(scratchRepo(), handle.doc());
      return this.#takeIn();
    }`, "borrow"],
	[`    this.#handle = clone;
    this.#persisted = true;
    return clone;`, `    this.#handle = clone;
    this.#persisted = true;
    this.#borrowed = false;
    return clone;`, "borrow"],
	[`    this.#handle = clone;
    this.#persisted = true;
    this.#takeIn();`, `    this.#handle = clone;
    this.#persisted = true;
    this.#borrowed = false;
    this.#takeIn();`, "borrow"],
	[`    return {
      doc: () => pinned ?? handle.doc(),`, `    return {
      borrowable: () => pinned === null || pinned === handle.doc() ? handle : null,
      doc: () => pinned ?? handle.doc(),`, "borrow"],
]

// --- drafts: OverlayProvider ---------------------------------------------------
patch("packages/drafts/dist/assets/OverlayProvider-PyL31r1Y.js", [
	[`const CHILDREN_PLUGIN_TYPE = "patchwork:children";`, PROBE + `const CHILDREN_PLUGIN_TYPE = "patchwork:children";`],
	wrapSync("doc, to", "docAtVersion", "doc, to"),
	wrapSync("repo, doc", "install", "repo, doc", `repo === scratch ? "install.scratch" : "install.base"`),
	wrapSync("source, target", "autoOf", "source, target"),
	wrapAsync("versions", "findConflicts", "versions"),
	wrapSync("conflict, versions", "conflictState", "conflict, versions"),
	wrapSync("doc, change, at", "touches", "doc, change, at"),
	wrapSync("doc, change, path, index", "positionIn", "doc, change, path, index"),
	[`  const both = Automerge.merge(Automerge.clone(b), a);`, `  __P.n("sharedHeads.cloneMerge");\n  const both = Automerge.merge(Automerge.clone(b), a);`],
	wrapAsync("merge", "conflictsOf", "merge"),
	[`      if (!heads || sameHeads(heads, member.heads)) continue;
      try {`, `      if (!heads || sameHeads(heads, member.heads)) continue;
      __P.n("conflictsOf.differing");
      try {`],
	[`        if (!hasConflictPlugin(sourceDoc)) continue;`, `        if (!hasConflictPlugin(sourceDoc)) continue;\n        __P.n("conflictsOf.withPlugin");`],
	[`        accept(event, (respond) => {
          let live = true;
          let stops = [];`, `        accept(event, (respond) => {
          __P.n("mergeConflicts.subscribe");
          let live = true;
          let stops = [];`],
	[`          const soon = () => {
            clearTimeout(timer);`, `          const soon = () => {
            __P.n("mergeConflicts.soon");
            clearTimeout(timer);`],
	// OverlayRepo
	[`  constructor(base, options = {}) {
    this.base = base;`, `  constructor(base, options = {}) {
    __P.n("OverlayRepo.new");
    this.base = base;`],
	[`  async descriptorFor(url) {
    await this.#ready;`, `  async descriptorFor(url) {
    __P.n("descriptorFor");
    await this.#ready;`],
	[`  #onOverlayChange = () => {
`, `  #onOverlayChange = () => {
    __P.n("onOverlayChange"); __P.n("onOverlayChange.merged", this.#merged.size);
`],
	[`  #notifyRemap() {
`, `  #notifyRemap() {
    __P.n("notifyRemap"); __P.n("notifyRemap.listeners", this.#remapListeners.size);
`],
	[`  async #repointAll() {
`, `  async #repointAll() {
    __P.n("repointAll"); __P.n("repointAll.entries", this.#entries.size);
`],
	[`      const member = this.#merged.get(root);
      const clone2 = member?.persist();`, `      const member = this.#merged.get(root);
      __P.n("cloneOnWrite.merge");
      const clone2 = member?.persist();`],
	// MergedMember
	[`  constructor(base, checkout, root) {
    this.base = base;
    this.checkout = checkout;
    this.root = root;
    this.ready = this.#start();`, `  constructor(base, checkout, root) {
    __P.n("MergedMember.new");
    this.base = base;
    this.checkout = checkout;
    this.root = root;
    this.ready = __P.ta("MergedMember.start", () => this.#start());`],
	[`    if (!current || this.#persisted || this.#disposed) return null;
    const clone = install(this.base, current.doc());`, `    if (!current || this.#persisted || this.#disposed) return null;
    __P.n("persist.writes");
    const clone = install(this.base, current.doc());`],
	[`  async adoptRecorded() {
`, `  async adoptRecorded() {
    __P.n("adoptRecorded");
`],
	[`    if (recorded) {
      this.#handle = await this.base.find(recorded);
      this.#persisted = true;
    } else {
      const [target, source] = this.#inputs.map((input) => input.doc());
      const merged = Automerge.merge(Automerge.clone(target), source);
      this.#handle = install(scratchRepo(), merged);
    }`, `    if (recorded) {
      __P.n("mm.recorded");
      this.#handle = await this.base.find(recorded);
      this.#persisted = true;
    } else {
      const [target, source] = this.#inputs.map((input) => input.doc());
      const th = Automerge.getHeads(target).slice().sort().join(), sh = Automerge.getHeads(source).slice().sort().join();
      if (th === sh) __P.n("mm.sameHeads");
      else if (Automerge.hasHeads(target, Automerge.getHeads(source))) __P.n("mm.targetHasSource");
      else if (Automerge.hasHeads(source, Automerge.getHeads(target))) __P.n("mm.sourceHasTarget");
      else __P.n("mm.diverged");
      const merged = __P.t("mm.cloneMerge", () => Automerge.merge(Automerge.clone(target), source));
      this.#handle = install(scratchRepo(), merged);
    }`],
	[`      handle.update((current) => Automerge.merge(current, doc));`, `      __P.t("mm.takeIn.merge", () => handle.update((current) => Automerge.merge(current, doc)));`],
	[`    let pinned = version.heads ? docAt(handle, version.heads) : null;
    return {`, `    __P.n(version.heads ? "mm.input.pinned" : "mm.input.live");
    let pinned = version.heads ? __P.t("mm.input.docAt", () => docAt(handle, version.heads)) : null;
    return {`],
	[`  scratch ??= new Repo({ isEphemeral: true });`, `  if (!scratch) __P.n("scratchRepo.new");\n  scratch ??= new Repo({ isEphemeral: true });`],
	[`        accept(event, (respond) => {
          const reader = named ? readerFor(overlay, at) : overlayRepo;`, `        accept(event, (respond) => {
          __P.n("handleDescriptor.subscribe");
          const reader = named ? readerFor(overlay, at) : overlayRepo;`],
	[`    reader = new OverlayRepo(repo, { ready: new Promise((resolve) => opened = resolve) });`, `    __P.n("readerFor.new:" + key.slice(0, 18));\n    reader = new OverlayRepo(repo, { ready: new Promise((resolve) => opened = resolve) });`],	...MORE_DRAFTS,
])

// --- file plugin: text conflicts -----------------------------------------------
patch("packages/file/dist/conflicts-3qHR87Om.js", [
	[`import { c as g, d as x } from "./ancestor-YZDZFfUq.js";`, `import { c as g__raw, d as x__raw } from "./ancestor-YZDZFfUq.js";` + PROBE +
		`const g = (a, b) => __P.t("file.commonAncestor", () => g__raw(a, b));
const x = (a, b) => { __P.n("file.diff.chars", a.length + b.length); return __P.t("file.diff", () => x__raw(a, b)); };`],
	[`function B(t) {`, `function B(t) { return __P.t("file.findTextConflicts", () => B__raw(t)); }\nfunction B__raw(t) {`],
	[`const e = a.view(t.auto, n), s = p(e) ?? ""`, `const e = __P.t("file.view", () => a.view(t.auto, n)), s = p(e) ?? ""`],
])

// --- automerge-repo: subduction saves --------------------------------------------
patch("assets/slim-CV3zyB26.js", [
	[`var Repo = class extends import_eventemitter3.default {`, PROBE + `var Repo = class extends import_eventemitter3.default {`],
	[`		this.#subductionSource = subductionSource;
		this.#sources.set("subduction", subductionSource);`, `		this.#subductionSource = subductionSource;
		subductionSource.__scratch = !storage; __P.n(storage ? "Repo.new" : "Repo.new.nostorage");
		this.#sources.set("subduction", subductionSource);`],
	[`	async #saveNewCommits(entry, doc, subduction) {
		const commitMetas = getFragmentMetadata(doc, 0);`, `	async #saveNewCommits(entry, doc, subduction) { return __P.ta(this.__scratch ? "saveNewCommits.scratch" : "saveNewCommits.base", () => this.#saveNewCommits__raw(entry, doc, subduction)); }
	async #saveNewCommits__raw(entry, doc, subduction) {
		const commitMetas = __P.t(this.__scratch ? "getFragmentMetadata.scratch" : "getFragmentMetadata.base", () => getFragmentMetadata(doc, 0));`],
	[`	async #save(entry) {
		if (entry.saveInProgress) return;`, `	async #save(entry) {
		if (this.__scratch) { __P.n("save.scratch.skipped"); return; }
		if (entry.saveInProgress) return;`, "nosave"],
	[`		const newCommitBytes = newCommitMetas.length === 0 ? [] : bundleFragmentMetadata(doc, newCommitMetas);
		const newFragmentBytes = newFragmentMetas.length === 0 ? [] : bundleFragmentMetadata(doc, newFragmentMetas);`,
	 `		const __k = this.__scratch ? "bundle.scratch" : "bundle.base";
		__P.n(__k + ".commits", newCommitMetas.length); __P.n(__k + ".fragments", newFragmentMetas.length);
		const newCommitBytes = newCommitMetas.length === 0 ? [] : __P.t(__k, () => bundleFragmentMetadata(doc, newCommitMetas));
		const newFragmentBytes = newFragmentMetas.length === 0 ? [] : __P.t(__k, () => bundleFragmentMetadata(doc, newFragmentMetas));`],
	[`	async #idKeyedBlobs(entry) {
		const [commits`, `	async #idKeyedBlobs(entry) { return __P.ta(this.__scratch ? "idKeyedBlobs.scratch" : "idKeyedBlobs.base", () => this.#idKeyedBlobs__raw(entry)); }
	async #idKeyedBlobs__raw(entry) {
		const [commits`],
])
