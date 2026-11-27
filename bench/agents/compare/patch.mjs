// Instrument (and optionally proof-fix) bench/agents/compare/dist in place.
// Always patches from the pristine `.orig` copy, so it's idempotent.
//
//   node agents/compare/patch.mjs              # probes only
//   FIX=otheroverlay,blobs node agents/compare/patch.mjs   # probes + proof fixes
import {readFileSync, writeFileSync, existsSync, copyFileSync} from "node:fs"
import {resolve, dirname} from "node:path"
import {fileURLToPath} from "node:url"

const dist = resolve(dirname(fileURLToPath(import.meta.url)), "dist")
const FIX = new Set((process.env.FIX ?? "").split(",").filter(Boolean))
const HEAD = `const __probe = (globalThis.__probe ??= {}); const __pc = (k, n = 1) => { __probe[k] = (__probe[k] || 0) + n };\n`

function patch(rel, edits) {
	const file = `${dist}/${rel}`
	if (!existsSync(`${file}.orig`)) copyFileSync(file, `${file}.orig`)
	let src = readFileSync(`${file}.orig`, "utf8")
	for (const [from, to, when = true] of edits) {
		if (!when) continue
		const n = src.split(from).length - 1
		if (n !== 1) throw new Error(`${rel}: ${n} matches for ${JSON.stringify(from.slice(0, 80))}`)
		src = src.replace(from, () => to)
	}
	writeFileSync(file, HEAD + src)
	console.log("patched", rel)
}

// A wrapper that counts and times calls of a top-level `function name(args) {`.
const wrap = (name, args, key, extra = "") => [
	`function ${name}(${args}) {`,
	`function ${name}(${args}) { const __t = performance.now(); try { ${extra} return __orig_${name}(${args}); } finally { __pc("${key}"); __pc("${key}Ms", performance.now() - __t); } }\nfunction __orig_${name}(${args}) {`,
]

// Automerge JS
patch("assets/slim-DcP9xRbA.js", [
	wrap("diff", "doc, before, after", "am.diff"),
	[`state.mostRecentPatch.after, after)) return state.mostRecentPatch.patches;`, `state.mostRecentPatch.after, after)) { __pc("am.diffCacheHit"); return state.mostRecentPatch.patches; }`],
	wrap("loadIncremental", "doc, data, opts", "am.loadIncremental", `__pc("am.loadIncrementalBytes", data?.byteLength || 0);`),
	wrap("getChangesMetaSince", "state, heads", "am.getChangesMetaSince"),
	wrap("clone", "doc, _opts", "am.clone"),
	wrap("view", "doc, heads", "am.view"),
	wrap("merge", "local, remote", "am.merge"),
	wrap("hasHeads", "doc, heads", "am.hasHeads"),
	[`function __orig_hasHeads(doc, heads) {
	const state = _state(doc);`, `function __orig_hasHeads(doc, heads) {
	const state = _state(doc);
	${FIX.has("hasheads") ? `{ const missing = new Set(state.handle.getMissingDeps(heads)); return heads.every((h) => !missing.has(h)); }` : ""}`],
	wrap("save", "doc", "am.save"),
	wrap("saveSince", "doc, heads", "am.saveSince"),
])

