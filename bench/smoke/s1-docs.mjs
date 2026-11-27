export default async ({page, projectURL, PROJECTS, waitForBoot}) => {
	await page.goto(projectURL("small"))
	await waitForBoot(page)
	return page.evaluate(async (urls) => {
		const summarize = v => JSON.stringify(v, (k, x) => typeof x === "string" && x.length > 80 ? x.slice(0, 80) + "…" : (x instanceof Uint8Array ? `<bytes ${x.length}>` : x)).slice(0, 1500)
		const out = {}
		for (const [k, url] of Object.entries(urls)) {
			const t = performance.now()
			const h = await window.repo.find(url)
			const d = h.doc()
			out[k] = {ms: Math.round(performance.now() - t), keys: Object.keys(d), doc: summarize(d), handleKeys: Object.getOwnPropertyNames(Object.getPrototypeOf(h)).slice(0, 40)}
		}
		out.patchworkKeys = Object.keys(window.patchwork)
		return out
	}, PROJECTS)
}
