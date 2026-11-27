import {instrument, step} from "../lib/measure.mjs"
const shot = (page, n) => page.screenshot({path: `results/smoke/flow-${n}.png`})
export default async ({page, projectURL, waitForBoot}) => {
	const cdp = await instrument(page)
	const rows = []
	const run = async (name, opts) => {
		try { rows.push(await step(page, cdp, name, {timeout: 60000, ...opts})) }
		catch (e) { rows.push({step: name, error: e.message.split("\n")[0]}) }
		await shot(page, name)
	}
	const item = name => page.locator(`.document-list-item[aria-label="${name}"]`).first()
	await run("load", {action: () => page.goto(projectURL("small")), until: () => item("analysis.py").waitFor()})
	await run("open-analysis.py", {action: () => item("analysis.py").click(), until: () => page.locator(".cm-content").first().waitFor()})
	await run("expand-data", {action: () => item("data").click(), until: () => item("ed_visits.csv").waitFor()})
	await run("open-ed_visits.csv", {action: () => item("ed_visits.csv").click(), until: () => page.waitForTimeout(100)})
	await run("open-history", {action: () => page.getByLabel("Show history").click(), until: () => page.waitForTimeout(100)})
	rows.push({historyText: (await page.evaluate(() => document.body.innerText)).slice(0, 1200).replace(/\n+/g, " | ")})
	await run("switch-draft", {
		action: async () => { await page.locator(".projects__token").first().click(); await page.locator(".projects__menu-item:not(.projects__menu-item--draft)", {hasText: "explore/winter-example-day"}).first().click() },
		until: () => page.locator(".projects__token", {hasText: "winter"}).first().waitFor(),
	})
	await run("switch-main", {
		action: async () => { await page.locator(".projects__token").first().click(); await page.locator(".projects__menu-item", {hasText: /^Main$/}).first().click() },
		until: () => page.locator(".projects__token", {hasText: /^Main$/}).first().waitFor(),
	})
	try {
	await page.locator(".projects__token").first().click({timeout: 5000})
	await page.locator(".projects__menu-item", {hasText: "Compare with"}).first().hover({timeout: 5000})
	await page.waitForTimeout(500); await shot(page, "compare-menu")
	rows.push({compareMenu: (await page.evaluate(() => [...document.querySelectorAll(".projects__menu-item")].filter(b => b.offsetParent).map(b => b.className + " | " + b.innerText.replace(/\n/g, " ")))).slice(0, 40)})
	await page.keyboard.press("Escape")
	} catch (e) { rows.push({compareError: e.message.split("\n")[0]}) }
	return rows
}
