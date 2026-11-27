// Drop the service worker, its caches and the HTTP cache for our origin, so a patched dist is live.
import {open, projectURL} from "../../lib/session.mjs"
const {ctx, page} = await open({profile: "agents/compare/profile"})
await page.goto(projectURL("small"))
const c = await ctx.newCDPSession(page)
await c.send("Network.enable"); await c.send("Network.clearBrowserCache")
await c.send("Storage.clearDataForOrigin", {origin: new URL(page.url()).origin, storageTypes: "cache_storage,service_workers"})
await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister() })
await page.goto("about:blank")
await ctx.close()
