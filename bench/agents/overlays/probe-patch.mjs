// Probes for the overlays investigation, patched into bench/agents/overlays/dist.
//   node agents/overlays/probe-patch.mjs          apply (from the .orig backups, so it's idempotent)
//   node agents/overlays/probe-patch.mjs --revert restore the originals
// Counters land on globalThis.__probe (page). Each replacement must match once.
import {existsSync, readFileSync, writeFileSync, copyFileSync} from "node:fs"
import {dirname, resolve} from "node:path"
import {fileURLToPath} from "node:url"

const dist = resolve(dirname(fileURLToPath(import.meta.url)), "dist")
const AM = `${dist}/assets/slim-DcP9xRbA.js`
const AR = `${dist}/assets/slim-CV3zyB26.js`
const DR = `${dist}/packages/drafts/dist/assets/OverlayProvider-PyL31r1Y.js`
const FILES = [AM, AR, DR]
const extra = process.argv.includes("--fix") ? process.argv[process.argv.indexOf("--fix") + 1].split(",") : []

if (process.argv.includes("--revert")) {
	for (const f of FILES) if (existsSync(f + ".orig")) copyFileSync(f + ".orig", f)
	console.log("reverted"); process.exit(0)
}
const src = {}
for (const f of FILES) { if (!existsSync(f + ".orig")) copyFileSync(f, f + ".orig"); src[f] = readFileSync(f + ".orig", "utf8") }
const rep = (f, from, to) => {
	const n = src[f].split(from).length - 1
	if (n !== 1) throw new Error(`${f.split("/").pop()}: ${n} matches for ${JSON.stringify(from.slice(0, 80))}`)
	src[f] = src[f].replace(from, () => to)
}
const P = `(globalThis.__probe ??= {})`
const inc = (k, by = 1) => `(${P}[${JSON.stringify(k)}] = (${P}[${JSON.stringify(k)}] || 0) + (${by}))`

// --- Automerge JS: time the calls that showed up in profiles ----------------
rep(AM, "export { initSyncState as $,", `
const __P = ${P};
function __wrap(name, fn) {
	return function (...a) {
		const t = performance.now();
		try { return fn.apply(this, a); } finally { __P[name] = (__P[name] || 0) + 1; __P[name + "Ms"] = (__P[name + "Ms"] || 0) + performance.now() - t; }
	};
}
hasHeads = ((fn) => function (doc, heads) {
	const s = new Error().stack.split("\\n")[2] ?? "";
	const k = (s.match(/at (?:async )?([^ ]+)/)?.[1] ?? "?") + " " + (s.match(/\\/([^/]+?\\.js):(\\d+)/)?.slice(1).join(":") ?? "");
	(__P.hasHeadsBy ??= {})[k] = (__P.hasHeadsBy[k] || 0) + 1;
	return fn.call(this, doc, heads);
})(__wrap("am.hasHeads", hasHeads));
loadIncremental = __wrap("am.loadIncremental", loadIncremental);
getChangesMetaSince = __wrap("am.getChangesMetaSince", getChangesMetaSince);
diff = __wrap("am.diff", diff);
clone = __wrap("am.clone", clone);
view = __wrap("am.view", view);
merge = __wrap("am.merge", merge);
saveBundle = __wrap("am.saveBundle", saveBundle);
export { initSyncState as $,`)

// --- automerge-repo -----------------------------------------------------------
rep(AR, "if (heads) progress = progressAtHeads(query, heads);", `if (heads) { ${inc("ar.findHeads")}; progress = progressAtHeads(query, heads); } else ${inc("ar.findPlain")};`)
rep(AR, "this.#log.debug(`loadBlobsIntoHandle ${sid}: ${blobsWithIds.length} blob(s), ${totalBytes} bytes, heads=${headCount()}`);",
	"this.#log.debug(`loadBlobsIntoHandle ${sid}: ${blobsWithIds.length} blob(s), ${totalBytes} bytes, heads=${headCount()}`);" +
	`${inc("ar.loadBlobs")}; ${inc("ar.loadBlobsBlobs", "blobsWithIds.length")}; ${inc("ar.loadBlobsBytes", "totalBytes")}; ((${P}.loadBlobsBy ??= {})[sid] = ((${P}.loadBlobsBy[sid]) || 0) + 1);`)
