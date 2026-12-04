// The workflows we benchmark, as named steps over a page. Each step is
// {action, until}; see measure.mjs step(). Everything here is read-only on the
// projects except mergePreview, which writes an unlisted merge document.

export const FIXTURES = {
	small: {folder: "data", file: "analysis.py", bigFile: "ed_visits.csv", bigFileFolder: "data", draft: "explore/winter-example-day", draft2: "explore/wider-grid"},
	large: {folder: "src", file: "README.md", bigFile: "2c_Evaluate_patient_snapshot_models.ipynb", bigFileFolder: "notebooks", draft: "evaluate-script", draft2: "api-example"},
}

const escape = s => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
/** A picker item's text is "<name>copied from Main"; match the name exactly. */
export const exact = name => (typeof name === "string" ? new RegExp(`^${escape(name)}(copied|$)`) : name)

export function ui(page) {
	const item = name => page.locator(`.document-list-item[aria-label="${name}"]`).first()
	const token = () => page.locator(".projects__token").first()
	const visibleItem = text => page.locator(".projects__menu-item:visible", {hasText: text}).first()
	const pickOverlay = async name => {
		await token().click()
		await page.locator(".projects__menu-item:not(.projects__menu-item--draft):visible", {hasText: exact(name)}).first().click()
	}
	const submenu = async (which, name) => {
		await token().click()
		await visibleItem(which).click()
		await page.locator(".projects__menu-item--draft:visible", {hasText: exact(name)}).first().click()
	}
	const checkedOut = name => page.locator(".projects__token", {hasText: exact(name)}).first()
	return {item, token, pickOverlay, submenu, checkedOut}
}

/** Bare project url, Main checked out, no comparison, history closed. */
export async function reset(page, url, {timeout = 180000, root} = {}) {
	const u = ui(page)
	await page.goto(url)
	await u.item(root).waitFor({timeout})
	if (!/^Main/.test(await u.token().innerText())) {
		await u.pickOverlay("Main")
		await u.checkedOut("Main").waitFor({timeout})
	}
	if (await page.getByLabel("Hide history").count()) await page.getByLabel("Hide history").click()
}

/** Named steps. `f` is the project's FIXTURES entry. */
export function steps(page, f, url) {
	const u = ui(page)
	const editor = () => page.locator(".cm-content").first().waitFor({timeout: 120000})
	// A sentence picked compares the version before it with after it; picked
	// again, it goes back to now.
	const history = n => page.locator(".projects__history-sentence").nth(n)
	const expand = name => ({
		action: async () => { if ((await u.item(name).getAttribute("aria-expanded")) !== "true") await u.item(name).locator(".document-list-folder__toggle").click() },
		until: () => page.locator(`.document-list-item[aria-label="${name}"][aria-expanded=true]`).waitFor(),
	})
	return {
		"load": {action: () => page.goto(url), until: () => u.item(f.folder).waitFor({timeout: 180000})},
		"open-root": {
			action: async () => { if (!(await page.locator(".projects__listing, .projects__review").count())) await page.locator(".document-list-item").first().click() },
			until: () => page.locator(".projects__listing, .projects__review").first().waitFor({timeout: 120000}),
		},
		"scroll-review": {
			action: async () => { for (let i = 0; i < 10; i++) { await page.locator(".projects__review").evaluate(e => e.scrollBy(0, 900)); await page.waitForTimeout(300) } },
		},
		"open-file": {action: () => u.item(f.file).click(), until: editor},
		"expand-folder": expand(f.folder),
		"expand-big-folder": expand(f.bigFileFolder),
		"open-big-file": {action: () => u.item(f.bigFile).click()},
		"reopen-file": {action: () => u.item(f.file).click(), until: editor},
		"open-history": {action: () => page.getByLabel("Show history").click(), until: () => history(1).waitFor({timeout: 120000})},
		"history-entry-1": {action: () => history(1).click()},
		"history-entry-5": {action: () => history(5).click()},
		"history-now": {action: () => page.locator(".projects__history-item--in .projects__history-sentence").first().click()},
		"close-history": {action: () => page.getByLabel("Hide history").click()},
		"switch-draft": {action: () => u.pickOverlay(f.draft), until: () => u.checkedOut(f.draft).waitFor({timeout: 120000})},
		"switch-main": {action: () => u.pickOverlay("Main"), until: () => u.checkedOut("Main").waitFor({timeout: 120000})},
		"switch-draft-again": {action: () => u.pickOverlay(f.draft), until: () => u.checkedOut(f.draft).waitFor({timeout: 120000})},
		"switch-draft2": {action: () => u.pickOverlay(f.draft2), until: () => u.checkedOut(f.draft2).waitFor({timeout: 120000})},
		"compare-with-main": {action: () => u.submenu("Compare with", "Main"), until: () => page.waitForURL(/compare=/, {timeout: 120000})},
		"merge-preview": {action: () => u.submenu("Merge into", "Main"), until: () => page.waitForURL(url => url.href !== page.url(), {timeout: 5000}).catch(() => {})},
	}
}

/** The sequences we run. */
export const SEQUENCES = {
	browse: ["load", "open-file", "expand-folder", "expand-big-folder", "open-big-file", "reopen-file"],
	history: ["load", "open-file", "open-history", "history-entry-1", "history-entry-5", "history-now", "close-history"],
	overlays: ["load", "switch-draft", "switch-main", "switch-draft-again", "switch-draft2", "switch-main"],
	compare: ["load", "open-root", "switch-draft", "compare-with-main"],
	review: ["load", "open-root", "switch-draft", "compare-with-main", "scroll-review"],
	merge: ["load", "switch-draft", "merge-preview"],
}
