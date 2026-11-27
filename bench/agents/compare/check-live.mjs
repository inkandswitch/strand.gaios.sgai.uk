// Is the patched build live in the page? Prints the probe and how each module was served.
import {open, projectURL, waitForBoot} from "../../lib/session.mjs"
const {ctx, page} = await open({profile: "agents/compare/profile"})
const served = []
page.on("response", r => { if (/slim-(CV3|DcP9)|OverlayProvider/.test(r.url())) served.push(`${r.status()} sw=${r.fromServiceWorker()} ${r.url().slice(-40)}`) })
await page.goto(projectURL(process.env.PROJECT ?? "small"))
await waitForBoot(page)
await page.waitForTimeout(4000)
console.log(served.join("\n"))
console.log(await page.evaluate(async () => ({probe: Object.keys(globalThis.__probe ?? {}).length, am: Object.keys(globalThis.__probe ?? {}).filter(k => /^(am|ar)\./.test(k)), sw: (await navigator.serviceWorker.getRegistrations()).length, caches: await caches.keys(),
  text: (await (await fetch("/assets/slim-CV3zyB26.js")).text()).slice(0, 60)})))
await ctx.close()
