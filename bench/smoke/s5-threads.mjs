import {threads, startProfiles, stopProfiles, heaps} from "../lib/threads.mjs"
import {summarize} from "../lib/summarize.mjs"
import {writeFileSync} from "node:fs"
export default async ({page, projectURL, waitForBoot}) => {
	await page.goto(projectURL("small"))
	await waitForBoot(page)
	await page.locator('.document-list-item[aria-label="analysis.py"]').waitFor({timeout: 60000})
	await page.waitForTimeout(3000)
	const ts = await threads()
	const out = {threads: ts.map(t => t.name), heapsBefore: await heaps(ts)}
	await startProfiles(ts)
	const t0 = Date.now()
	await page.locator(".projects__token").first().click()
	await page.locator(".projects__menu-item:not(.projects__menu-item--draft)", {hasText: "explore/july-calibration"}).first().click()
	await page.locator(".projects__token", {hasText: "july"}).first().waitFor()
	await page.waitForTimeout(4000)
	out.switchMs = Date.now() - t0
	const profiles = await stopProfiles(ts)
	out.heapsAfter = await heaps(ts)
	for (const [name, p] of Object.entries(profiles)) {
		writeFileSync(`results/smoke/switch-${name}.cpuprofile`, JSON.stringify(p))
		const s = summarize(p, 8)
		out[name] = {busyMs: s.busyMs, self: s.self, bySource: s.bySource.slice(0, 5)}
	}
	ts.forEach(t => t.close())
	return out
}
