// Run named workflow steps with the dist probes (patch.mjs) and print, per
// step, the measure.mjs numbers plus the __probe counter deltas.
//
//   BENCH_BASE=http://localhost:5203 node agents/compare/probe-run.mjs \
//     --project large --steps load,switch-draft,compare-with-main [--fresh] [--cpu name]
//
// --fresh clears the service worker and its caches first (after re-patching).
// --cpu writes a page CPU profile of every step to agents/compare/out/<name>-<step>.cpuprofile
// --sections also counts review sections / DOM per section after each step.
import {parseArgs} from "node:util"
import {execSync} from "node:child_process"
import {writeFileSync, mkdirSync} from "node:fs"
import {resolve} from "node:path"
import {open, projectURL, waitForBoot} from "../../lib/session.mjs"
import {instrument, step} from "../../lib/measure.mjs"
import {FIXTURES, reset, steps} from "../../lib/workflows.mjs"

const {values: a} = parseArgs({options: {
	project: {type: "string", default: "small"},
	steps: {type: "string", default: "load"},
	profile: {type: "string", default: "agents/compare/profile"},
	fresh: {type: "boolean", default: false},
	cpu: {type: "string"},
	"no-reset": {type: "boolean", default: false},
	debug: {type: "boolean", default: false},
	"step-timeout": {type: "string", default: "150000"},
	extra: {type: "string"},
}})
const out = resolve("agents/compare/out")
mkdirSync(out, {recursive: true})
const kill = () => { try { execSync(`pkill -9 -f -- "[-]-user-data-dir=${resolve(a.profile)}"`) } catch {} }
const f = FIXTURES[a.project]
const url = projectURL(a.project)
const T = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: timeout`)), ms))])

if (a.fresh) {
	const {ctx, page} = await open({profile: a.profile})
	await page.goto(url)
	const c = await page.context().newCDPSession(page)
	await c.send("Network.enable"); await c.send("Network.clearBrowserCache")
	await c.send("Storage.clearDataForOrigin", {origin: new URL(url).origin, storageTypes: "cache_storage,service_workers"})
	await page.evaluate(async () => {
		for (const k of await caches.keys()) await caches.delete(k)
		for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
	})
	await page.reload(); await page.waitForTimeout(3000); await page.reload(); await page.waitForTimeout(3000)
	await T(ctx.close(), 10000, "close").catch(() => {}); kill()
}
if (!a["no-reset"]) {
	const {ctx, page} = await open({profile: a.profile})
	await T(reset(page, url, {root: f.folder}), 240000, "reset").catch(e => console.log("reset:", e.message))
	await T(ctx.close(), 10000, "close").catch(() => {}); kill()
}

const {ctx, page, logs} = await open({profile: a.profile})
if (a.debug) await page.addInitScript(() => { localStorage.debug = "automerge-repo:subduction*" })
// count review sections and DOM nodes inside them
await page.addInitScript(() => { (globalThis.__probe ??= {}) })
const cdp = await instrument(page)
const all = steps(page, f, url)
if (a.extra) Object.assign(all, (await import(resolve(a.extra))).default(page, f, url))
const probe = () => page.evaluate(() => ({...(globalThis.__probe ?? {})})).catch(() => ({}))
const diff = (x, y) => Object.fromEntries(Object.keys(y).filter(k => (y[k] || 0) !== (x[k] || 0)).sort().map(k => [k, Math.round(((y[k] || 0) - (x[k] || 0)) * 10) / 10]))
const report = {}
try {
	for (const name of a.steps.split(",")) {
		const p0 = name === "load" ? {} : await probe()
		const profile = a.cpu ? `${out}/${a.cpu}-${name}.cpuprofile` : undefined
		const row = await T(step(page, cdp, name, {...all[name], timeout: +a["step-timeout"], profile}), +a["step-timeout"] + 30000, name)
		if (name === "load") await waitForBoot(page)
		const p1 = await probe()
		const sections = await page.evaluate(() => {
			const s = [...document.querySelectorAll(".projects__review-section")]
			const vh = innerHeight
			return {sections: s.length, drawn: s.filter(e => e.querySelector(".projects__compare")).length,
				inView: s.filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < vh }).length,
				slotB: document.querySelectorAll('.projects__compare-slot[data-version="b"]').length,
				otherDraft: document.querySelectorAll(".projects__other-draft").length,
				views: document.querySelectorAll("patchwork-view").length,
				nodesInReview: document.querySelector(".projects__review")?.getElementsByTagName("*").length ?? 0,
				nodes: document.getElementsByTagName("*").length}
		}).catch(() => ({}))
		report[name] = {row, probe: diff(p0, p1), sections}
		console.log(`\n== ${a.project} ${name}: visible ${row.visibleMs} settled ${row.settledMs} long ${row.longTasks}/${row.longTaskMs}ms task ${row.taskMs} finds ${row.finds} msgOut ${row.msgOut} msgIn ${row.msgIn} heap ${row.heapMB} dom ${row.domNodes}`)
		console.log(JSON.stringify(sections))
		console.log(JSON.stringify(report[name].probe))
		await page.screenshot({path: `${out}/${a.project}-${name}.png`}).catch(() => {})
	}
} catch (e) { console.log("ERROR", e.message); console.log(logs.filter(l => /error/i.test(l)).slice(-10).join("\n")) }
writeFileSync(`${out}/${a.cpu ?? "probe"}-${a.project}-${Date.now()}.json`, JSON.stringify({report, logs: a.debug ? logs : undefined}, null, 1))
await T(ctx.close(), 10000, "close").catch(() => {})
kill()
process.exit(0)
