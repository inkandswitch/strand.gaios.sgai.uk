import {isValidAutomergeUrl, type AutomergeUrl, type Repo} from "@automerge/automerge-repo/slim"
import {request, subscribe, type Selector} from "@inkandswitch/patchwork-providers"
import {createEffect, createMemo, createSignal, For, onCleanup, Show, type Accessor} from "solid-js"
import {folderLinks} from "./folders.ts"
import {documentOf} from "./members.ts"
import {
	historyShown,
	overlayName,
	type At,
	type Comparison,
	type HistoryEntry,
	type Member,
	type Overlay,
	type OverlaysState,
} from "./types.ts"

// A burst still going: its last change is more recent than this, so it's
// the working copy rather than an entry of its own yet.
const OPEN_ENTRY_SECONDS = 10 * 60

const ROW = 34
const LANE_X = [12, 26] as const
const TEXT_X = 40

/** `overlay`'s history, the newest entry first, while it's asked for. */
export function useHistory(
	element: Accessor<HTMLElement | undefined>,
	overlay: Accessor<Overlay | undefined>
): Accessor<HistoryEntry[] | undefined> {
	const [entries, setEntries] = createSignal<HistoryEntry[]>()
	// Asked again only when it's another overlay, not whenever what names it
	// is worked out again: asking empties the list until the answer's back.
	const where = createMemo(element)
	const asked = createMemo(overlay)
	createEffect(() => {
		const at = where()
		const which = asked()
		setEntries(undefined)
		if (!at || which === undefined) return
		onCleanup(
			subscribe<HistoryEntry[]>(at, {type: "overlay:history", overlay: which} as Selector, value =>
				setEntries(value)
			)
		)
	})
	return entries
}

/** What each member of the root is called in its folder, by its url. */
export type MemberNames = Accessor<Map<AutomergeUrl, string>>

/**
 * The names of `overlay`'s members, from the folders they're in (a folder's
 * with a slash after it), kept current as they're renamed or added.
 */
export function useMemberNames(
	element: Accessor<HTMLElement | undefined>,
	repo: Repo,
	overlay: Accessor<Overlay | undefined>
): MemberNames {
	const [folders, setFolders] = createSignal<AutomergeUrl[]>([], {
		equals: (a, b) => a.length === b.length && a.every((url, i) => url === b[i]),
	})
	createEffect(() => {
		const at = element()
		const which = overlay()
		if (!at || which === undefined) return
		const selector = {type: "overlay:members", overlay: which} as Selector
		onCleanup(
			subscribe<Member[]>(at, selector, members => {
				const parents = new Set<AutomergeUrl>()
				for (const member of members ?? []) if (member.parent) parents.add(member.parent)
				setFolders([...parents].sort())
			})
		)
	})
	const [names, setNames] = createSignal(new Map<AutomergeUrl, string>())
	createEffect(() => {
		const urls = folders()
		const byFolder = new Map<AutomergeUrl, Map<AutomergeUrl, string>>()
		const stops: (() => void)[] = []
		let live = true
		const publish = () => {
			const out = new Map<AutomergeUrl, string>()
			for (const each of byFolder.values()) for (const [url, name] of each) out.set(url, name)
			setNames(out)
		}
		for (const url of urls) {
			repo.find(url).then(
				handle => {
					if (!live) return
					const update = () => {
						const links = folderLinks(handle.doc())
						byFolder.set(
							url,
							new Map(links.map(link => [link.url, link.type === "folder" ? `${link.name}/` : link.name]))
						)
						publish()
					}
					update()
					handle.on("change", update)
					stops.push(() => handle.off("change", update))
				},
				() => {}
			)
		}
		onCleanup(() => {
			live = false
			for (const stop of stops) stop()
		})
	})
	return names
}

/** Seconds since the epoch, ticking every half minute, for "how long ago". */
export function useNow(): Accessor<number> {
	const [now, setNow] = createSignal(Date.now() / 1000)
	const timer = setInterval(() => setNow(Date.now() / 1000), 30_000)
	onCleanup(() => clearInterval(timer))
	return now
}

/** How long ago `time` (Unix seconds) was, in words. */
export function ago(time: number, now: number): string {
	const seconds = Math.max(0, now - time)
	if (seconds < 60) return "Just now"
	const minutes = Math.floor(seconds / 60)
	if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`
	const hours = Math.floor(minutes / 60)
	if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`
	const days = Math.floor(hours / 24)
	if (days < 30) return days === 1 ? "Yesterday" : `${days} days ago`
	const months = Math.floor(days / 30)
	if (months < 12) return months === 1 ? "1 month ago" : `${months} months ago`
	const years = Math.floor(days / 365)
	return years <= 1 ? "1 year ago" : `${years} years ago`
}

