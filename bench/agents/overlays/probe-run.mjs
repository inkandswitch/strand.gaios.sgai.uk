// Like run.mjs, but also records the dist probes (globalThis.__probe) per step.
//   BENCH_BASE=http://localhost:5202 node agents/overlays/probe-run.mjs --project large --steps load,switch-draft,... --out agents/overlays/results/x
// Reset (Main, no compare, no history) runs first in its own Chrome unless --no-reset.
import {parseArgs} from "node:util"
import {appendFileSync, mkdirSync, writeFileSync} from "node:fs"
import {execSync} from "node:child_process"
import {resolve} from "node:path"
import {open, projectURL, waitForBoot, PROJECTS} from "../../lib/session.mjs"
import {instrument, step} from "../../lib/measure.mjs"
import {FIXTURES, SEQUENCES, reset, steps} from "../../lib/workflows.mjs"
import {threads, startProfiles, stopProfiles} from "../../lib/threads.mjs"
import {summarize} from "../../lib/summarize.mjs"

const {values: a} = parseArgs({options: {
	project: {type: "string", default: "large"},
	seq: {type: "string", default: "overlays"},
	steps: {type: "string"},
	out: {type: "string", default: "agents/overlays/results/probe"},
	profile: {type: "string", default: "agents/overlays/profile"},
	cpu: {type: "boolean", default: false},
	"no-reset": {type: "boolean", default: false},
	"step-timeout": {type: "string", default: "150000"},
	clearsw: {type: "boolean", default: false},
}})
if (a.cpu) process.env.BENCH_DEBUG_PORT ??= "9333"
const out = resolve(a.out)
mkdirSync(out, {recursive: true})
const f = FIXTURES[a.project]
const url = projectURL(a.project)
const names = a.steps ? a.steps.split(",") : SEQUENCES[a.seq]
const kill = () => { try { execSync(`pkill -9 -f -- "--user-data-dir=${resolve(a.profile)}"`) } catch {} }
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: hard timeout ${ms}ms`)), ms))])

const probe = page => page.evaluate(() => {
	const p = globalThis.__probe ?? {}
	const out = {}
	for (const [k, v] of Object.entries(p)) if (typeof v === "number") out[k] = v
	out.readersNow = (globalThis.__readersMaps ?? []).map(m => m.size)
	out.loadBlobsDocs = Object.keys(p.loadBlobsBy ?? {}).length
	for (const [k, v] of Object.entries(p.hasHeadsBy ?? {})) out["hh:" + k] = v
	return out
}).catch(e => ({error: e.message}))
const delta = (b, c) => {
	const d = {}
	for (const [k, v] of Object.entries(c)) {
		if (typeof v !== "number") { d[k] = v; continue }
		const x = v - (b[k] ?? 0)
		if (x) d[k] = /Ms$|Bytes$/.test(k) ? Math.round(x) : x
	}
	return d
}

if (a.clearsw) {
	const s = await open({profile: a.profile})
	await s.page.goto(url)
	await s.page.evaluate(async () => {
		for (const k of await caches.keys()) await caches.delete(k)
		for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
	})
	const c = await s.page.context().newCDPSession(s.page)
	await c.send("Network.clearBrowserCache")
	await s.page.reload(); await s.page.reload()
	console.log("probe live:", await s.page.evaluate(async () => { const r = await fetch("/assets/slim-DcP9xRbA.js"); return (await r.text()).includes("hasHeadsBy") }))
	await new Promise(r => setTimeout(r, 3000))
	await withTimeout(s.ctx.close(), 15000, "close").catch(kill); kill()
}
if (!a["no-reset"]) {
	const s = await open({profile: a.profile})
	await withTimeout(reset(s.page, url, {root: f.folder}), 240000, "reset").catch(e => console.log("reset:", e.message))
	await withTimeout(s.ctx.close(), 15000, "close").catch(kill); kill()
}
const {ctx, page, logs} = await open({profile: a.profile})
const cdp = await instrument(page)
const all = steps(page, f, url)
// Simulated writes to the checked-out draft's document (as a clone made by
// viewing, or a remote sync, would make): N "change" events on its handle, 100ms
// apart. Nothing is written.
all.storm = {action: () => page.evaluate(async ({root, name, n}) => {
	const rootDoc = (await window.repo.find(root)).doc()
	const ws = (await window.repo.find(rootDoc["@patchwork"].workspaceUrl)).doc()
	for (const d of ws.drafts ?? []) {
		const h = await window.repo.find(d)
		if (h.doc().name !== name) continue
		for (let i = 0; i < n; i++) {
			const doc = h.doc()
			h.emit("change", {handle: h, doc, patches: [], patchInfo: {before: doc, after: doc, source: "change"}})
			await new Promise(r => setTimeout(r, 100))
		}
		return
	}
	throw new Error("no draft " + name)
}, {root: PROJECTS[a.project], name: f.draft, n: +(process.env.STORM ?? 11)})}
let ts = []
const stepTimeout = +a["step-timeout"]
for (const name of names) {
	try {
		if (a.cpu && name !== "load") { ts = ts.length ? ts : await threads(); await startProfiles(ts, 500) }
		const before = await probe(page)
		const row = await withTimeout(step(page, cdp, name, {...all[name], timeout: stepTimeout}), stepTimeout + 30000, name)
		if (name === "load") await waitForBoot(page)
		const after = await probe(page)
		row.probe = delta(before, after)
		if (a.cpu && ts.length) {
			const profiles = await withTimeout(stopProfiles(ts), 30000, "profile stop")
			for (const [thread, p] of Object.entries(profiles)) {
				writeFileSync(`${out}/${a.project}-${name}-${thread}.cpuprofile`, JSON.stringify(p))
				row[`${thread}BusyMs`] = summarize(p, 1).busyMs
			}
		}
		row.project = a.project
		appendFileSync(`${out}/results.jsonl`, JSON.stringify(row) + "\n")
		console.log(`${a.project} ${name.padEnd(20)} visible ${row.visibleMs} settled ${row.settledMs} long ${row.longTasks}/${row.longTaskMs}ms finds ${row.finds} msgs ${row.msgOut} heap ${row.heapMB}(+${row.heapDeltaMB})MB`)
		console.log("   probe", JSON.stringify(row.probe))
	} catch (e) {
		console.log(name, "ERROR", e.message.split("\n")[0])
		console.log(logs.filter(l => /error/i.test(l)).slice(-10).join("\n"))
		break
	}
}
const stacks = await page.evaluate(() => globalThis.__probe?.cloneStacks ?? []).catch(() => [])
if (stacks.length) writeFileSync(`${out}/${a.project}-clone-stacks.json`, JSON.stringify(stacks, null, 1))
ts.forEach(t => t.close())
await withTimeout(ctx.close(), 15000, "close").catch(kill)
kill()
process.exit(0)
