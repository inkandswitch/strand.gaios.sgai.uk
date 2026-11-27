// node smoke/run.mjs <steps.mjs> [profile] — runs steps(page, ctx, lib) and prints its result.
import * as lib from "../lib/session.mjs"
import {resolve} from "node:path"
const [,, steps, profile] = process.argv
const {ctx, page, logs} = await lib.open({profile})
try {
	const mod = await import(resolve(steps))
	const result = await mod.default({page, ctx, logs, ...lib})
	if (result !== undefined) console.log(typeof result === "string" ? result : JSON.stringify(result, null, 1))
} catch (e) { console.log("ERROR", e.message) ; console.log(logs.filter(l => /error|warn/i.test(l)).slice(-20).join("\n")) }
finally { await ctx.close() }
