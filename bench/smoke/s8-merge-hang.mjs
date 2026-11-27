// Profile the first 60s after asking for a merge preview of a draft into Main.
import {threads, startProfiles, stopProfiles} from "../lib/threads.mjs"
import {summarize} from "../lib/summarize.mjs"
import {writeFileSync} from "node:fs"
const DRAFT = process.env.DRAFT ?? "evaluate-script"
export default async ({page, projectURL, waitForBoot}) => {
	await page.goto(projectURL("large"))
	await waitForBoot(page)
	const token = () => page.locator(".projects__token").first()
	await page.locator('.document-list-item[aria-label="src"]').waitFor({timeout: 180000})
	await page.waitForTimeout(2000)
	const url0 = page.url()
	// check out the draft, comparison closed
	if (page.url().includes("compare=")) { await page.goto(projectURL("large")); await page.waitForTimeout(3000) }
	await token().click()
	await page.locator(".projects__menu-item:not(.projects__menu-item--draft):visible", {hasText: new RegExp(`^${DRAFT}(copied|$)`)}).first().click()
	await page.waitForTimeout(8000)
	const ts = await threads()
	await startProfiles(ts, 500)
	const t0 = Date.now()
	await token().click()
	await page.locator(".projects__menu-item:visible", {hasText: "Merge into"}).first().click()
	await page.locator(".projects__menu-item--draft:visible", {hasText: /^Main/}).first().click()
	const done = await page.waitForFunction(() => true, null, {timeout: 60000, polling: 1000}).then(() => Date.now() - t0).catch(() => "page unresponsive 60s")
	await new Promise(r => setTimeout(r, Math.max(0, 60000 - (Date.now() - t0))))
	const profiles = await Promise.race([stopProfiles(ts), new Promise(r => setTimeout(() => r(null), 30000))])
	const out = {url0, pageRespondedAfter: done}
	if (!profiles) return {...out, profile: "Profiler.stop timed out"}
	for (const [name, p] of Object.entries(profiles)) {
		writeFileSync(`results/smoke/merge-${name}.cpuprofile`, JSON.stringify(p))
		const s = summarize(p, 15)
		out[name] = {busyMs: s.busyMs, self: s.self.slice(0, 10), total: s.total.filter(l => !/wasm/.test(l)).slice(0, 25)}
	}
	ts.forEach(t => t.close())
	return out
}