/** How long ago `time` was, as short as it goes: "5m", "2h", "3d". */
export function short(time: number, now: number): string {
	const minutes = Math.floor(Math.max(0, now - time) / 60)
	if (minutes < 1) return "now"
	if (minutes < 60) return `${minutes}m`
	const hours = Math.floor(minutes / 60)
	if (hours < 24) return `${hours}h`
	const days = Math.floor(hours / 24)
	if (days < 30) return `${days}d`
	const months = Math.floor(days / 30)
	if (months < 12) return `${months}mo`
	return `${Math.max(1, Math.floor(days / 365))}y`
}

/** Whether `entries`' newest is still going, and so the working copy. */
export function openEntry(entries: HistoryEntry[] | undefined, now: number): HistoryEntry | undefined {
	const newest = entries?.[0]
	return newest && now - newest.time < OPEN_ENTRY_SECONDS ? newest : undefined
}

/**
 * What an entry is called: the documents it changed (folders only when it
 * changed nothing else), or, failing those, how long ago it was.
 */
export function entryTitle(entry: HistoryEntry, names: Map<AutomergeUrl, string>, now: number): string {
	const all = entry.members.map(url => names.get(url)).filter((name): name is string => !!name)
	const documents = all.filter(name => !name.endsWith("/"))
	const shown = documents.length > 0 ? documents : all
	if (shown.length === 0) return ago(entry.time, now)
	return shown.length <= 2 ? shown.join(", ") : `${shown.slice(0, 2).join(", ")} +${shown.length - 2}`
}

/** What a point in history is called: its entry's title, or the working copy. */
export function pointName(
	entries: HistoryEntry[] | undefined,
	at: At,
	names: Map<AutomergeUrl, string>,
	now: number
): string {
	if (at === null) return "Now"
	const entry = entries?.find(each => each.id === at)
	return entry ? entryTitle(entry, names, now) : "Earlier"
}

// ------------------------------------------------------------------ people

/** Who's behind an actor of the history: a contact's name and colour. */
/** `name` is unset for someone anonymous or unknown. */
type Person = {name?: string; color?: string}

type ContactDoc = {type?: "anonymous" | "registered"; name?: string; color?: string}

/**
 * Who each of an entry's actors is: a contact (a url) read from its document,
 * kept current; anything else (a bare Automerge actor) is someone unknown.
 */
function usePeople(repo: Repo): (who: string) => Person {
	const [people, setPeople] = createSignal(new Map<string, Person>())
	const asked = new Set<string>()
	const stops: (() => void)[] = []
	let live = true
	onCleanup(() => {
		live = false
		for (const stop of stops) stop()
	})
	const load = (url: AutomergeUrl) => {
		repo.find<ContactDoc>(url).then(
			handle => {
				if (!live) return
				const update = () => {
					const doc = handle.doc()
					const name = doc?.type === "registered" && doc.name ? doc.name : undefined
					setPeople(old => new Map(old).set(url, {name, color: doc?.color}))
				}
				update()
				handle.on("change", update)
				stops.push(() => handle.off("change", update))
			},
			() => {}
		)
	}
	return who => {
		if (!asked.has(who)) {
			asked.add(who)
			if (isValidAutomergeUrl(who)) queueMicrotask(() => load(who))
		}
		return people().get(who) ?? {}
	}
}

// A colour for someone without one of their own, the same every time.
const FALLBACK_COLORS = ["#b8860b", "#1f9d76", "#c2378a", "#d0612d", "#5b7c99", "#7a8b2c"]
function colorOf(who: string, person: Person): string {
	if (person.color) return person.color
	let hash = 0
	for (const char of who) hash = (hash * 31 + char.charCodeAt(0)) | 0
	return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length]
}

function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean)
	if (parts.length === 0) return "?"
	return parts.length === 1 ? parts[0][0].toUpperCase() : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function listed(words: string[]): string {
	if (words.length <= 1) return words[0] ?? ""
	return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
}

/** "Paul and Chee", "Paul and 2 others", "Someone", "3 people". */
function whoOf(people: Person[]): string {
	const named = [...new Set(people.flatMap(person => (person.name ? [person.name] : [])))]
	const others = people.filter(person => !person.name).length
	if (named.length === 0) return others > 1 ? `${others} people` : "Someone"
	if (others === 0) return listed(named)
	return `${named.join(", ")} and ${others === 1 ? "someone else" : `${others} others`}`
}

