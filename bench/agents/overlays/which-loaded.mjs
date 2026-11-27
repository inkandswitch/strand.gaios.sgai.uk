// Which documents a history click loads, and whose they are.
//   BENCH_BASE=http://localhost:5202 PROJECT=large node smoke/run.mjs agents/overlays/which-loaded.mjs agents/overlays/profile
import {FIXTURES, reset, ui} from "../../lib/workflows.mjs"
const key = process.env.PROJECT ?? "large"
const ENTRY = +(process.env.ENTRY ?? 5)
export default async ({page, projectURL, PROJECTS, waitForBoot}) => {
	const url = projectURL(key)
	await reset(page, url, {root: FIXTURES[key].folder})
	await waitForBoot(page)
	await page.waitForTimeout(5000)
	if (process.env.OPEN_FILE) { await ui(page).item(FIXTURES[key].file).click(); await page.locator(".cm-content").first().waitFor({timeout: 60000}) }
	await page.getByLabel("Show history").click()
	const row = n => page.locator(".projects__history-row").nth(n)
	await row(1).waitFor({timeout: 60000})
	const texts = await page.locator(".projects__history-row").allInnerTexts()
	await row(1).click()
	await page.waitForTimeout(8000)
	const before = await page.evaluate(() => Object.entries(window.repo.handles).filter(([, h]) => h.isReady()).map(([id]) => id))
	await row(ENTRY).click()
	await page.waitForTimeout(12000)
	const result = await page.evaluate(async ({before, root}) => {
		const was = new Set(before)
		const fresh = Object.entries(window.repo.handles).filter(([id, h]) => h.isReady() && !was.has(id)).map(([id]) => id)
		const rootDoc = (await window.repo.find(root)).doc()
		const ws = (await window.repo.find(rootDoc["@patchwork"].workspaceUrl)).doc()
		const owner = new Map()
		for (const d of [...(ws.drafts ?? []), ...(ws.merges ?? [])]) {
			const doc = (await window.repo.find(d)).doc()
			for (const [m, e] of Object.entries(doc.clones ?? {})) if (e.cloneUrl) owner.set(e.cloneUrl.replace("automerge:", ""), `${doc.name ?? "merge"}`)
		}
		const beforeBy = {}
		for (const id of before) { const o = owner.get(id) ?? "not a clone"; beforeBy[o] = (beforeBy[o] ?? 0) + 1 }
		const by = {}
		for (const id of fresh) { const o = owner.get(id) ?? "not a clone"; by[o] = (by[o] ?? 0) + 1 }
		return {before: before.length, beforeBy, fresh: fresh.length, by, at: location.href.slice(-80)}
	}, {before, root: PROJECTS[key]})
	return {rows: texts.slice(0, 8).map(t => t.replace(/\s+/g, " ").slice(0, 80)), ...result}
}
