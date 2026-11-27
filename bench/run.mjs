// Run a workflow sequence N times and append every step's numbers as it goes.
//
//   node run.mjs --project large --seq overlays --runs 5 --out results/baseline
//   node run.mjs --project small --seq compare --runs 1 --cpu --out results/compare-profile
//
// Each run: a throwaway Chrome resets the UI state (Main, no compare, no
// history), then a fresh Chrome on the same profile runs the steps. Every
// step has a hard timeout; a step that times out ends the run (the tab is
// likely frozen) and Chrome is killed.
import {parseArgs} from "node:util"
import {appendFileSync, mkdirSync, writeFileSync} from "node:fs"
import {execSync} from "node:child_process"
import {resolve} from "node:path"
import {open, projectURL, waitForBoot} from "./lib/session.mjs"
import {instrument, step} from "./lib/measure.mjs"
import {FIXTURES, SEQUENCES, reset, steps} from "./lib/workflows.mjs"
import {threads, startProfiles, stopProfiles} from "./lib/threads.mjs"
import {summarize} from "./lib/summarize.mjs"

const {values: a} = parseArgs({options: {
	project: {type: "string", default: "small"},
	seq: {type: "string", default: "browse"},
	steps: {type: "string"},
	runs: {type: "string", default: "1"},
	out: {type: "string", default: `results/${new Date().toISOString().slice(0, 10)}`},
	profile: {type: "string", default: ".profiles/warm"},
	cpu: {type: "boolean", default: false},
	"step-timeout": {type: "string", default: "180000"},
	"no-reset": {type: "boolean", default: false},
}})

if (a.cpu) process.env.BENCH_DEBUG_PORT ??= "9333"
const out = resolve(a.out)
mkdirSync(out, {recursive: true})
const commit = execSync("git rev-parse --short HEAD").toString().trim()
const f = FIXTURES[a.project]
const url = projectURL(a.project)
const names = a.steps ? a.steps.split(",") : SEQUENCES[a.seq]
const stepTimeout = +a["step-timeout"]
const log = row => { appendFileSync(`${out}/results.jsonl`, JSON.stringify(row) + "\n"); console.log(format(row)) }
const format = r => r.error
	? `${r.project} ${r.seq} #${r.run} ${r.step.padEnd(20)} ERROR ${r.error}`
	: `${r.project} ${r.seq} #${r.run} ${r.step.padEnd(20)} visible ${String(r.visibleMs).padStart(6)}  settled ${String(r.settledMs).padStart(6)}  long ${r.longTasks}/${r.longTaskMs}ms  task ${r.taskMs}ms  finds ${r.finds}  msgs ${r.msgOut}  heap ${r.heapMB}MB  dom ${r.domNodes}`
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: hard timeout ${ms}ms`)), ms))])
const kill = () => { try { execSync(`pkill -9 -f -- "--user-data-dir=${resolve(a.profile)}"`) } catch {} }

async function close(ctx) {
	await withTimeout(ctx.close(), 15000, "close").catch(kill)
	kill()
}

for (let run = 1; run <= +a.runs; run++) {
	if (!a["no-reset"]) {
		const s = await open({profile: a.profile})
		await withTimeout(reset(s.page, url, {root: f.folder}), 240000, "reset").catch(e => console.log("reset:", e.message))
		await close(s.ctx)
	}
	const {ctx, page, logs} = await open({profile: a.profile})
	const cdp = await instrument(page)
	const all = steps(page, f, url)
	let ts = []
	if (a.cpu) { await page.goto("about:blank") }
	for (const name of names) {
		const base = {project: a.project, seq: a.seq, run, step: name, commit, at: new Date().toISOString()}
		try {
			if (a.cpu && name !== "load") { ts = ts.length ? ts : await threads(); await startProfiles(ts, 500) }
			const row = await withTimeout(step(page, cdp, name, {...all[name], timeout: stepTimeout}), stepTimeout + 30000, name)
			if (name === "load") await waitForBoot(page)
			if (a.cpu && ts.length) {
				const profiles = await withTimeout(stopProfiles(ts), 30000, "profile stop")
				for (const [thread, p] of Object.entries(profiles)) {
					const file = `${out}/${a.project}-${a.seq}-${run}-${name}-${thread}.cpuprofile`
					writeFileSync(file, JSON.stringify(p))
					row[`${thread}BusyMs`] = summarize(p, 1).busyMs
				}
			}
			log({...base, ...row})
			await withTimeout(page.screenshot({path: `${out}/${a.project}-${a.seq}-${run}-${name}.png`}), 15000, "screenshot").catch(() => {})
		} catch (e) {
			log({...base, error: e.message.split("\n")[0]})
			const errors = logs.filter(l => /error/i.test(l)).slice(-10)
			if (errors.length) appendFileSync(`${out}/console-errors.txt`, `${a.project} ${a.seq} #${run} ${name}\n${errors.join("\n")}\n\n`)
			break
		}
	}
	ts.forEach(t => t.close())
	await close(ctx)
}
process.exit(0)
