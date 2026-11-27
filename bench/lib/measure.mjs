// Measuring one step: wall time to "settled", long tasks, message traffic, heap, CPU profile.
//
// Settled: the expected UI is there (the step's own `until`), and then neither a
// long task nor any MessagePort traffic (the tab <-> service-worker repo relay)
// has happened for `quiet` ms.
import {writeFileSync} from "node:fs"

const INIT = () => {
	const p = (window.__perf = {long: [], msgOut: 0, msgIn: 0, bytesOut: 0, lastActivity: performance.now(), finds: 0})
	new PerformanceObserver(list => {
		for (const e of list.getEntries()) {
			p.long.push([e.startTime, e.duration])
			p.lastActivity = Math.max(p.lastActivity, e.startTime + e.duration)
		}
	}).observe({type: "longtask", buffered: true})
	const post = MessagePort.prototype.postMessage
	MessagePort.prototype.postMessage = function (m, ...rest) {
		p.msgOut++
		p.lastActivity = performance.now()
		if (m instanceof ArrayBuffer) p.bytesOut += m.byteLength
		else if (m?.data instanceof Uint8Array) p.bytesOut += m.data.byteLength
		return post.call(this, m, ...rest)
	}
	addEventListener("message", () => { p.msgIn++; p.lastActivity = performance.now() }, true)
	const addListener = MessagePort.prototype.addEventListener
	MessagePort.prototype.addEventListener = function (type, fn, ...rest) {
		if (type !== "message") return addListener.call(this, type, fn, ...rest)
		return addListener.call(this, type, function (e) { p.msgIn++; p.lastActivity = performance.now(); return fn.call(this, e) }, ...rest)
	}
	const onmessage = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage")
	Object.defineProperty(MessagePort.prototype, "onmessage", {
		...onmessage,
		set(fn) { onmessage.set.call(this, fn && function (e) { p.msgIn++; p.lastActivity = performance.now(); return fn.call(this, e) }) },
	})
	// count repo.find once the repo exists
	const wrap = () => {
		if (!window.repo || window.repo.__wrapped) return
		const find = window.repo.find.bind(window.repo)
		window.repo.find = (...a) => { p.finds++; return find(...a) }
		window.repo.__wrapped = true
	}
	const t = setInterval(() => { wrap(); if (window.repo?.__wrapped) clearInterval(t) }, 20)
}

export async function instrument(page) {
	await page.addInitScript(INIT)
	const cdp = await page.context().newCDPSession(page)
	await cdp.send("Performance.enable")
	await cdp.send("Profiler.enable")
	await cdp.send("Profiler.setSamplingInterval", {interval: 200})
	return cdp
}

async function metrics(cdp) {
	const {metrics} = await cdp.send("Performance.getMetrics")
	return Object.fromEntries(metrics.map(m => [m.name, m.value]))
}

const snap = page => page.evaluate(() => !window.__perf ? {long: 0, longMs: 0, msgOut: 0, msgIn: 0, finds: 0, lastActivity: 0, now: 0} : ({...window.__perf, long: window.__perf.long.length, longMs: window.__perf.long.reduce((s, [, d]) => s + d, 0), now: performance.now()}))

export async function settle(page, {quiet = 500, timeout = 120000, cdp, busyRatio = 0.1} = {}) {
	// 1. no long task and no MessagePort traffic for `quiet` ms
	await page.waitForFunction(q => !window.__perf || performance.now() - window.__perf.lastActivity > q, quiet, {timeout, polling: 100})
	if (!cdp) return
	// 2. the page's main thread is (nearly) idle across a whole `quiet` window
	const end = Date.now() + timeout
	let prev = (await metrics(cdp)).TaskDuration, prevAt = Date.now()
	while (Date.now() < end) {
		await new Promise(r => setTimeout(r, quiet))
		const now = (await metrics(cdp)).TaskDuration, at = Date.now()
		if ((now - prev) * 1000 < busyRatio * (at - prevAt)) return
		prev = now; prevAt = at
	}
	throw new Error("settle: still busy after timeout")
}

/**
 * Runs one step and returns its numbers. `action` does the thing; `until`
 * waits for the UI that says it's done. Optional CPU profile written to `profile`.
 */
export async function step(page, cdp, name, {action, until, quiet, timeout, profile} = {}) {
	await settle(page, {quiet: 300, cdp}).catch(() => {})
	const m0 = await metrics(cdp), s0 = await snap(page)
	if (profile) await cdp.send("Profiler.start")
	const t0 = Date.now()
	await action()
	if (until) await until()
	const visible = Date.now() - t0
	await settle(page, {quiet, timeout, cdp})
	const s1 = await snap(page)
	const settledAt = Math.round(s1.lastActivity - s0.now)
	const total = Date.now() - t0
	if (profile) { const {profile: p} = await cdp.send("Profiler.stop"); writeFileSync(profile, JSON.stringify(p)) }
	const m1 = await metrics(cdp)
	return {
		step: name, visibleMs: visible, settledMs: Math.max(visible, settledAt), wallMs: total,
		longTasks: s1.long - s0.long, longTaskMs: Math.round(s1.longMs - s0.longMs),
		scriptMs: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000),
		taskMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
		layoutMs: Math.round((m1.LayoutDuration - m0.LayoutDuration) * 1000),
		heapMB: +(m1.JSHeapUsedSize / 1e6).toFixed(1), heapDeltaMB: +((m1.JSHeapUsedSize - m0.JSHeapUsedSize) / 1e6).toFixed(1),
		msgOut: s1.msgOut - s0.msgOut, msgIn: s1.msgIn - s0.msgIn, finds: s1.finds - s0.finds, domNodes: m1.Nodes,
	}
}
