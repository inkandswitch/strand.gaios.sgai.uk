export default async ({page, ctx, projectURL, waitForBoot}) => {
	await page.goto(projectURL("small"))
	await waitForBoot(page)
	await page.waitForTimeout(3000)
	const targets = await (await fetch("http://127.0.0.1:9333/json/list")).json()
	return {
		targets: targets.map(t => `${t.type} ${t.url.slice(0, 100)}`),
		sw: ctx.serviceWorkers().map(w => w.url()),
		workers: page.workers().map(w => w.url()),
		swInfo: await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.active?.scriptURL)),
	}
}