/** What an entry says: who changed what. */
function sentenceOf(entry: HistoryEntry, names: Map<AutomergeUrl, string>, person: (who: string) => Person): string {
	const who = whoOf(entry.actors.map(person))
	const all = entry.members.map(url => names.get(url)).filter((name): name is string => !!name)
	const documents = all.filter(name => !name.endsWith("/"))
	const shown = documents.length > 0 ? documents : all
	if (shown.length === 0) return `${who} made changes`
	const what = shown.length <= 2 ? listed(shown) : `${shown.slice(0, 2).join(", ")} +${shown.length - 2}`
	return `${who} changed ${what}`
}

function Faces(props: {actors: string[]; person(who: string): Person}) {
	const shown = () => [...new Set(props.actors)].slice(0, 3)
	return (
		<span class="projects__history-faces" classList={{"projects__history-faces--many": shown().length > 1}}>
			<For each={shown()}>
				{who => {
					const person = () => props.person(who)
					return (
						<span class="projects__history-face" style={{background: colorOf(who, person())}} title={person().name ?? "Someone"}>
							{person().name ? initials(person().name!) : ""}
						</span>
					)
				}}
			</For>
		</span>
	)
}

// ------------------------------------------------------------------ days and times

function dayKey(time: number): string {
	return new Date(time * 1000).toDateString()
}

function dayLabel(time: number, now: number): string {
	const date = new Date(time * 1000)
	const today = new Date(now * 1000)
	const days = Math.round(
		(new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000
	)
	if (days <= 0) return "Today"
	if (days === 1) return "Yesterday"
	if (days < 7) return date.toLocaleDateString(undefined, {weekday: "long"})
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		...(date.getFullYear() !== today.getFullYear() ? {year: "numeric"} : {}),
	})
}

function clock(time: number): string {
	return new Date(time * 1000).toLocaleTimeString(undefined, {hour: "numeric", minute: "2-digit"})
}

// ------------------------------------------------------------------ the panel

/**
 * The history, in the column beside the card, as sentences by day: who
 * changed what. The newest is the group still going, at "now"; there's no
 * working copy row, since after the newest sentence is the working copy.
 * Points in the history are the gaps between sentences.
 *
 * In one history, picking a sentence compares the version before it with the
 * version after it; a track down the left marks what's picked, and its two
 * ends are handles that drag from gap to gap (shift-click extends it too).
 * While two versions are compared or merged, a column each, by time, under
 * a dot and a name: comparing, each column's point is a handle on its own
 * line; merging, nothing moves. Covering less than the whole project, only
 * the entries that changed something it covers.
 */
export function HistoryPanel(props: {
	element: HTMLElement
	repo: Repo
	overlays: OverlaysState
	comparison: Comparison
	names: Map<AutomergeUrl, string>
	/** the members it's about: what's visible; undefined for the whole project */
	covers: AutomergeUrl[] | undefined
}) {
	const now = useNow()
	const person = usePeople(props.repo)
	const send = (selector: Record<string, unknown>) => request(props.element, selector as Selector)
	const element = () => props.element

	const merge = () => (props.comparison?.kind === "merge" ? props.comparison : undefined)
	const pair = () =>
		props.comparison?.kind === "compare" && !historyShown(props.comparison) ? props.comparison : undefined
	// The columns, comparing: from the one compared with (B) to the one
	// checked out (A); merging, into the target from the source.
	// (Main is null, so not `??`.)
	const left = (): Overlay | undefined => (merge() ? merge()!.target : pair()?.b)
	const right = (): Overlay | undefined => (merge() ? merge()!.source : pair()?.a)
	const single = () => (left() === undefined ? props.overlays.checkedOut : undefined)
	const singleEntries = useHistory(element, single)
	const leftEntries = useHistory(element, left)
	const rightEntries = useHistory(element, right)

	const inScope = createMemo(() => {
		if (!props.covers) return () => true
		const covered = new Set(props.covers.map(documentOf))
		return (entry: HistoryEntry) => entry.members.some(url => covered.has(documentOf(url)))
	})

	const sentence = (entry: HistoryEntry) => sentenceOf(entry, props.names, person)
	const timeOf = (entry: HistoryEntry, newest: boolean) =>
		newest && openEntry([entry], now()) ? "now" : clock(entry.time)

	return (
		<Show
			when={left() !== undefined}
			fallback={
				<OneHistory
					entries={(singleEntries() ?? []).filter(entry => inScope()(entry))}
					all={singleEntries() ?? []}
					overlay={props.overlays.checkedOut}
					at={props.overlays.at}
					range={
						historyShown(props.comparison) && props.comparison?.kind === "compare"
							? {top: props.comparison.aAt, bottom: props.comparison.bAt}
							: undefined
					}
					now={now()}
					sentence={sentence}
					timeOf={timeOf}
					person={person}
					send={send}
				/>
			}>
			<TwoVersions
				left={left()!}
				right={right()!}
				leftEntries={leftEntries() ?? []}
				rightEntries={rightEntries() ?? []}
				inScope={inScope()}
				merge={merge()}
				pair={pair()}
				name={overlay => overlayName(props.overlays, overlay)}
				now={now()}
				sentence={sentence}
				timeOf={timeOf}
				person={person}
				send={send}
			/>
		</Show>
	)
}

