# Root-cause agents: how to work

Read `README.md` here first (protocol, projects, selectors). This adds what
an agent confirming a hypothesis needs.

## Your workspace

You get a name (`merge`, `overlays`, `compare`) and a port (5201, 5202, 5203).

- `bench/agents/<name>/dist` is your own copy of the production build. Serve it:
  `cd /home/paul/repos/strand.gaios.sgai.uk-2 && PORT=<port> pnpm exec vite preview --outDir bench/agents/<name>/dist`
  (run in the background; it must stay up).
- `BENCH_BASE=http://localhost:<port>` for every script (session.mjs and
  threads.mjs read it). Your Chrome profile: `bench/agents/<name>/profile`.
  Your scripts and results: `bench/agents/<name>/`.
- Your origin is new, so its IndexedDB starts empty. Prime it once: load
  the project and walk every member (`smoke/census.mjs` does that:
  `PROJECT=large BENCH_BASE=… node smoke/run.mjs smoke/census.mjs bench/agents/<name>/profile`).
  For a draft, also check it out once, and wait until it settles.
- Use `run.mjs` (`--profile`, `--out`, `--steps`, `--cpu`) and
  `lib/workflows.mjs` for the standard steps; write your own scripts
  next to them for anything else, on the pattern of `smoke/*.mjs`.

## Instrumenting

The build is unminified, so instrument it by editing your copy of
`dist` directly: `dist/assets/*.js` (automerge-repo is `slim-CV3zyB26.js`,
Automerge JS `slim-DcP9xRbA.js`) and our packages under
`dist/packages/<pkg>/…`. Use the `.map` files or grep for function names to
find code. Add counters and timers on a global, e.g.
`(globalThis.__probe ??= {}).conflictsOf = (…|0) + 1`, and read them with
`page.evaluate`. Never edit anything outside `bench/agents/<name>/`:
not `packages/`, not the other agents' copies, not `/dist`.

**The service worker caches `/assets/*` and packages as immutable.** After
editing a file, clear it before measuring: in the page,
`for (const k of await caches.keys()) await caches.delete(k)`, then
`navigator.serviceWorker.getRegistrations()` → `unregister()`, then reload
twice. Always check your probe is live (`window.__probe` exists) before
trusting a zero.

## Limits

- **Memory is tight** (about 9GB free; Chrome on a large merge preview takes
  3GB+). One Chrome at a time. Every script runs under
  `timeout -s KILL <s>`, and you kill your Chrome afterwards:
  `pkill -9 -f -- "--user-data-dir=.*agents/<name>/profile"`.
- **The large project's merge preview freezes the tab** for 14+ minutes.
  Never let it run more than 90s; a frozen tab doesn't answer
  `page.evaluate`, so read counters from a probe that `console.log`s them
  every few seconds (console messages still arrive), or use
  `Debugger.pause` sampling (`smoke/s9-merge-stacks.mjs`).
- **Timings are not comparable**: other agents share the CPU. Report counts
  (calls, documents, messages), and proportions of CPU profiles. Quote ms
  only as "≈" and only within one run. Clean timings are taken later.
- Read-only on the projects: no edits, no new drafts, never accept or
  publish a merge. Merge previews are fine. No git commits.

## What to hand back

For each hypothesis you were given, plus any you find:

- **Verdict**: confirmed, refuted, or partly, with the evidence: counts
  before/after, profile shares, the probe output.
- **Root cause**: the code path, as `file:line` in the source
  (`/home/paul/repos/strand.gaios.sgai.uk-2/packages/…` or the
  automerge-repo source under `node_modules/.pnpm/@chee+automerge-repo@2.6.0-rabbit.1/node_modules/@chee/automerge-repo/src/`).
- **Impact**: what share of the step's cost it explains, and how it scales
  (members, clones, subscribers, views, history length).
- **Fix options**: one to three, each with effort (S: hours, M: a day or
  two, L: more), risk, and where the change goes (our packages, the
  automerge-repo fork, Automerge). If you can, prove one with a patch in your
  copy of dist and show the counts drop; say clearly it's a dist patch.
- The scripts you used, by path, so the measurement can be rerun.

Keep it under ~1200 words.
