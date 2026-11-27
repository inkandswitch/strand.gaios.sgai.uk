// Merge preview (draft → Main) with the __probe counters of instrument.mjs.
//   PROJECT=small WINDOW=40000 [CPU=1] [CLEAR=1] BENCH_BASE=http://localhost:5201 \
//     node smoke/run.mjs agents/merge/probe-merge.mjs agents/merge/profile
// Prints the probe lines as they arrive (relative to the click), page
// responsiveness (. ok, s slow >500ms, X no answer in 3s), Chrome RSS, and with
// CPU=1 a page CPU profile summary.
import {threads, startProfiles, stopProfiles} from "../../lib/threads.mjs"
import {summarize} from "../../lib/summarize.mjs"
import {FIXTURES, reset, ui} from "../../lib/workflows.mjs"
import {writeFileSync, mkdirSync} from "node:fs"
import {execSync} from "node:child_process"
const key = process.env.PROJECT ?? "small", WINDOW = +(process.env.WINDOW ?? 40000)
const OUT = process.env.OUT ?? `agents/merge/results/${key}-${Date.now()}`
const rss = () => { try { return Math.round(+execSync(`ps -eo rss,args | grep -- "--user-data-dir=.*agents/merge/profile" | grep -v grep | awk '{s+=$1} END {print s}'`).toString() / 1024) } catch { return -1 } }
const race = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r("TIMEOUT"), ms))])
export default async ({page, projectURL, logs}) => {
	mkdirSync(OUT, {recursive: true})
	const f = FIXTURES[key], u = ui(page)
	if (process.env.CLEAR) {
		await page.goto(projectURL(key))
		await page.evaluate(async () => {
			for (const k of await caches.keys()) await caches.delete(k)
			for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
		})
		const cdp = await page.context().newCDPSession(page)
		await cdp.send("Network.clearBrowserCache"); await cdp.detach()
		await page.reload(); await page.reload()
	}
	await reset(page, projectURL(key), {root: f.folder})
	const live = await page.evaluate(() => !!globalThis.__probe && "Repo.new" in __probe.c)
	if (!live) return "probe NOT live (or slim not patched)"
	await u.pickOverlay(f.draft); await u.checkedOut(f.draft).waitFor({timeout: 120000})
	await page.waitForTimeout(+(process.env.SETTLE ?? 8000))
	const before = await page.evaluate(() => JSON.parse(JSON.stringify({c: __probe.c, ms: __probe.ms})))
	const lines = []
	let t0 = 0
	page.on("console", m => { const s = m.text(); if (t0 && s.startsWith("__probe ")) lines.push(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${s.slice(8)}`) })
	let ts = []
	if (process.env.CPU) { ts = (await threads()).filter(t => t.name === "page"); await startProfiles(ts, 1000) }
	const mem = []
	t0 = Date.now()
	const watch = setInterval(() => mem.push(`${Math.round((Date.now() - t0) / 1000)}s:${rss()}MB`), 5000)
	await u.submenu("Merge into", "Main")
	const responsive = []
	let quietSince = 0
	while (Date.now() - t0 < WINDOW) {
		const t = Date.now()
		const r = await race(page.evaluate(() => 1), 3000)
		responsive.push(r === "TIMEOUT" ? "X" : Date.now() - t > 500 ? "s" : ".")
		await new Promise(r => setTimeout(r, 500))
	}
	clearInterval(watch)
	const after = await race(page.evaluate(() => { __probe.dump(); return JSON.parse(JSON.stringify({c: __probe.c, ms: __probe.ms, maxIn: __probe.maxIn})) }), 5000)
	const out = {key, url: page.url(), responsive: responsive.join(""), mem: mem.join(" ")}
	if (after !== "TIMEOUT") {
		const d = {}
		for (const k of new Set([...Object.keys(after.c), ...Object.keys(after.ms)])) {
			const c = (after.c[k] | 0) - (before.c[k] | 0), ms = Math.round((after.ms[k] ?? 0) - (before.ms[k] ?? 0))
			if (c || ms) d[k] = after.ms[k] !== undefined ? `${c} / ${ms}ms` : c
		}
		out.delta = d
		out.maxIn = after.maxIn
	} else out.delta = "page unresponsive; see probe lines"
	out.probeLines = lines.length
	out.errors = logs.filter(l => /error|warn/i.test(l) && !l.includes("__probe")).slice(-12)
	writeFileSync(`${OUT}/probe-lines.txt`, lines.join("\n"))
	if (ts.length) {
		const profiles = await race(stopProfiles(ts), 30000)
		if (profiles !== "TIMEOUT") for (const [name, p] of Object.entries(profiles)) {
			writeFileSync(`${OUT}/${name}.cpuprofile`, JSON.stringify(p))
			const s = summarize(p, 25)
			out.cpu = {busyMs: s.busyMs, self: s.self.slice(0, 15), total: s.total.slice(0, 40)}
		}
		ts.forEach(t => t.close())
	}
	writeFileSync(`${OUT}/summary.json`, JSON.stringify(out, null, 1))
	if (after === "TIMEOUT") out.lastProbe = lines.slice(-3)
	return out
}