type SentenceProps = {
	sentence(entry: HistoryEntry): string
	timeOf(entry: HistoryEntry, newest: boolean): string
	person(who: string): Person
}

function Sentence(
	props: SentenceProps & {
		entry: HistoryEntry
		newest: boolean
		muted?: boolean
		title?: string
		onPick?(event: MouseEvent): void
	}
) {
	return (
		<button
			type="button"
			class="projects__history-sentence"
			classList={{"projects__history-sentence--muted": !!props.muted}}
			disabled={!props.onPick}
			title={props.title}
			onClick={event => props.onPick?.(event)}>
			<Faces actors={props.entry.actors} person={props.person} />
			<span class="projects__history-text">{props.sentence(props.entry)}</span>
			<span class="projects__history-time">{props.timeOf(props.entry, props.newest)}</span>
		</button>
	)
}

/** A point you can drag along a track: a small dot, a ring on hover, filled while dragged. */
function Handle(props: {
	label: string
	color?: string
	dragging: boolean
	onGrab(event: PointerEvent): void
}) {
	return (
		<span
			class="projects__history-point"
			classList={{"projects__history-point--dragging": props.dragging}}
			style={props.color ? {"--history-point": props.color} : undefined}>
			<span class="projects__history-point-rule" />
			<span class="projects__history-point-label">{props.label}</span>
			<span
				class="projects__history-handle"
				role="slider"
				aria-label={`Point in the history: ${props.label}`}
				title="Drag to another gap"
				onPointerDown={event => {
					event.preventDefault()
					event.stopPropagation()
					props.onGrab(event)
				}}
			/>
		</span>
	)
}

/**
 * Follows a handle being dragged: the gap nearest the pointer, among the
 * elements in `list` marked `data-gap` (each a gap at its top edge) that
 * `allowed` lets it go to. Answers the gap it was let go at.
 */
function dragGap(
	event: PointerEvent,
	list: HTMLElement,
	attribute: string,
	allowed: (gap: number) => boolean,
	onMove: (gap: number) => void
): Promise<number | undefined> {
	const boundaries = [...list.querySelectorAll<HTMLElement>(`[${attribute}]`)]
		.map(each => ({gap: Number(each.getAttribute(attribute)), y: each.getBoundingClientRect().top}))
		.filter(each => allowed(each.gap))
	return new Promise(resolve => {
		let current: number | undefined
		const move = (e: PointerEvent) => {
			let best: {gap: number; y: number} | undefined
			for (const each of boundaries) if (!best || Math.abs(each.y - e.clientY) < Math.abs(best.y - e.clientY)) best = each
			if (best && best.gap !== current) {
				current = best.gap
				onMove(best.gap)
			}
		}
		const up = () => {
			window.removeEventListener("pointermove", move)
			window.removeEventListener("pointerup", up)
			window.removeEventListener("pointercancel", up)
			resolve(current)
		}
		window.addEventListener("pointermove", move)
		window.addEventListener("pointerup", up)
		window.addEventListener("pointercancel", up)
		move(event)
	})
}

// ------------------------------------------------------------------ one history

// `point`: whether the gap above its sentence is drawn on it.
type Item =
	| {kind: "day"; key: string; label: string; gap: number; point: boolean}
	| {kind: "entry"; key: string; entry: HistoryEntry; gap: number; point: boolean}

/**
 * Sentences with a day's heading before each day's first; each sentence's gap
 * is its index. The gap above a day's first sentence is above its heading,
 * right under the sentence before; the newest's has nothing before it, and
 * stays under its heading.
 */
