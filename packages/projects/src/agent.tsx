import type {AutomergeUrl} from "@automerge/automerge-repo/slim"
import {getRegistry, type PluginDescription} from "@inkandswitch/patchwork-plugins"
import {createSignal, onCleanup, type Accessor} from "solid-js"

/**
 * The agent's panel for a project, from whichever package brings one
 * (patchwork-experiments/agent). The frame shows it in the column beside the
 * card when that package is installed, and offers nothing otherwise.
 *
 * The frame and the panel agree on this much:
 *
 *   - it's mounted inside the project's draft provider, so `element.repo` is
 *     the checked-out draft's repo (the drafts library's `baseRepo` gives the
 *     repo beneath it)
 *   - `doc-url` on its element is the project's root
 *   - `{type: "overlays"}` tells it what's checked out and what drafts there
 *     are, and `{type: "overlay:checkout", overlay}` moves the person onto one
 *   - everything else, the drafts it makes and the sessions working in them,
 *     it does through the `gaios-drafts` library (packages/drafts/library.ts)
 */
export const AGENT_PANEL = "agent-project-panel"

/** Whether a package has brought the agent's panel, kept current as packages come and go. */
export function useAgentPanel(): Accessor<boolean> {
	const registry = getRegistry<PluginDescription>("patchwork:component")
	const [installed, setInstalled] = createSignal(registry.has(AGENT_PANEL))
	onCleanup(
		registry.on("changed", () => {
			setInstalled(registry.has(AGENT_PANEL))
		})
	)
	return installed
}

/** The agent's panel for the project at `root`. */
export function AgentPanel(props: {root: AutomergeUrl}) {
	return <patchwork-view class="projects__agent-view" component={AGENT_PANEL} doc-url={props.root} />
}

// lucide `bot`
export function AgentIcon() {
	return (
		<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M12 8V4H8" />
			<rect width="16" height="12" x="4" y="8" rx="2" />
			<path d="M2 14h2" />
			<path d="M20 14h2" />
			<path d="M15 13v2" />
			<path d="M9 13v2" />
		</svg>
	)
}
