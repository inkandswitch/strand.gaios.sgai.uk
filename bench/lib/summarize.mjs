// Summarize a .cpuprofile: total sampled time, and self/total time by function and by source.
//   node lib/summarize.mjs <file.cpuprofile> [top=25]
import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"

export function summarize(profile, top = 25) {
	const nodes = new Map(profile.nodes.map(n => [n.id, n]))
	const parent = new Map()
	for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
	const self = new Map()
	const dt = profile.timeDeltas
	profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (dt[i + 1] ?? dt[i] ?? 0)))
	const label = n => {
		const f = n.callFrame
		const src = f.url ? f.url.replace(/^.*?\/\/[^/]+\//, "").replace(/\?.*$/, "") : ""
		return `${f.functionName || "(anon)"} ${src}${src ? `:${f.lineNumber + 1}` : ""}`
	}
	const bySelf = new Map(), byTotal = new Map(), bySource = new Map()
	let total = 0, idle = 0
	for (const [id, us] of self) {
		const n = nodes.get(id), l = label(n), name = n.callFrame.functionName
		total += us
		if (name === "(idle)" || name === "(program)") { if (name === "(idle)") idle += us }
		bySelf.set(l, (bySelf.get(l) ?? 0) + us)
		const src = (n.callFrame.url || `(${name})`).replace(/^.*?\/\/[^/]+\//, "").replace(/-[A-Za-z0-9_]{8}\.js$/, ".js")
		bySource.set(src, (bySource.get(src) ?? 0) + us)
		const seen = new Set()
		for (let p = id; p !== undefined; p = parent.get(p)) {
			const pl = label(nodes.get(p)); if (seen.has(pl)) continue; seen.add(pl)
			byTotal.set(pl, (byTotal.get(pl) ?? 0) + us)
		}
	}
	const ms = us => Math.round(us / 1000)
	const sorted = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${String(ms(v)).padStart(6)}ms  ${k}`)
	return {busyMs: ms(total - idle), idleMs: ms(idle), self: sorted(bySelf), total: sorted(byTotal).filter(l => !/\(root\)|\(program\)/.test(l)), bySource: sorted(bySource).slice(0, 12)}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const s = summarize(JSON.parse(readFileSync(process.argv[2], "utf8")), +(process.argv[3] ?? 25))
	console.log(`busy ${s.busyMs}ms, idle ${s.idleMs}ms\n\n-- self --\n${s.self.join("\n")}\n\n-- total (inclusive) --\n${s.total.join("\n")}\n\n-- by source --\n${s.bySource.join("\n")}`)
}