function itemsOf(entries: HistoryEntry[], now: number): Item[] {
	const out: Item[] = []
	let day: string | undefined
	entries.forEach((entry, gap) => {
		const key = dayKey(entry.time)
		const headed = key !== day
		if (headed) {
			day = key
			out.push({kind: "day", key: `day:${key}`, label: dayLabel(entry.time, now), gap, point: gap > 0})
		}
		out.push({kind: "entry", key: entry.id, entry, gap, point: !headed || gap === 0})
	})
	return out
}

function OneHistory(
	props: SentenceProps & {
		entries: HistoryEntry[]
		/** the whole history, `entries` being those of it in scope */
		all: HistoryEntry[]
		overlay: Overlay
		at: At
		range: {top: At; bottom: At} | undefined
		now: number
		send(selector: Record<string, unknown>): Promise<unknown>
	}
) {
	let list: HTMLDivElement | undefined
	// Gap k is above sentence k: the version after it, the newest's being the
	// working copy. Below the last there's nothing to name.
	const count = () => props.entries.length
	const pointAt = (gap: number): At => (gap === 0 ? null : props.entries[gap]?.id ?? null)
	// Where each entry of the whole history is in it, newest first.
	const positions = createMemo(() => new Map(props.all.map((entry, i) => [entry.id, i])))
	const gapOf = (at: At): number | undefined => {
		if (at === null) return 0
		const index = props.entries.findIndex(entry => entry.id === at)
		if (index >= 0) return index
		// Out of scope: picked in a wider history, of a change to none of what's
		// shown. Here, the version after it is the one after the newest shown
		// change at or before it: the gap above the first one older than it.
		const position = positions().get(at)
		if (position === undefined) return undefined
		const older = props.entries.findIndex(entry => (positions().get(entry.id) ?? -1) > position)
		return older < 0 ? count() : older
	}
	const labelOf = (gap: number) => (gap === 0 ? "now" : clock(props.entries[gap].time))

	const [dragging, setDragging] = createSignal<{end: "top" | "bottom"; gap: number}>()
	// What's picked: a range's two gaps, or one point being viewed.
	const picked = createMemo(() => {
		const range = props.range
		let top = range ? gapOf(range.top) : props.at !== null ? gapOf(props.at) : undefined
		let bottom = range ? gapOf(range.bottom) : undefined
		const drag = dragging()
		if (drag?.end === "top") top = drag.gap
		if (drag?.end === "bottom") bottom = drag.gap
		return {top, bottom}
	})
	const inRange = (gap: number) => {
		const {top, bottom} = picked()
		return top !== undefined && bottom !== undefined && gap >= top && gap < bottom
	}

	// Check out the later gap, and compare the earlier with it.
	// Both points are named before anything's sent: checking out changes what
	// the panel is given, and the gaps with it.
	const show = async (top: number, bottom: number | undefined) => {
		const overlay = props.overlay
		const later = pointAt(top)
		const earlier = bottom === undefined || bottom >= count() ? undefined : pointAt(bottom)
		if (earlier === undefined) {
			if (props.range) await props.send({type: "compare:clear"})
			await props.send({type: "overlay:checkout", overlay, at: later})
			return
		}
		if (props.at !== later) await props.send({type: "overlay:checkout", overlay, at: later})
		await props.send({type: "compare:set", overlay, at: earlier})
	}

	const pick = async (gap: number, event: MouseEvent) => {
		const {top, bottom} = picked()
		if (event.shiftKey && top !== undefined) {
			const end = bottom ?? top + 1
			await show(Math.min(top, gap), Math.max(end, gap + 1))
			return
		}
		// Picking what's picked again lets it go, back to now.
		if (top === gap && bottom === gap + 1) {
			await props.send({type: "compare:clear"})
			await props.send({type: "overlay:checkout", overlay: props.overlay, at: null})
			return
		}
		await show(gap, gap + 1)
	}

	const grab = async (end: "top" | "bottom", event: PointerEvent) => {
		if (!list) return
		const {top, bottom} = picked()
		const allowed = (gap: number) =>
			end === "top"
				? gap < (bottom ?? count()) && gap < count()
				: top !== undefined && gap > top && gap < count()
		setDragging({end, gap: end === "top" ? (top ?? 0) : (bottom ?? 0)})
		const gap = await dragGap(event, list, "data-gap", allowed, gap => setDragging({end, gap}))
		setDragging(undefined)
		if (gap === undefined) return
		if (end === "top") await show(gap, bottom)
		else if (top !== undefined) await show(top, gap)
	}

	const handleAt = (gap: number): "top" | "bottom" | undefined => {
		const {top, bottom} = picked()
		if (gap === top) return "top"
		if (gap === bottom) return "bottom"
		return undefined
	}

	const point = (gap: number) => {
		return (
			<Show when={handleAt(gap)}>
				{which => (
					<Handle
						label={labelOf(gap)}
						dragging={dragging()?.end === which()}
						onGrab={event => void grab(which(), event)}
					/>
				)}
			</Show>
		)
	}

	// Rows by what they are, so each stays as it is while what's around it
	// changes: made again, the whole list would blink at every pick.
	const items = createMemo(() => itemsOf(props.entries, props.now))
	const keys = createMemo(() => items().map(item => item.key), undefined, {
		equals: (a, b) => a.length === b.length && a.every((key, i) => key === b[i]),
	})
	const byKey = createMemo(() => new Map(items().map(item => [item.key, item])))

	return (
		<div class="projects__history" classList={{"projects__history--picked": picked().top !== undefined}}>
			<div class="projects__history-list" ref={list}>
				<For each={keys()}>
					{key => {
						// gone from the list a moment before its row is: what it last was
						let last = byKey().get(key)!
						const item = () => (last = byKey().get(key) ?? last)
						const gap = () => item().gap
						const entry = () => item() as Extract<Item, {kind: "entry"}>
						return last.kind === "day" ? (
							<div
								class="projects__history-day"
								classList={{"projects__history-item--in": gap() > 0 && inRange(gap())}}
								data-gap={item().point ? gap() : undefined}>
								{(item() as Extract<Item, {kind: "day"}>).label}
								<Show when={item().point}>{point(gap())}</Show>
							</div>
						) : (
							<div
								class="projects__history-item"
								classList={{"projects__history-item--in": inRange(gap())}}
								data-gap={item().point ? gap() : undefined}>
								<Sentence
									entry={entry().entry}
									newest={gap() === 0}
									sentence={props.sentence}
									timeOf={props.timeOf}
									person={props.person}
									title={`${ago(entry().entry.time, props.now)}\nCompare before and after; shift-click another to take in more`}
									onPick={event => void pick(gap(), event)}
								/>
								<Show when={item().point}>{point(gap())}</Show>
							</div>
						)
					}}
				</For>
				<Show when={props.entries.length > 0}>
					<div class="projects__history-end">{point(count())}</div>
				</Show>
			</div>
		</div>
	)
}

