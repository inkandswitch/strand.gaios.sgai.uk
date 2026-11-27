// Open strand in Google Chrome (Playwright) with a named, persistent profile.
import {chromium} from "playwright-core"
import {mkdirSync} from "node:fs"

export const BASE = process.env.BENCH_BASE ?? "http://localhost:5199"
export const PROJECTS = {
	small: "automerge:3rnLLbbBMR9Hapcn2V2Xb8Ammayh",
	large: "automerge:jmig8pEvASp1mmc7r4FBx1HLUgd",
}
export const projectURL = key => `${BASE}/#pushwork/${PROJECTS[key] ?? key}`

export async function open({profile = ".profiles/warm", headless = true} = {}) {
	mkdirSync(profile, {recursive: true})
	const ctx = await chromium.launchPersistentContext(profile, {
		channel: "chrome", headless, args: process.env.BENCH_DEBUG_PORT ? [`--remote-debugging-port=${process.env.BENCH_DEBUG_PORT}`] : [], viewport: {width: 1440, height: 900},
	})
	const page = ctx.pages()[0] ?? (await ctx.newPage())
	const logs = []
	page.on("console", m => logs.push(`[${m.type()}] ${m.text()}`.slice(0, 400)))
	page.on("pageerror", e => logs.push(`[pageerror] ${e.message}`))
	return {ctx, page, logs}
}

export async function waitForBoot(page, timeout = 60000) {
	await page.waitForFunction(() => window.repo && window.patchwork, null, {timeout})
}
