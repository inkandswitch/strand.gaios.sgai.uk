// Every workflow once on a project, measured. PROJECT=small|large, DRAFT=<name>
import {instrument, step} from "../lib/measure.mjs"
import {writeFileSync} from "node:fs"
const key = process.env.PROJECT ?? "large"
const DRAFT = process.env.DRAFT ?? "evaluate-script"
export default async ({page, projectURL}) => {
	const cdp = await instrument(page)
	const rows = []
	const shot = n => page.screenshot({path: `results/smoke/${key}-${n}.png`})
	const run = async (name, opts) => {
		try { rows.push(await step(page, cdp, name, {timeout: 120000, ...opts})) }
		catch (e) { rows.push({step: name, error: e.message.split("\n")[0]}) }
		await shot(name)
	}
	const item = name => page.locator(`.document-list-item[aria-label="${name}"]`).first()
	const token = () => page.locator(".projects__token").first()
	const menu = text => page.locator(".projects__menu-item:visible", {hasText: text}).first()
	const exact = name => typeof name === "string" ? new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "(copied|$)") : name
	const checkout = async name => { await token().click(); await page.locator(".projects__menu-item:not(.projects__menu-item--draft):visible", {hasText: exact(name)}).first().click() }
	await run("load", {action: () => page.goto(projectURL(key)), until: () => item(key === "large" ? "src" : "data").waitFor({timeout: 180000})})
	// start from main, with no panel open
	if (!(await token().innerText()).match(/^Main/)) await checkout(/^Main$/)
	if (await page.getByLabel("Hide history").count()) await page.getByLabel("Hide history").click()
	const firstFile = key === "large" ? "README.md" : "analysis.py"
	await run("open-file", {action: () => item(firstFile).click(), until: () => page.locator(".cm-content").first().waitFor()})
	const folder = key === "large" ? "src" : "data"
	await run("expand-folder", {action: () => item(folder).locator(".document-list-folder__toggle").click(), until: () => item(folder).and(page.locator("[aria-expanded=true]")).waitFor()})
	await run("open-history", {action: () => page.getByLabel("Show history").click(), until: () => page.locator(".projects__history-sentence").nth(1).waitFor()})
	await run("history-entry-1", {action: () => page.locator(".projects__history-sentence").nth(1).click()})
	await run("history-entry-5", {action: () => page.locator(".projects__history-sentence").nth(5).click()})
	await run("history-back-to-now", {action: () => page.locator(".projects__history-item--in .projects__history-sentence").first().click()})
	await run("switch-draft", {action: () => checkout(DRAFT), until: () => page.locator(".projects__token", {hasText: exact(DRAFT)}).first().waitFor()})
	await run("switch-main", {action: () => checkout(/^Main$/), until: () => page.locator(".projects__token", {hasText: /^Main$/}).first().waitFor()})
	await run("switch-draft-again", {action: () => checkout(DRAFT), until: () => page.locator(".projects__token", {hasText: exact(DRAFT)}).first().waitFor()})
	await run("compare-with-main", {action: async () => { await token().click(); await menu("Compare with").click(); await page.waitForTimeout(200); await shot("compare-submenu"); await page.locator(".projects__menu-item--draft:visible", {hasText: /^Main$/}).first().click() }})
	rows.push({afterCompare: (await page.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n+/g, " | ")})
	await run("merge-preview-into-main", {action: async () => { await token().click(); await menu("Merge into").click(); await page.waitForTimeout(200); await shot("merge-submenu"); await page.locator(".projects__menu-item--draft:visible", {hasText: /^Main/}).first().click() }, until: () => page.waitForURL(/merge|overlay=/, {timeout: 120000})})
	rows.push({afterMerge: (await page.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n+/g, " | "), url: page.url()})
	writeFileSync(`results/smoke/${key}-steps.json`, JSON.stringify(rows, null, 1))
	return rows.map(r => r.step ? `${r.step.padEnd(26)} ${r.error ? "ERROR " + r.error : `visible ${r.visibleMs}ms settled ${r.settledMs}ms long ${r.longTasks}/${r.longTaskMs}ms task ${r.taskMs}ms finds ${r.finds} msgs ${r.msgOut} heap ${r.heapMB}MB dom ${r.domNodes}`}` : JSON.stringify(r)).join("\n")
}
