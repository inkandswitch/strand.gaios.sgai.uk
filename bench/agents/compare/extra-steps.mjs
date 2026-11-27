// Extra steps for probe-run.mjs --extra: open the project's root folder in a panel,
// so comparing shows the folder review of every changed member.
export default (page, f, url) => ({
	"open-root": {
		action: async () => { if (!(await page.locator(".projects__listing, .projects__review").count())) await page.locator(".document-list-item").first().click() },
		until: () => page.locator(".projects__listing, .projects__review").first().waitFor({timeout: 120000}),
	},
	"scroll-to-png": {
		action: () => page.evaluate(() => [...document.querySelectorAll(".projects__review-section")].find(s => /\.png$/.test(s.getAttribute("aria-label")))?.scrollIntoView()),
	},
	"scroll-to-notebook": {
		action: async () => {
			const found = await page.evaluate(() => { const s = [...document.querySelectorAll(".projects__review-section")].find(s => /2c_Evaluate.*\.ipynb$/.test(s.getAttribute("aria-label"))); s?.scrollIntoView(); return !!s })
			if (!found) throw new Error("notebook not in review")
		},
	},
	"scroll-review": {
		action: async () => { for (let i = 0; i < 10; i++) { await page.locator(".projects__review").evaluate(e => e.scrollBy(0, 900)); await page.waitForTimeout(300) } },
	},
})