rep(AR, "\t\t\tentry.handle.update((d) => loadIncremental(d, merged));\n\t\t}\n\t\tthis.#scheduleCompaction(entry);", `\t\t\t{ const __t = performance.now(); entry.handle.update((d) => loadIncremental(d, merged)); ${inc("ar.loadBlobsUpdateMs", "performance.now() - __t")}; if (__loaded) ${inc("ar.loadBlobsOnLoadedMs", "performance.now() - __t")}; }\n\t\t}\n\t\tthis.#scheduleCompaction(entry);`)
rep(AR, "\t\ttry {\n\t\t\tentry.handle.update((d) => loadIncremental(d, merged));", `\t\ttry {\n\t\t\t${inc("ar.flushInbound")}; ${inc("ar.flushInboundBlobs", "blobs.length")}; const __t = performance.now(); entry.handle.update((d) => loadIncremental(d, merged)); ${inc("ar.flushInboundMs", "performance.now() - __t")};`)

rep(AR, "\t\tconst newDoc = loadIncremental(init(), binary);", `\t\tconst newDoc = loadIncremental(init(), binary); ${inc("ar.storageLoadDoc")}; ${inc("ar.storageLoadDocMs", "performance.now() - start")};`)
rep(AR, "\t\tif (blobsWithIds.length === 0) return false;\n\t\tblobsWithIds.sort(", `\t\tif (blobsWithIds.length === 0) return false;\n\t\tconst __loaded = headCount() > 0; if (__loaded) ${inc("ar.loadBlobsOnLoaded")};\n\t\tblobsWithIds.sort(`)
// --- drafts ------------------------------------------------------------------
rep(DR, "async function walkDocTree(root, open) {", `async function walkDocTree(root, open) {\n  ${inc("dr.walkDocTree")};`)
rep(DR, `    if (sameContent) return;
    const after = next.doc();
    this.emit("change", {`, `    ${inc("dr.swap")};
    if (sameContent) return;
    const after = next.doc();
    ${inc("dr.swapReplace")};
    const __t = performance.now(); const __c = structuredClone(after); ${inc("dr.structuredCloneMs", "performance.now() - __t")};
    this.emit("change", {`)
rep(DR, "      doc: structuredClone(after),\n", "      doc: __c,\n")
rep(DR, `  checkout(next, at = null) {
    if (this.#disposed) return Promise.resolve();`, `  checkout(next, at = null) {
    if (this.#disposed) return Promise.resolve();
    ${inc("dr.checkout")}; if (this.__isMain) ${inc("dr.checkoutMain")};`)
rep(DR, `  #onOverlayChange = () => {
`, `  #onOverlayChange = () => {
    ${inc("dr.overlayChange")}; if (this.__isMain) ${inc("dr.overlayChangeMain")};
`)
rep(DR, `  async #repointAll() {
`, `  async #repointAll() {
    ${inc("dr.repointAll")}; ${inc("dr.repointEntries", "this.#entries.size")}; if (this.__isMain) { ${inc("dr.repointAllMain")}; ${inc("dr.repointEntriesMain", "this.#entries.size")}; }
`)
rep(DR, `  async #backing(root, segments, heads) {
    const checkout = this.#checkout;`, `  async #backing(root, segments, heads) {
    const checkout = this.#checkout;
    ${inc("dr.backing")};`)
