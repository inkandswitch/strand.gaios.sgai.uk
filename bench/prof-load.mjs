// CPU-profile the page's main thread while it opens a project.
//   node prof-load.mjs <small|large> <out.cpuprofile>
import {writeFileSync} from "node:fs"
import {open, projectURL, BASE} from "./lib/session.mjs"
import {FIXTURES} from "./lib/workflows.mjs"
import {summarize} from "./lib/summarize.mjs"

const [, , project = "small", out = "results/load.cpuprofile"] = process.argv
const {ctx, page} = await open()
await page.goto(BASE, {waitUntil: "domcontentloaded"})
await page.waitForTimeout(2000)
const cdp = await page.context().newCDPSession(page)
await cdp.send("Profiler.enable")
await cdp.send("Profiler.setSamplingInterval", {interval: 500})
await cdp.send("Profiler.start")
const t0 = Date.now()
await page.goto(projectURL(project))
await page.locator(`.document-list-item[aria-label="${FIXTURES[project].folder}"]`).first().waitFor({timeout: 180000})
console.log("visible", Date.now() - t0, "ms")
await page.waitForTimeout(1500)
const {profile} = await cdp.send("Profiler.stop")
writeFileSync(out, JSON.stringify(profile))
const s = summarize(profile, 30)
console.log(`busy ${s.busyMs}ms\n-- self --\n${s.self.join("\n")}\n-- total --\n${s.total.slice(0, 45).join("\n")}\n-- by source --\n${s.bySource.join("\n")}`)
await ctx.close()
