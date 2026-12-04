import type {AutomergeUrl} from "@automerge/automerge-repo/slim"
import {describe, expect, it} from "vitest"
import {ageLabel, cellOf, edgesFor, layoutRibbons, type Line} from "./ribbons.ts"

const DAY = 86_400
const NOW = 2_000_000_000
const ago = (days: number) => NOW - days * DAY
const url = (name: string) => `automerge:${name}` as AutomergeUrl

describe("edgesFor", () => {
	it("cuts a year-old project at the coarse ages", () => {
		expect(edgesFor(365 * DAY).map(edge => edge / DAY)).toEqual([182, 91, 30, 14, 7, 3, 1])
	})

	it("cuts a two-week-old project finer", () => {
		expect(edgesFor(14 * DAY).map(edge => edge / DAY)).toEqual([10, 7, 5, 3, 2, 1])
	})

	it("goes down to hours and minutes for one made today", () => {
		const edges = edgesFor(2 * 3600)
		expect(edges).toEqual([3600, 1800, 900, 300])
	})

	it("has no edges for one made just now", () => {
		expect(edgesFor(30)).toEqual([])
	})
})

describe("cellOf", () => {
	it("puts the oldest in the first cell and now in the last", () => {
		const edges = edgesFor(365 * DAY)
		expect(cellOf(edges, 300 * DAY)).toBe(0)
		expect(cellOf(edges, 5 * DAY)).toBe(5)
		expect(cellOf(edges, 0)).toBe(7)
	})
})

describe("layoutRibbons", () => {
	const lines: Line[] = [
		{overlay: null, parent: null, bursts: [ago(360), ago(100), ago(20), ago(8)]},
		{overlay: url("v1-paper"), parent: null, created: ago(350), bursts: [ago(340)]},
		{overlay: url("old-data"), parent: null, created: ago(80), bursts: [ago(75), ago(70)]},
		{overlay: url("lr-sched"), parent: url("warmup"), created: ago(2), bursts: [ago(0.2)]},
		{overlay: url("warmup"), parent: null, created: ago(6), bursts: [ago(5), ago(2), ago(0.5)]},
	]
	const ribbons = layoutRibbons(lines, NOW)
	const names = ribbons.rows.map(row => row.overlay?.replace("automerge:", "") ?? "main")

	it("lists each draft under its parent, the latest copy first", () => {
		expect(names).toEqual(["main", "warmup", "lr-sched", "old-data", "v1-paper"])
		expect(ribbons.rows.map(row => row.parentRow)).toEqual([null, 0, 1, 0, 0])
	})

	it("starts each copy no earlier than the rows above it", () => {
		const starts = ribbons.rows.map(row => row.start)
		expect(starts[0]).toBe(0)
		// each parent's copies start further left the further down they are
		expect(starts[1]).toBeGreaterThan(starts[3])
		expect(starts[3]).toBeGreaterThan(starts[4])
		expect(starts[2]).toBeGreaterThanOrEqual(starts[1])
	})

	it("leaves a ribbon empty before its draft was copied", () => {
		const warmup = ribbons.rows[1]
		expect(warmup.levels.slice(0, warmup.start).every(level => level === null)).toBe(true)
		expect(warmup.levels.slice(warmup.start).every(level => level !== null)).toBe(true)
		expect(warmup.levels).toHaveLength(ribbons.cells)
	})

	it("is dark where something was done and faint where nothing was", () => {
		const main = ribbons.rows[0]
		expect(main.levels[0]).toBeGreaterThan(0)
		expect(main.levels[ribbons.cells - 1]).toBe(0)
		expect(ribbons.rows[1].levels[ribbons.cells - 1]).toBeGreaterThan(0)
	})

	it("calls a draft quiet once nothing's been done in it for a month", () => {
		expect(ribbons.rows.map(row => row.quiet)).toEqual([false, false, false, true, true])
	})

	it("starts a copy made before its parent, by its clock, where its parent starts", () => {
		const skewed = layoutRibbons(
			[
				{overlay: null, parent: null, bursts: [ago(30)]},
				{overlay: url("a"), parent: null, created: ago(5), bursts: []},
				{overlay: url("b"), parent: url("a"), created: ago(9), bursts: []},
			],
			NOW
		)
		expect(skewed.rows[2].start).toBe(skewed.rows[1].start)
	})

	it("draws main alone when there are no drafts", () => {
		const alone = layoutRibbons([{overlay: null, parent: null, bursts: []}], NOW)
		expect(alone.rows).toHaveLength(1)
		expect(alone.cells).toBe(1)
		expect(alone.rows[0].levels).toEqual([0])
	})
})

describe("ageLabel", () => {
	it("is as short as it reads", () => {
		expect(ageLabel(20 * 60)).toBe("20min")
		expect(ageLabel(5 * 3600)).toBe("5h")
		expect(ageLabel(9 * DAY)).toBe("9d")
		expect(ageLabel(21 * DAY)).toBe("3w")
		expect(ageLabel(183 * DAY)).toBe("6m")
		expect(ageLabel(365 * DAY)).toBe("1y")
	})
})