// automerge-repo
patch("assets/slim-CV3zyB26.js", [
	[`		if (blobsWithIds.length === 0) return false;
		blobsWithIds.sort((a, b) => b.blob.byteLength - a.blob.byteLength);`,
	`		__pc("ar.lbih"); __pc("ar.lbihBlobs", blobsWithIds.length); __pc("ar.lbihBytes", totalBytes);
		const __known = blobsWithIds.length > 0 && blobsWithIds.every((u) => u.idHex && entry.knownHashes.has(u.idHex) && !entry.untransformedHashes?.has(u.idHex));
		if (__known) { __pc("ar.lbihAllKnown"); __pc("ar.lbihAllKnownBytes", totalBytes); }
		if (__probe.logLbih) console.log("lbih", sid, entry.syncState, blobsWithIds.length, totalBytes, __known, fromSibling);
		${FIX.has("snapfirst") ? `{ const __w = globalThis.__classicLoads?.get(entry.query.documentId); if (__w) { __pc("ar.lbihWaitedClassic"); await __w; } }` : ""}
		let __have = false; try { __have = blobsWithIds.length > 0 && blobsWithIds.every((u) => u.idHex) && hasHeads(entry.handle.fullDoc(), blobsWithIds.map((u) => u.idHex)); } catch (e) { __pc("ar.lbihHaveErr"); }
		if (__have) { __pc("ar.lbihDocHasAll"); __pc("ar.lbihDocHasAllBytes", totalBytes); }
		__pc("ar.lbih:" + entry.syncState);
		${FIX.has("blobs") ? `if (__have && !fromSibling) { __pc("ar.lbihSkipped"); for (const u of blobsWithIds) entry.knownHashes.add(u.idHex); return false; }` : ""}
		if (blobsWithIds.length === 0) return false;
		blobsWithIds.sort((a, b) => b.blob.byteLength - a.blob.byteLength);`],
	[`		if (toApply.length > 0) {
			const merged = toApply.length === 1 ? toApply[0] : mergeArrays(toApply);
			entry.handle.update((d) => loadIncremental(d, merged));
		}
		this.#scheduleCompaction(entry);`,
	`		if (toApply.length > 0) {
			const merged = toApply.length === 1 ? toApply[0] : mergeArrays(toApply);
			const __t = performance.now();
			entry.handle.update((d) => loadIncremental(d, merged));
			__pc("ar.lbihApplyMs", performance.now() - __t);
		}
		this.#scheduleCompaction(entry);`],
	[`		const patches = diff(after, beforeHeads, afterHeads);
		if (patches.length > 0) this.registry.dispatchChange(`,
	`		const __t = performance.now();
		const patches = diff(after, beforeHeads, afterHeads);
		__pc("ar.applyMutationDiff"); __pc("ar.applyMutationDiffMs", performance.now() - __t);
		if (patches.length > 0) this.registry.dispatchChange(`],
	[`	attach(query) {
		const handle = query.handle;
		const saveFn = this.#makeSaveFn(handle.documentId);`, `	attach(query) {
		const handle = query.handle;
		${FIX.has("noclassic") ? `__pc("ar.classicSkipped"); query.sourceUnavailable("storage"); return;` : ""}
		const saveFn = this.#makeSaveFn(handle.documentId);`],
	[`		const saveFn = this.#makeSaveFn(handle.documentId);
		handle.on("heads-changed", saveFn);`, FIX.has("classicsave") ? `		const __save = this.#makeSaveFn(handle.documentId);
		let __loading = false;
		const saveFn = (payload) => { if (__loading) { __pc("ar.classicSaveDeferred"); return; } __save(payload); };
		handle.on("heads-changed", saveFn);` : `		const saveFn = this.#makeSaveFn(handle.documentId);
		handle.on("heads-changed", saveFn);`],
	[`		query.sourcePending("storage");
		this.#storage.loadDoc(handle.documentId).then((loaded) => {
			if (loaded && getHeads(loaded).length > 0) {
				handle.update((current) => getHeads(current).length === 0 ? loaded : merge(current, loaded));`, FIX.has("classicsave") ? `		query.sourcePending("storage");
		__loading = true;
		const __load = this.#storage.loadDoc(handle.documentId);
		${FIX.has("snapfirst") ? "(globalThis.__classicLoads ??= new Map()).set(handle.documentId, __load.catch(() => null));" : ""}
		__load.then((loaded) => {
			__loading = false;
			if (loaded && getHeads(loaded).length > 0) {
				handle.update((current) => getHeads(current).length === 0 ? loaded : merge(current, loaded));
				if (!hasHeads(loaded, getHeads(handle.fullDoc()))) __save({ handle, doc: handle.fullDoc() });` : `		query.sourcePending("storage");
		this.#storage.loadDoc(handle.documentId).then((loaded) => {
			if (loaded && getHeads(loaded).length > 0) {
				handle.update((current) => getHeads(current).length === 0 ? loaded : merge(current, loaded));`],
	[`	async #saveTotal(documentId, doc, sourceChunks) {`, `	async #saveTotal(documentId, doc, sourceChunks) {\n		__pc("ar.classicSaveTotal");`],
	[`	async saveDoc(documentId, doc) {
		if (!this.#shouldSave(documentId, doc)) return;`, `	async saveDoc(documentId, doc) {
		__pc("ar.classicSaveDocCalls");
		if (!this.#shouldSave(documentId, doc)) return;
		__pc("ar.classicSaveDocWrites");`],
	[`		const newDoc = loadIncremental(init(), binary);`, `		__pc("ar.storageLoadDoc"); __pc("ar.storageLoadDocBytes", binary.byteLength);
		const newDoc = loadIncremental(init(), binary);`],
	[`	#flushInbound(entry) {
		entry.inboundFlushScheduled = false;`, `	#flushInbound(entry) {
		__pc("ar.flushInbound");
		entry.inboundFlushScheduled = false;`],
])

