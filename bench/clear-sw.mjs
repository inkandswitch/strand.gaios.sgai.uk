// Forget the service worker and its caches in a profile, so the next load
// takes the build being served now. The service worker caches assets and
// packages as immutable, and package files keep their names across builds.
//   node clear-sw.mjs [profile]
import {open, BASE} from "./lib/session.mjs"

const {ctx, page} = await open({profile: process.argv[2] ?? ".profiles/warm"})
await page.goto(BASE, {waitUntil: "domcontentloaded"})
const cleared = await page.evaluate(async () => {
	const keys = await caches.keys()
	for (const key of keys) await caches.delete(key)
	const registrations = await navigator.serviceWorker.getRegistrations()
	for (const registration of registrations) await registration.unregister()
	return {caches: keys.length, workers: registrations.length}
})
console.log("cleared", JSON.stringify(cleared))
await ctx.close()
