// What the frame offers: buttons, their labels, and the overlay picker's options.
export default async ({page, projectURL, waitForBoot}) => {
	await page.goto(projectURL("small"))
	await waitForBoot(page)
	await page.getByText("analysis.py").first().waitFor({timeout: 90000})
	const buttons = () => page.evaluate(() => [...document.querySelectorAll("button,[role=button],[role=tab],[role=treeitem],a")].map(b =>
		`${b.tagName.toLowerCase()} .${[...b.classList].join(".")} aria=${b.getAttribute("aria-label") ?? ""} title=${b.title ?? ""} text=${(b.innerText ?? "").trim().slice(0, 30)}`).slice(0, 80))
	const out = {before: await buttons()}
	await page.getByText("Main", {exact: true}).first().click()
	await page.waitForTimeout(800)
	await page.screenshot({path: "results/smoke/picker.png"})
	out.picker = (await page.evaluate(() => document.body.innerText)).slice(0, 1500).replace(/\n+/g, " | ")
	return out
}
