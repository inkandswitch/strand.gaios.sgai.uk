// hasHeads (getChangeByHash per head) vs getChangeMetaByHash vs a cached
// metadata set, over every member of the project, as loaded.
//   BENCH_BASE=http://localhost:5202 PROJECT=large node smoke/run.mjs agents/overlays/hasheads-micro.mjs agents/overlays/profile
import {FIXTURES} from "../../lib/workflows.mjs"
const key = process.env.PROJECT ?? "large"
export default async ({page, projectURL, PROJECTS, waitForBoot}) => {
	await page.goto(projectURL(key))
	await page.locator(`.document-list-item[aria-label="${FIXTURES[key].folder}"]`).first().waitFor({timeout: 180000})
	await waitForBoot(page)
	await page.waitForTimeout(5000)
	return page.evaluate(async root => {
		const AM = await import("/assets/slim-DcP9xRbA.js")
		const hasHeads = AM.Y, getBackend = AM.N, getHeads = AM.W, getChangesMetaSince = AM.F
		const docs = []
		const queue = [root]
		const seen = new Set(queue)
		while (queue.length) {
			const h = await window.repo.find(queue.shift())
			const d = h.doc()
			docs.push(d)
			for (const c of d.docs ?? []) if (!seen.has(c.url)) { seen.add(c.url); queue.push(c.url) }
		}
		const time = f => { const t = performance.now(); for (const d of docs) f(d); return Math.round(performance.now() - t) }
		const worst = []
		const hh = time(d => { const t = performance.now(); hasHeads(d, getHeads(d)); worst.push([performance.now() - t, d.name ?? d.title]) })
		const meta = time(d => { const b = getBackend(d); for (const x of getHeads(d)) b.getChangeMetaByHash(x) })
		const metas = time(d => { const s = new Set(getChangesMetaSince(d, []).map(m => m.hash)); getHeads(d).every(x => s.has(x)) })
		worst.sort((a, b) => b[0] - a[0])
		return {docs: docs.length, hasHeadsMs: hh, getChangeMetaByHashMs: meta, metasSetMs: metas, worst: worst.slice(0, 6).map(([ms, n]) => `${n} ${ms.toFixed(1)}ms`)}
	}, PROJECTS[key])
}
