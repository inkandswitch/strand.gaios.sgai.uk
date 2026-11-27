// node timeline.mjs <probe-lines.txt> [keys-regex] — per probe line, what changed since the first line (or since click baseline).
import {readFileSync} from "node:fs"
const [,, file, re] = process.argv
const rows = readFileSync(file, "utf8").trim().split("\n").map(l => { const m = l.match(/^(\S+) (\d+) (.*)$/); return {t: m[1], d: JSON.parse(m[3])} })
const base = rows[0].d, pick = re ? new RegExp(re) : /./
let prev = base
for (const r of rows) {
	const out = []
	for (const k of Object.keys(r.d.c)) if (pick.test(k)) {
		const c = (r.d.c[k] | 0) - (base.c[k] | 0), ms = r.d.ms[k] !== undefined ? Math.round(r.d.ms[k] - (base.ms[k] ?? 0)) : undefined
		const pc = (prev.c[k] | 0)
		if (r.d.c[k] !== pc || r === rows.at(-1)) out.push(`${k}=${c}${ms !== undefined ? `/${ms}ms` : ""}`)
	}
	console.log(r.t, out.join(" "))
	prev = r.d
}