// drafts: OverlayProvider, tree walks, history recorder, subscriptions
patch("packages/drafts/dist/assets/OverlayProvider-PyL31r1Y.js", [
	[`async function walkDocTree(root, open) {`, `async function walkDocTree(root, open) {\n  __pc("op.walk"); const __open = open; open = (url) => (__pc("op.walkOpen"), __open(url));`],
	[`const OverlayProvider = (element, inherited) => {`, `const OverlayProvider = (element, inherited) => {\n  __pc("op.new"); __pc("op.new:" + (element.getAttribute("overlay") || "main") + (element.getAttribute("at") ? "@" : ""));`],
	[`    const own = Automerge.getChangesMetaSince(doc, from).filter(`, `    __pc("rec.recordNow"); if (!from.length) __pc("rec.fullHistory");\n    const own = Automerge.getChangesMetaSince(doc, from).filter(`],
	[`  const onSubscribe = (event) => {
    const selector = event.detail.selector;`, `  const onSubscribe = (event) => {
    const selector = event.detail.selector;
    __pc("op.sub:" + selector.type);`],
	[`          const answer = () => void reader.members().then((members) => live && respond(members));`,
	`          const answer = () => void reader.members().then((members) => { if (!live) return; __pc("op.membersRespond"); __pc("op.membersRespondItems", members.length); respond(members); });`],
])

// projects: overlays and the review
patch("packages/projects/dist/assets/overlay-state-DpG7aY8z.js", [
	[`function OtherOverlay(props) {`, `function OtherOverlay(props) {\n  __pc("pj.OtherOverlay");`],
	[`function Compared(props) {`, `function Compared(props) {\n  __pc("pj.Compared");`],
	[`      }, (members) => setMissing(!members.some((member) => parseAutomergeUrl(member.url).documentId === id))));`,
	`      }, (members) => (__pc("pj.comparedMembersScan"), __pc("pj.comparedMembersItems", members.length), setMissing(!members.some((member) => parseAutomergeUrl(member.url).documentId === id)))));`],
	// proof fix: lay nothing out until the view has said what it draws
	[`    if (!current?.module.compose || drawnByView(current, props.compare.asked())) return;
    return current;`,
	`    if (!current?.module.compose || drawnByView(current, props.compare.asked())) return;
    ${FIX.has("otheroverlay") ? `if (!props.compare.asked() && !__waited()) return;` : ""}
    return current;`],
	[`  let viewB;
  const comparing = () => props.compare.comparing();`, `  let viewB;
  ${FIX.has("otheroverlay") ? `const [__waited, __setWaited] = createSignal(false); { const __timer = setTimeout(() => __setWaited(true), 1500); onCleanup(() => clearTimeout(__timer)); }` : ""}
  const comparing = () => props.compare.comparing();`],
])

patch("packages/projects/dist/assets/folder-tool-ABOM9hPH.js", [
	[`function ReviewSection(props) {`, `function ReviewSection(props) {\n  __pc("pj.ReviewSection");`],
	[`      if (inView) wait = setTimeout(() => inView && setNear(true), LINGER);`, `      if (inView) wait = setTimeout(() => inView && (__pc("pj.sectionDrawn"), setNear(true)), LINGER);`],
])

patch("packages/sideboard/dist/chunk-2SRDFSVS.js", [
	[`for(let x of l.onlyTheirs){if(!x.parent||r().has(b(x.url)))continue;`, FIX.has("ghosts")
		? `let __asked=(globalThis.__ghostAsked??=new WeakMap),__seen=__asked.get(l)??new Set;__asked.set(l,__seen);__pc("sb.ghostRuns");__pc("sb.ghosts",l.onlyTheirs.length);for(let x of l.onlyTheirs){if(!x.parent||r().has(b(x.url))||__seen.has(b(x.url)))continue;__seen.add(b(x.url));__pc("sb.ghostRequests");`
		: `__pc("sb.ghostRuns");__pc("sb.ghosts",l.onlyTheirs.length);for(let x of l.onlyTheirs){if(!x.parent||r().has(b(x.url)))continue;__pc("sb.ghostRequests");`],
])

// file: draft-diff
patch("packages/file/dist/tool-C1p1ZrhY.js", [
	[`function Kc(O, e) {`, `function Kc(O, e) {\n  __pc("dd.useDraftCompare");`],
	[`    const S = ze(o);
    return !f.some((R) => ze(R.url) === S);`, `    const S = ze(o);
    __pc("dd.missingScan"); __pc("dd.missingItems", f.length);
    return !f.some((R) => ze(R.url) === S);`],
	[`function Od(O, e) {
  if (O)`, `function Od(O, e) { __pc("dd.ancestorText"); const __t = performance.now(); try { return __Od(O, e) } finally { __pc("dd.ancestorTextMs", performance.now() - __t) } }
function __Od(O, e) {
  if (O)`],
])
console.log("FIX:", [...FIX].join(",") || "none")