// ------------------------------------------------------------------ two versions

type PairRow =
	| {kind: "day"; label: string}
	| {kind: "own"; side: 0 | 1; entry: HistoryEntry; gap: number}
	| {kind: "fork"}
	| {kind: "shared"; entry: HistoryEntry}
	| {kind: "shared-day"; label: string}

function TwoVersions(
	props: SentenceProps & {
		left: Overlay
		right: Overlay
		leftEntries: HistoryEntry[]
		rightEntries: HistoryEntry[]
		inScope(entry: HistoryEntry): boolean
		merge: Extract<Comparison, {kind: "merge"}> | undefined
		pair: Extract<Comparison, {kind: "compare"}> | undefined
		name(overlay: Overlay): string
		now: number
		send(selector: Record<string, unknown>): Promise<unknown>
	}
) {
	let list: HTMLDivElement | undefined
	const colors = () =>
		props.merge ? (["var(--compare-a)", "var(--compare-b)"] as const) : (["var(--compare-b)", "var(--compare-a)"] as const)

	// Each side's own entries since they parted, and what they share.
	const sides = createMemo(() => {
		const inLeft = new Set(props.leftEntries.map(entry => entry.id))
		const inRight = new Set(props.rightEntries.map(entry => entry.id))
		const own: [HistoryEntry[], HistoryEntry[]] = [
			props.leftEntries.filter(entry => !inRight.has(entry.id) && props.inScope(entry)),
			props.rightEntries.filter(entry => !inLeft.has(entry.id) && props.inScope(entry)),
		]
		const shared = props.leftEntries.filter(entry => inRight.has(entry.id)).filter((entry, i) => i === 0 || props.inScope(entry))
		return {own, shared}
	})

	const rows = createMemo<PairRow[]>(() => {
		const {own, shared} = sides()
		const mine = [
			...own[0].map((entry, gap) => ({kind: "own" as const, side: 0 as const, entry, gap})),
			...own[1].map((entry, gap) => ({kind: "own" as const, side: 1 as const, entry, gap})),
		].sort((a, b) => b.entry.time - a.entry.time)
		const out: PairRow[] = []
		let day: string | undefined
		for (const row of mine) {
			const key = dayKey(row.entry.time)
			if (key !== day) {
				day = key
				out.push({kind: "day", label: dayLabel(row.entry.time, props.now)})
			}
			out.push(row)
		}
		out.push({kind: "fork"})
		day = undefined
		for (const entry of shared) {
			const key = dayKey(entry.time)
			if (key !== day) {
				day = key
				out.push({kind: "shared-day", label: dayLabel(entry.time, props.now)})
			}
			out.push({kind: "shared", entry})
		}
		return out
	})

	// Each side's point, comparing: gap k above its own sentence k, the
	// newest's being now; below its last, where they parted.
	const ats = (): [At, At] | undefined => (props.pair ? [props.pair.bAt, props.pair.aAt] : undefined)
	const pointAt = (side: 0 | 1, gap: number): At => {
		const {own, shared} = sides()
		if (gap === 0) return null
		return own[side][gap]?.id ?? shared[0]?.id ?? null
	}
	const gapOf = (side: 0 | 1, at: At): number => {
		if (at === null) return 0
		const index = sides().own[side].findIndex(entry => entry.id === at)
		return index < 0 ? sides().own[side].length : index
	}
	const [dragging, setDragging] = createSignal<{side: 0 | 1; gap: number}>()
	const gapNow = (side: 0 | 1): number | undefined => {
		const drag = dragging()
		if (drag?.side === side) return drag.gap
		const at = ats()
		return at ? gapOf(side, at[side]) : undefined
	}
	const labelOf = (side: 0 | 1, gap: number) => {
		if (gap === 0) return "now"
		const entry = sides().own[side][gap] ?? sides().shared[0]
		return entry ? clock(entry.time) : ""
	}

	const move = async (side: 0 | 1, gap: number) => {
		const pair = props.pair
		if (!pair) return
		const at = pointAt(side, gap)
		if (side === 1) await props.send({type: "overlay:checkout", overlay: pair.a, at})
		else await props.send({type: "compare:set", overlay: pair.b, at})
	}

	const grab = async (side: 0 | 1, event: PointerEvent) => {
		if (!list) return
		const attribute = `data-gap-${side}`
		setDragging({side, gap: gapNow(side) ?? 0})
		const gap = await dragGap(event, list, attribute, () => true, gap => setDragging({side, gap}))
		setDragging(undefined)
		if (gap !== undefined) await move(side, gap)
	}

	// Where each side's gaps sit: its gap 0 on the first row, its gap k on
	// the row of its sentence k, the last on the fork.
	const anchors = createMemo(() => {
		const out: [Map<number, number>, Map<number, number>] = [new Map(), new Map()]
		const list = rows()
		for (const side of [0, 1] as const) {
			out[side].set(0, 0)
			list.forEach((row, index) => {
				if (row.kind === "own" && row.side === side && row.gap > 0) out[side].set(index, row.gap)
				if (row.kind === "fork") out[side].set(index, sides().own[side].length)
			})
		}
		return out
	})
	const gapAtRow = (side: 0 | 1, index: number) => anchors()[side].get(index)

	// Whether a side's line, on a row, is above its point: dashed, and its
	// sentences faded.
	const beforePoint = (side: 0 | 1, index: number) => {
		const gap = gapNow(side)
		if (!gap) return false
		const anchor = [...anchors()[side].entries()].find(([, each]) => each === gap)?.[0]
		return anchor !== undefined && index < anchor
	}

	const cell = (side: 0 | 1, row: PairRow, index: number) => {
		const gap = () => gapAtRow(side, index)
		const forked = () => row.kind === "fork" || row.kind === "shared"
		return (
			<div
				class="projects__history-cell"
				classList={{
					"projects__history-cell--line": side === 0 || !forked(),
					"projects__history-cell--before": beforePoint(side, index),
					"projects__history-cell--shared": forked(),
				}}
				style={{"--history-line": colors()[side]}}
				{...{[`data-gap-${side}`]: gap()}}>
				<Show when={row.kind === "own" && row.side === side && row}>
					{own => (
						<Sentence
							entry={own().entry}
							newest={own().gap === 0}
							sentence={props.sentence}
							timeOf={props.timeOf}
							person={props.person}
							muted={beforePoint(side, index)}
							title={props.pair ? "Move this version’s point to after it" : undefined}
							onPick={props.pair ? () => void move(side, own().gap) : undefined}
						/>
					)}
				</Show>
				<Show when={row.kind === "day" && side === 0 && row}>
					{day => <span class="projects__history-day-label">{day().label}</span>}
				</Show>
				<Show when={props.pair && gap() !== undefined && gap() === gapNow(side)}>
					<Handle
						label={labelOf(side, gap()!)}
						color={colors()[side]}
						dragging={dragging()?.side === side}
						onGrab={event => void grab(side, event)}
					/>
				</Show>
			</div>
		)
	}

	return (
		<div class="projects__history projects__history--two" classList={{"projects__history--merge": !!props.merge}}>
			<Show when={props.merge}>
				{merge => (
					<div class="projects__history-result">
						<span class="projects__history-result-ring" />
						<span class="projects__history-result-name">Merge result</span>
						<span class="projects__history-result-meta">{merge().published ? "draft" : "preview"}</span>
					</div>
				)}
			</Show>
			<Show when={props.merge}>
				<div class="projects__history-pair-row projects__history-join" style={{"--history-bend": colors()[1]}} aria-hidden="true">
					<div class="projects__history-join-left" style={{"--history-line": colors()[0]}} />
					<div class="projects__history-join-right" style={{"--history-line": colors()[1]}} />
				</div>
			</Show>
			<div class="projects__history-pair-row projects__history-heads">
				<For each={[0, 1] as const}>
					{side => (
						<div class="projects__history-head" style={{"--history-line": colors()[side]}}>
							<Show when={props.pair}>
								<span class="projects__history-fromto">{side === 0 ? "From" : "To"}</span>
							</Show>
							<span class="projects__history-head-name">
								<span class="projects__history-head-dot" />
								{props.name(side === 0 ? props.left : props.right)}
								<Show when={props.pair && ats()?.[side] !== null && gapNow(side) !== undefined}>
									<span class="projects__history-head-at">{labelOf(side, gapNow(side)!)}</span>
								</Show>
							</span>
						</div>
					)}
				</For>
				<Show when={props.pair}>
					<span class="projects__history-arrow" aria-hidden="true">
						→
					</span>
				</Show>
			</div>
			<div class="projects__history-list" ref={list}>
				<For each={rows()}>
					{(row, index) =>
						row.kind === "shared-day" ? (
							<div class="projects__history-pair-row projects__history-pair-row--shared projects__history-pair-row--day">
								<div class="projects__history-cell projects__history-cell--shared projects__history-cell--line projects__history-cell--span">
									<span class="projects__history-day-label">{row.label}</span>
								</div>
							</div>
						) : row.kind === "shared" ? (
							<div class="projects__history-pair-row projects__history-pair-row--shared">
								<div class="projects__history-cell projects__history-cell--shared projects__history-cell--line projects__history-cell--span">
									<Sentence
										entry={row.entry}
										newest={false}
										muted
										sentence={props.sentence}
										timeOf={props.timeOf}
										person={props.person}
									/>
								</div>
							</div>
						) : row.kind === "fork" ? (
							<div class="projects__history-pair-row projects__history-fork" style={{"--history-bend": colors()[1]}}>
								<div
									class="projects__history-fork-left"
									style={{"--history-line": colors()[0]}}
									{...{"data-gap-0": gapAtRow(0, index())}}>
									<span class="projects__history-fork-dot" />
									<Show when={props.pair && gapAtRow(0, index()) === gapNow(0)}>
										<Handle
											label={labelOf(0, gapNow(0)!)}
											color={colors()[0]}
											dragging={dragging()?.side === 0}
											onGrab={event => void grab(0, event)}
										/>
									</Show>
								</div>
								<div
									class="projects__history-fork-right"
									style={{"--history-line": colors()[1]}}
									{...{"data-gap-1": gapAtRow(1, index())}}>
									<Show when={props.pair && gapAtRow(1, index()) === gapNow(1)}>
										<Handle
											label={labelOf(1, gapNow(1)!)}
											color={colors()[1]}
											dragging={dragging()?.side === 1}
											onGrab={event => void grab(1, event)}
										/>
									</Show>
								</div>
							</div>
						) : (
							<div
								class="projects__history-pair-row"
								classList={{"projects__history-pair-row--day": row.kind === "day"}}>
								{cell(0, row, index())}
								{cell(1, row, index())}
							</div>
						)
					}
				</For>
			</div>
		</div>
	)
}
