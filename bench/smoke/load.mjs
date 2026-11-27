import {chromium} from "playwright-core"
const [,, url, profile = ".profiles/smoke", out = "results/smoke"] = process.argv
import {mkdirSync} from "node:fs"
mkdirSync(out, {recursive: true})
const ctx = await chromium.launchPersistentContext(profile, {
	channel: "chrome", headless: true, viewport: {width: 1440, height: 900},
})
const page = ctx.pages()[0] ?? await ctx.newPage()
const logs = []
page.on("console", m => logs.push(`[${m.type()}] ${m.text()}`.slice(0, 300)))
page.on("pageerror", e => logs.push(`[pageerror] ${e.message}`))
const t0 = Date.now()
await page.goto(url)
await page.waitForFunction(() => window.repo, null, {timeout: 60000})
console.log("repo ready", Date.now() - t0, "ms")
await page.waitForFunction(() => window.patchwork, null, {timeout: 60000}).catch(() => console.log("no window.patchwork"))
console.log("patchwork ready", Date.now() - t0, "ms")
for (const s of [5, 15]) {
	await page.waitForTimeout(s === 5 ? 5000 : 10000)
	await page.screenshot({path: `${out}/t${s}.png`})
	console.log(`t+${s}s text:`, (await page.evaluate(() => document.body.innerText)).slice(0, 600).replace(/\n+/g, " | "))
}
console.log("globals:", await page.evaluate(() => Object.keys(window).filter(k => /repo|patch|automerge|gaios|hive|__/i.test(k))))
console.log("logs:\n" + logs.slice(0, 60).join("\n"))
await ctx.close()
