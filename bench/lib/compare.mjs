// Two runs of the baselines → a markdown table, before and after, per step:
// median time to settled, and the median long-task time and finds.
//   node lib/compare.mjs <before/results.jsonl> <after/results.jsonl> [small|large]
import {readFileSync} from "node:fs"

const read = file => {
	const rows = readFileSync(file, "utf8").trim().split("\n").map(l => JSON.parse(l))
	// A step can come twice in a sequence (switch-main): key it by its place.
	const place = new Map()
	for (const r of rows) {
		const run = `${r.project}|${r.seq}|${r.run}`
		const i = place.get(run) ?? 0
		place.set(run, i + 1)
		r.key = `${r.seq}|${i}|${r.step}`
	}
	return rows
}
const [beforeFile, afterFile, only] = process.argv.slice(2)
const before = read(beforeFile), after = read(afterFile)
const med = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined }
const sec = ms => ms === undefined ? "–" : ms >= 10000 ? `${(ms / 1000).toFixed(0)}s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`
const pick = (rows, project, key) => rows.filter(r => r.project === project && r.key === key)
const stat = (rs, f) => { const ok = rs.filter(r => !r.error); return ok.length ? med(ok.map(f)) : undefined }
const failed = rs => rs.some(r => r.error)
const time = rs => { const v = stat(rs, r => r.settledMs); return v === undefined ? (failed(rs) ? "did not finish" : "–") : sec(v) + (failed(rs) ? " (some failed)" : "") }
const num = v => v === undefined ? "–" : Math.round(v).toLocaleString("en")

const keys = [...new Set([...before, ...after].map(r => r.key))]
for (const project of only ? [only] : ["small", "large"]) {
	console.log(`\n### ${project}\n`)
	console.log("| workflow | step | settled before | settled after | × faster | long tasks before → after | finds before → after |")
	console.log("|---|---|---|---|---|---|---|")
	for (const key of keys) {
		const b = pick(before, project, key), a = pick(after, project, key)
		if (!b.length && !a.length) continue
		const [seq, , step] = key.split("|")
		const sb = stat(b, r => r.settledMs), sa = stat(a, r => r.settledMs)
		const x = sb !== undefined && sa ? (sb / sa).toFixed(1) : "–"
		console.log(`| ${seq} | ${step} | ${time(b)} | ${time(a)} | ${x} | ${sec(stat(b, r => r.longTaskMs))} → ${sec(stat(a, r => r.longTaskMs))} | ${num(stat(b, r => r.finds))} → ${num(stat(a, r => r.finds))} |`)
	}
}