rep(DR, `    const url = this.#draftBackingUrl(root, segments, heads);
    return { key: url, handle: await this.base.find(url) };`, `    const url = this.#draftBackingUrl(root, segments, heads);
    if (url.includes("#")) ${inc("dr.backingFindHeads")}; else ${inc("dr.backingFindPlain")};
    ${extra.includes("view") ? `{
      const __p = parseAutomergeUrl(url);
      if (__p.heads) {
        // Fix (dist proof): find the document, check the heads against its cached
        // change metadata (hasAll), and view it there: no Automerge.hasHeads.
        const __doc = await this.base.find(stringifyAutomergeUrl({ documentId: __p.documentId }));
        if (hasAll(__doc.doc(), decodeHeads(__p.heads))) {
          ${inc("dr.fixViewHit")};
          let __h = __doc.view(__p.heads);
          if (segments.length) __h = subOf(__h, segments);
          return { key: url, handle: __h };
        }
        ${inc("dr.fixViewMiss")};
      }
    }` : ""}
    return { key: url, handle: await this.base.find(url) };`)
if (extra.includes("key")) rep(DR, `  async #repoint(entry) {
    const seq = ++entry.seq;
    try {`, `  async #repoint(entry) {
    const seq = ++entry.seq;
    // Fix (dist proof): off a merge and a point in history the key is known
    // without loading anything; one that hasn't moved needs no find.
    if (this.#checkout?.kind !== "merge" && !this.#at && this.#draftBackingUrl(entry.root, entry.segments, entry.heads) === entry.applied) { ${inc("dr.fixKeySkip")}; return; }
    try {`)
rep(DR, `    const clone = this.#forkFor(root, recorded);
    if (!clone) return;`, `    const clone = this.#forkFor(root, recorded);
    if (!clone) return;
    ${inc("dr.cloneMade")}; if (globalThis.__inDescriptor) ${inc("dr.cloneMadeByDescriptor")};
    ((${P}.cloneStacks ??= []).length < 6) && ${P}.cloneStacks.push(new Error().stack.split("\\n").slice(2, 9).join(" | "));`)
rep(DR, `    if (this.#checkout && this.#belongs(root)) this.#cloneOnWrite(root);
    const backing = entry?.handle.backingHandle.url;`, `    ${inc("dr.descriptorFor")};
    if (this.#checkout && this.#belongs(root)) { globalThis.__inDescriptor = true; try { this.#cloneOnWrite(root); } finally { globalThis.__inDescriptor = false; } }
    const backing = entry?.handle.backingHandle.url;`)
rep(DR, `  async function recordNow(member, handle, line, since) {
`, `  async function recordNow(member, handle, line, since) {
    ${inc("dr.recordNow")}; if (!since) ${inc("dr.recordNowFull")};
`)
rep(DR, `  async function entries(overlay) {
`, `  async function entries(overlay) {
    ${inc("dr.historyEntries")}; const __t = performance.now(); try { return await __entries(overlay); } finally { ${inc("dr.historyEntriesMs", "performance.now() - __t")}; }
  }
  async function __entries(overlay) {
`)
rep(DR, `  async function point(overlay, at) {
`, `  async function point(overlay, at) {
    ${inc("dr.historyPoint")};
`)
rep(DR, `  async function mainRows() {
`, `  async function mainRows() {
    ${inc("dr.mainRows")};
`)
rep(DR, `  async function sourcesOf(overlay) {
`, `  async function sourcesOf(overlay) {
    ${inc("dr.sourcesOf")};
`)
rep(DR, `    reader = new OverlayRepo(repo, { ready: new Promise((resolve) => opened = resolve) });`,
	`    reader = new OverlayRepo(repo, { ready: new Promise((resolve) => opened = resolve) });
    ${inc("dr.readerNew")}; ${P}.readers = readers.size + 1; (${P}.readerKeys ??= []).push(key.slice(-12));`)
rep(DR, `  const overlayRepo = new OverlayRepo(repo, { ready });`, `  const overlayRepo = new OverlayRepo(repo, { ready });
  overlayRepo.__isMain = true; ${inc("dr.providers")}; (globalThis.__readersMaps ??= []).push(readers);`)
// OWNED forwarding: __isMain must live on the OverlayRepo, not the base repo.
rep(DR, `const OWNED = /* @__PURE__ */ new Set([
  "base",`, `const OWNED = /* @__PURE__ */ new Set([
  "__isMain",
  "base",`)

for (const f of FILES) writeFileSync(f, src[f])
console.log("patched", extra.length ? `with fixes: ${extra}` : "(probes only)")
