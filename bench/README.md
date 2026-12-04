# bench

Performance benchmarks for strand: Playwright driving the installed Google
Chrome (`channel: "chrome"`, never Firefox) against a production build.

```sh
cd ..  && pnpm build && PORT=5199 pnpm exec vite preview   # the site, on 5199
cd bench && pnpm install --ignore-workspace
node run.mjs --project large --seq overlays --runs 5 --out results/x   # one workflow, measured
node run.mjs --project small --seq compare --runs 1 --cpu --out results/y  # plus CPU profiles of every thread
sh baseline.sh results/<date>                               # every workflow, both projects (~1h)
node lib/table.mjs results/<date>/results.jsonl             # median (max) table
node lib/summarize.mjs results/…/x.cpuprofile 30            # read a CPU profile
```

Workflows are named steps in `lib/workflows.mjs` (`SEQUENCES`: browse,
history, overlays, compare, review, merge). `smoke/` holds the first
probes; `agents/<name>/*.mjs` the root-cause agents' probes and proof
patches (their dist copies and outputs aren't committed). Findings:
[`docs/perf/report.md`](../docs/perf/report.md).

## Projects

| key | url | shape |
|---|---|---|
| `small` | `automerge:3rnLLbbBMR9Hapcn2V2Xb8Ammayh` | 19 members (4 folders), 24MB, one 22MB csv; 6 drafts, each cloning all 19 |
| `large` | `automerge:jmig8pEvASp1mmc7r4FBx1HLUgd` | 768 members (56 folders, 510 png, 21 ipynb), 71MB; 10 drafts cloning 202–756 members each |

## Protocol

Everyone measuring follows these, so numbers are comparable.

1. **Build, port, browser.** The production build (`pnpm build`, unminified
   with sourcemaps) served by `vite preview` on port 5199 (`PORT=5199`; the
   patchwork plugin ignores `--port`). Google Chrome through
   `lib/session.mjs`, 1440×900, headless.
2. **Profiles.** `.profiles/<name>` is a Chrome profile, so it has its own
   IndexedDB. `warm` has both projects fully synced; use it for everything
   but cold loads. Cold load: a fresh profile directory, deleted afterwards.
   Never run two Chromes on one profile at once.
3. **UI state persists in the profile and the url.** The open overlay, the
   comparison (`?overlay=…&compare=main`) and open panels survive a reload.
   Every script starts from the bare project url, then puts things back:
   Main checked out, comparison closed, history panel closed. Make every
   toggle idempotent (check `Show history` vs `Hide history`).
4. **One measurement = `lib/measure.mjs` `step()`.** It reports
   `visibleMs` (the step's `until` saw its UI), and `settledMs`: after
   that, no long task, no MessagePort traffic, and page task time under 10%
   of wall time, for a whole quiet window (500ms). Also long tasks,
   script/task/layout time, repo.find calls, messages, heap and DOM nodes.
5. **Repeat.** One warm-up, then 5 runs; report median and max. Always both
   projects: the ratio says whether a cost follows project size, draft
   size, or the one document.
6. **Timing runs go one at a time** on this machine. Profiling to find
   *where* time goes can run alongside; numbers quoted in the report can't.
7. **Profile every thread.** Work happens in the page, the automerge
   SharedWorker (`automerge-protocol-handler-worker.js`) and the service
   worker. Launch with `BENCH_DEBUG_PORT=9333` and use `lib/threads.mjs`
   (raw CDP per target). So far the page does nearly all of it: Automerge
   wasm and automerge-repo, in the tab.
8. **Reading profiles.** `lib/summarize.mjs` gives self time, inclusive time
   and time by source file. Wasm frames carry Rust names. JS frames map to
   source through `dist/assets/*.js.map` (automerge-repo is `slim-*.js`);
   our packages are under `packages/static-dist/packages/*`.
9. **Side effects.** Read-only on the projects, except merge previews (which
   write an unlisted merge document; fine). Never accept or publish a
   merge, never edit, never create drafts.
10. **Results.** `results/<date>-<what>/`: the steps' JSON, CPU profiles,
    screenshots, and the commit (`git rev-parse HEAD`).

## Selectors

| what | selector |
|---|---|
| tree row | `.document-list-item[aria-label="<name>"]` (`data-doc-url`, `aria-expanded`) |
| expand a folder | the row's `.document-list-folder__toggle` (clicking the row opens the folder) |
| overlay picker | `.projects__token` (first); checkout items are `.projects__menu-item:not(.projects__menu-item--draft)`, text `"<name>copied from Main"` |
| compare / merge | picker → `Compare with` / `Merge into` → `.projects__menu-item--draft:visible` (Main reads `"Maincopied from"`) |
| history | `Show history` / `Hide history` button; sentences `.projects__history-sentence` (picking one compares before and after it; the picked one is under `.projects__history-item--in`, and picking it again goes back to now). Since the history redesign these steps compare, so they aren't comparable with earlier results |
| editor | `.cm-content` |
