// What a merge preview (draft → Main) does in its first WINDOW ms: CPU on every thread, Chrome's memory.
import {threads, startProfiles, stopProfiles} from "../lib/threads.mjs"
import {summarize} from "../lib/summarize.mjs"
import {FIXTURES, reset, ui} from "../lib/workflows.mjs"
import {writeFileSync} from "node:fs"
import {execSync} from "node:child_process"
const key = process.env.PROJECT ?? "small", WINDOW = +(process.env.WINDOW ?? 25000)
const rss = () => { try { return Math.round(+execSync(`ps -eo rss,args | grep -- "--user-data-dir=.*profiles/merge" | grep -v grep | awk '{s+=$1} END {print s}'`).toString() / 1024) } catch { return -1 } }
const race = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r("TIMEOUT"), ms))])
export default async ({page, projectURL}) => {
	const f = FIXTURES[key], u = ui(page)
	await reset(page, projectURL(key), {root: f.folder})
	await u.pickOverlay(f.draft); await u.checkedOut(f.draft).waitFor({timeout: 120000})
	await page.waitForTimeout(5000)
	const ts = await threads()
	await startProfiles(ts, 1000)
	const mem = [], t0 = Date.now()
	const watch = setInterval(() => mem.push(`${Math.round((Date.now() - t0) / 1000)}s:${rss()}MB`), 2000)
	await u.submenu("Merge into", "Main")
	const responsive = []
	while (Date.now() - t0 < WINDOW) {
		const t = Date.now()
		const r = await race(page.evaluate(() => 1), 3000)
		responsive.push(r === "TIMEOUT" ? "X" : Date.now() - t > 500 ? "s" : ".")
		await new Promise(r => setTimeout(r, 500))
	}
	clearInterval(watch)
	const profiles = await race(stopProfiles(ts), 30000)
	const out = {url: page.url(), responsive: responsive.join(""), mem: mem.join(" ")}
	if (profiles === "TIMEOUT") return {...out, profile: "stop timed out"}
	for (const [name, p] of Object.entries(profiles)) {
		writeFileSync(`results/smoke/merge-${key}-${name}.cpuprofile`, JSON.stringify(p))
		const s = summarize(p, 14)
		out[name] = {busyMs: s.busyMs, self: s.self.slice(0, 8), total: s.total.filter(l => !/wasm|\(idle\)/.test(l)).slice(0, 22)}
	}
	ts.forEach(t => t.close())
	await race(page.screenshot({path: `results/smoke/merge-${key}.png`}), 10000)
	return out
}
