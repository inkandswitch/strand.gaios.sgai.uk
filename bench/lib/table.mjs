// Baseline JSONL → markdown table: median (max) per sequence and step, small vs large.
//   node lib/table.mjs results/baseline-…/results.jsonl
import {readFileSync} from "node:fs"
const rows = readFileSync(process.argv[2], "utf8").trim().split("\n").map(l => JSON.parse(l))
const key = r => `${r.seq}|${r.step}`
const groups = new Map()
for (const r of rows) {
	const k = key(r); if (!groups.has(k)) groups.set(k, {seq: r.seq, step: r.step, small: [], large: []})
	groups.get(k)[r.project].push(r)
}
const med = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined }
const sec = ms => ms === undefined ? "–" : ms >= 10000 ? `${(ms / 1000).toFixed(0)}s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`
const cell = (rs, f) => {
	const ok = rs.filter(r => !r.error)
	const errs = rs.length - ok.length
	if (!ok.length) return errs ? `did not finish (${errs}/${rs.length})` : "–"
	const v = ok.map(f)
	return `${sec(med(v))}${ok.length > 1 ? ` (${sec(Math.max(...v))})` : ""}${errs ? ` +${errs} failed` : ""}`
}
const n = (rs, f) => { const ok = rs.filter(r => !r.error); return ok.length ? Math.round(med(ok.map(f))).toLocaleString("en") : "–" }
console.log("| workflow | step | small: visible | small: settled | large: visible | large: settled | large: long tasks | large: finds |")
console.log("|---|---|---|---|---|---|---|---|")
for (const g of groups.values())
	console.log(`| ${g.seq} | ${g.step} | ${cell(g.small, r => r.visibleMs)} | ${cell(g.small, r => r.settledMs)} | ${cell(g.large, r => r.visibleMs)} | ${cell(g.large, r => r.settledMs)} | ${cell(g.large, r => r.longTaskMs)} | ${n(g.large, r => r.finds)} |`)
