// CPU-profile every JS thread strand runs on: the page, the automerge
// SharedWorker and the service worker. Needs Chrome launched with
// BENCH_DEBUG_PORT set (see session.mjs); talks raw CDP to each target.
const PORT = () => process.env.BENCH_DEBUG_PORT

class Target {
	constructor(info) { this.info = info; this.id = 0; this.pending = new Map() }
	async connect() {
		this.ws = new WebSocket(this.info.webSocketDebuggerUrl)
		await new Promise((ok, fail) => { this.ws.onopen = ok; this.ws.onerror = fail })
		this.ws.onmessage = e => { const m = JSON.parse(e.data); const p = this.pending.get(m.id); if (p) { this.pending.delete(m.id); m.error ? p[1](new Error(m.error.message)) : p[0](m.result) } }
		return this
	}
	send(method, params = {}) {
		const id = ++this.id
		this.ws.send(JSON.stringify({id, method, params}))
		return new Promise((ok, fail) => this.pending.set(id, [ok, fail]))
	}
	close() { this.ws.close() }
}

const NAMES = {page: "page", shared_worker: "shared-worker", service_worker: "service-worker"}

export async function threads() {
	if (!PORT()) throw new Error("set BENCH_DEBUG_PORT to profile workers")
	const list = await (await fetch(`http://127.0.0.1:${PORT()}/json/list`)).json()
	const mine = list.filter(t => NAMES[t.type] && t.url.startsWith(process.env.BENCH_BASE ?? "http://localhost:5199"))
	return Promise.all(mine.map(async t => { const c = await new Target(t).connect(); c.name = NAMES[t.type]; return c }))
}

export async function startProfiles(targets, interval = 200) {
	for (const t of targets) { await t.send("Profiler.enable"); await t.send("Profiler.setSamplingInterval", {interval}); await t.send("Profiler.start") }
}
export async function stopProfiles(targets) {
	const out = {}
	for (const t of targets) out[t.name] = (await t.send("Profiler.stop")).profile
	return out
}
export async function heaps(targets) {
	const out = {}
	for (const t of targets) { const h = await t.send("Runtime.getHeapUsage").catch(() => null); out[t.name] = h && +(h.usedSize / 1e6).toFixed(1) }
	return out
}
