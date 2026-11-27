// Poor man's sampler for a frozen tab: Debugger.pause every few seconds, record the stack, resume.
import {threads} from "../lib/threads.mjs"
import {FIXTURES, reset, ui} from "../lib/workflows.mjs"
import {writeFileSync} from "node:fs"
const key = process.env.PROJECT ?? "large", SAMPLES = +(process.env.SAMPLES ?? 10)
const race = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r("TIMEOUT"), ms))])
export default async ({page, projectURL}) => {
	const f = FIXTURES[key], u = ui(page)
	await reset(page, projectURL(key), {root: f.folder})
	await u.pickOverlay(f.draft); await u.checkedOut(f.draft).waitFor({timeout: 120000})
	await page.waitForTimeout(5000)
	const [pg] = (await threads()).filter(t => t.name === "page")
	const paused = []
	pg.ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.method === "Debugger.paused") paused.push(m.params) })
	await pg.send("Debugger.enable")
	await u.submenu("Merge into", "Main")
	const t0 = Date.now(), stacks = []
	await new Promise(r => setTimeout(r, 4000))
	for (let i = 0; i < SAMPLES; i++) {
		const n = paused.length
		const r = await race(pg.send("Debugger.pause"), 10000)
		const ok = await race((async () => { while (paused.length === n) await new Promise(r => setTimeout(r, 50)) })(), 10000)
		const p = paused.at(-1)
		stacks.push({t: Math.round((Date.now() - t0) / 1000), pause: r === "TIMEOUT" ? "timeout" : "ok", gotPaused: ok !== "TIMEOUT",
			frames: ok === "TIMEOUT" ? [] : p.callFrames.slice(0, 40).map(c => `${c.functionName || "(anon)"} ${c.url.replace(/^.*\/assets\//, "")}:${c.location.lineNumber + 1}`)})
		if (ok !== "TIMEOUT") await race(pg.send("Debugger.resume"), 10000)
		await new Promise(r => setTimeout(r, 3000))
	}
	writeFileSync(`results/smoke/merge-${key}-stacks.json`, JSON.stringify(stacks, null, 1))
	return stacks.map(s => `t=${s.t}s ${s.pause}/${s.gotPaused}\n  ` + s.frames.join("\n  ")).join("\n\n")
}
