const shot = (page, n) => page.screenshot({path: `results/smoke/ctl-${n}.png`})
const classes = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).slice(0, 25).map(e => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} aria=${e.getAttribute("aria-label") ?? ""} | ${(e.innerText ?? "").replace(/\n/g, " ").slice(0, 60)}`), sel)
export default async ({page, projectURL, waitForBoot}) => {
	const out = {}
	await page.goto(projectURL("small"))
	await waitForBoot(page)
	const item = name => page.locator(`.document-list-item[aria-label="${name}"]`).first()
	await item("analysis.py").waitFor({timeout: 60000})
	out.treeRowParts = await page.evaluate(() => { const e = document.querySelector('.document-list-item[aria-label="data"]'); return e.outerHTML.slice(0, 900) })
	// history
	await item("analysis.py").click()
	if (await page.getByLabel("Show history").count()) await page.getByLabel("Show history").click()
	await page.waitForTimeout(1500); await shot(page, "history")
	out.history = await classes(page, "[class*=history] button, [class*=history] li, [class*=history] [role]")
	// compare
	await page.locator(".projects__token").first().click()
	await page.locator(".projects__menu-item", {hasText: "Compare with"}).first().click()
	await page.waitForTimeout(500); await shot(page, "compare-menu")
	out.afterCompareClick = await classes(page, ".projects__menu-item, [role=menuitem]")
	return out
}
