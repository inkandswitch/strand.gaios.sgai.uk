// Shape of a project: members, types, sizes, history lengths, drafts and merges.
const key = process.env.PROJECT ?? "small"
export default async ({page, projectURL, PROJECTS, waitForBoot}) => {
	await page.goto(projectURL(key))
	await waitForBoot(page)
	return page.evaluate(async (root) => {
		const t0 = performance.now()
		const sizeOf = d => {
			const c = d.content ?? d.text ?? d.contents
			if (typeof c === "string") return c.length
			if (c instanceof Uint8Array) return c.byteLength
			if (c && typeof c === "object" && "value" in c) return String(c.value).length
			return JSON.stringify(d).length
		}
		const members = []
		const queue = [{url: root, path: "", type: "folder"}]
		let firstMetrics
		while (queue.length) {
			const batch = queue.splice(0, 16)
			await Promise.all(batch.map(async m => {
				const t = performance.now()
				const h = await window.repo.find(m.url)
				const d = h.doc()
				const ms = performance.now() - t
				let hist = -1
				try { hist = h.history()?.length ?? -1 } catch {}
				if (!firstMetrics) try { firstMetrics = h.metrics?.() } catch (e) { firstMetrics = String(e) }
				members.push({path: m.path || "/", type: m.type, size: sizeOf(d), hist, findMs: Math.round(ms), docKeys: Object.keys(d).join(",")})
				if (Array.isArray(d.docs)) for (const c of d.docs) queue.push({url: c.url, path: `${m.path}/${c.name}`, type: c.type})
			}))
		}
		const rootDoc = (await window.repo.find(root)).doc()
		const ws = (await window.repo.find(rootDoc["@patchwork"].workspaceUrl)).doc()
		const overlays = {}
		for (const [kind, list] of [["drafts", ws.drafts ?? []], ["merges", ws.merges ?? []]])
			overlays[kind] = await Promise.all(list.map(async u => {
				const d = (await window.repo.find(u)).doc()
				return {url: u, name: d.name, parent: d.parent, source: d.source, target: d.target, clones: Object.keys(d.clones ?? {}).length}
			}))
		const byType = {}
		for (const m of members) byType[m.type] = (byType[m.type] ?? 0) + 1
		const sorted = [...members].sort((a, b) => b.size - a.size)
		const byHist = [...members].sort((a, b) => b.hist - a.hist)
		return {
			walkMs: Math.round(performance.now() - t0), members: members.length, byType,
			totalSize: members.reduce((s, m) => s + m.size, 0),
			largest: sorted.slice(0, 8).map(m => `${m.path} ${m.type} ${m.size}`),
			mostHistory: byHist.slice(0, 5).map(m => `${m.path} hist=${m.hist}`),
			rootHistory: members.find(m => m.path === "/")?.hist,
			slowestFind: [...members].sort((a, b) => b.findMs - a.findMs).slice(0, 5).map(m => `${m.path} ${m.findMs}ms`),
			docKeySamples: [...new Set(members.map(m => `${m.type}:${m.docKeys}`))].slice(0, 12),
			workspaceKeys: Object.keys(ws), overlays, metricsSample: firstMetrics,
		}
	}, PROJECTS[key])
}
