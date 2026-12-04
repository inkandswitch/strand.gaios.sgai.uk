import type {Overlay} from "./types.ts"

/**
 * The drafts picker's activity ribbons: one row per version on a shared time
 * axis, split into cells that get finer towards now, each cell darker the
 * more was done in that version then. A draft's ribbon starts in the cell it
 * was copied in, hanging off the one it was copied from.
 */

/** Main or a draft, and what was done in it. */
export type Line = {
	overlay: Overlay
	/** what it was copied from; main's is ignored */
	parent: Overlay
	/** when it was copied, in Unix seconds, if known */
	created?: number
	/** when each burst of its own changes ended, in Unix seconds */
	bursts: number[]
}

/** How dark a cell is: nothing done, then three steps. */
export type Level = 0 | 1 | 2 | 3

export type RibbonRow = {
	overlay: Overlay
	/** the row of what it was copied from; null for main */
	parentRow: number | null
	/** the cell it begins in */
	start: number
	/** one per cell, the oldest first; null before it existed */
	levels: (Level | null)[]
	/** nothing done in it for a long while */
	quiet: boolean
}

export type Ribbons = {
	cells: number
	/** how far back the axis goes, in seconds */
	age: number
	rows: RibbonRow[]
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// Where cells end, as ages. An old project is cut at the coarse ones; a
// younger one, with too few of those behind it, takes finer ones as well.
const COARSE = [DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY, 182 * DAY, 365 * DAY, 730 * DAY, 1825 * DAY]
const FINER = [
	[2 * DAY, 5 * DAY, 10 * DAY],
	[HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR],
	[5 * MINUTE, 15 * MINUTE, 30 * MINUTE],
]
const ENOUGH_EDGES = 6

// A draft nothing was done in for this long reads as left behind.
const QUIET_SECONDS = 30 * DAY

/** Where the cells of a project `age` seconds old end, as ages, the oldest first. */
export function edgesFor(age: number): number[] {
	let edges = COARSE.filter(edge => edge < age)
	for (const finer of FINER) {
		if (edges.length >= ENOUGH_EDGES) break
		edges = [...edges, ...finer.filter(edge => edge < age)]
	}
	return edges.sort((a, b) => b - a)
}

/** The cell something `age` seconds old is in: 0 is the oldest. */
export function cellOf(edges: number[], age: number): number {
	let cell = 0
	while (cell < edges.length && age <= edges[cell]) cell++
	return cell
}

/**
 * The rows, main first, each draft somewhere under the one it was copied
 * from, the latest copy first: so no copy's line down from its parent crosses
 * another's, or a ribbon it has nothing to do with.
 */
export function layoutRibbons(lines: Line[], now: number): Ribbons {
	const main = lines.find(line => line.overlay === null) ?? {overlay: null, parent: null, bursts: []}
	const drafts = lines.filter(line => line.overlay !== null)
	const known = new Set(drafts.map(line => line.overlay))
	const parentOf = (line: Line) => (known.has(line.parent) ? line.parent : null)

	let oldest = now
	for (const line of [main, ...drafts]) {
		if (line.created !== undefined) oldest = Math.min(oldest, line.created)
		for (const time of line.bursts) oldest = Math.min(oldest, time)
	}
	const age = Math.max(0, now - oldest)
	const edges = edgesFor(age)
	const cells = edges.length + 1
	const cell = (time: number) => cellOf(edges, Math.max(0, now - time))
	// How long each cell is, in days: an old cell holds months and a new one a
	// day, so what's in a long one counts for less, though not in proportion.
	const days = Array.from({length: cells}, (_, i) => {
		const from = i === 0 ? age : edges[i - 1]
		const to = i === cells - 1 ? 0 : edges[i]
		return Math.max(1, (from - to) / DAY)
	})

	const rows: RibbonRow[] = []
	const weights: number[][] = []
	const visit = (line: Line, parentRow: number | null) => {
		const floor = parentRow === null ? 0 : rows[parentRow].start
		const began = line.created ?? (line.bursts.length ? Math.min(...line.bursts) : now)
		const start = line.overlay === null ? 0 : Math.max(floor, cell(began))
		const counts = new Array<number>(cells).fill(0)
		for (const time of line.bursts) counts[Math.max(start, cell(time))]++
		const latest = Math.max(line.created ?? 0, ...line.bursts)
		const row = rows.length
		rows.push({
			overlay: line.overlay,
			parentRow,
			start,
			levels: [],
			quiet: line.overlay !== null && now - latest > QUIET_SECONDS,
		})
		weights.push(counts.map((count, i) => count / Math.sqrt(days[i])))
		const copies = drafts
			.filter(draft => parentOf(draft) === line.overlay)
			.sort((a, b) => (b.created ?? -Infinity) - (a.created ?? -Infinity))
		for (const copy of copies) visit(copy, row)
	}
	visit(main, null)

	const most = Math.max(0, ...weights.flat())
	rows.forEach((row, i) => {
		row.levels = weights[i].map((weight, at) => (at < row.start ? null : levelOf(weight, most)))
	})
	return {cells, age, rows}
}

function levelOf(weight: number, most: number): Level {
	if (weight <= 0 || most <= 0) return 0
	const share = weight / most
	return share > 0.6 ? 3 : share > 0.25 ? 2 : 1
}

/** How far back the axis goes, as short as it reads: "3h", "2w", "1y". */
export function ageLabel(age: number): string {
	const minutes = age / MINUTE
	if (minutes < 60) return `${Math.max(1, Math.round(minutes))}min`
	const hours = minutes / 60
	if (hours < 24) return `${Math.round(hours)}h`
	const days = hours / 24
	if (days < 14) return `${Math.round(days)}d`
	if (days < 60) return `${Math.round(days / 7)}w`
	const months = Math.round(days / 30.4)
	if (months < 12) return `${months}m`
	return `${Math.max(1, Math.round(days / 365))}y`
}
