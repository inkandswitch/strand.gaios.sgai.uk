// Attribute a profile's samples to JS (non-wasm) frames: for each sample, the
// innermost JS frames on its stack (depth N), summed. Optional filter on the
// sample's leaf (regex) to see who calls e.g. deflate.
//   node agents/compare/attribute.mjs <file.cpuprofile> [leafRegex] [depth=2] [top=30]
import {readFileSync} from "node:fs"
const [,, file, leaf = "", depth = "2", top = "30"] = process.argv
const p = JSON.parse(readFileSync(file, "utf8"))
const nodes = new Map(p.nodes.map(n => [n.id, n]))
const parent = new Map()
for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const label = n => { const f = n.callFrame; const src = (f.url || "").replace(/^.*\//, "").replace(/-[A-Za-z0-9_]{8}\.js$/, ".js"); return `${f.functionName || "(anon)"} ${src}:${f.lineNumber + 1}` }
const isJs = n => n.callFrame.url && !/\.wasm/.test(n.callFrame.url) && !/^(js-to-wasm|wasm-to-js)/.test(n.callFrame.functionName) && !/^(__orig_|diff$|loadIncremental$|getChangesMetaSince$|clone$|view$|merge$)/.test(n.callFrame.functionName) && !/slim-DcP9xRbA/.test(n.callFrame.url)
const out = new Map()
let total = 0
p.samples.forEach((id, i) => {
	const us = p.timeDeltas[i + 1] ?? p.timeDeltas[i] ?? 0
	const n = nodes.get(id)
	if (["(idle)", "(program)", "(garbage collector)"].includes(n.callFrame.functionName)) return
	if (leaf && !new RegExp(leaf).test(n.callFrame.functionName)) return
	const stack = []
	for (let q = id; q !== undefined && stack.length < +depth; q = parent.get(q)) { const m = nodes.get(q); if (isJs(m)) stack.push(label(m)) }
	const k = stack.join(" < ") || "(no js)"
	out.set(k, (out.get(k) ?? 0) + us); total += us
})
console.log(`matched ${Math.round(total / 1000)}ms`)
for (const [k, v] of [...out].sort((a, b) => b[1] - a[1]).slice(0, +top)) console.log(`${String(Math.round(v / 1000)).padStart(6)}ms  ${k}`)
