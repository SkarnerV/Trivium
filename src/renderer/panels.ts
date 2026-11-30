import type { AppId, FileChange, Run, SessionView } from "../shared/protocol.ts";

/** The changes that still have a file to show. */
export function liveChanges(view: Pick<SessionView, "changes">): FileChange[] {
	return view.changes.filter((change) => change.status !== "deleted");
}

/** Each app's side panel, and whether this session has anything to show in it. */
export function panelFor(app: AppId, view: SessionView): "changes" | "note" | "document" | undefined {
	if (app === "code") return view.changes.length ? "changes" : undefined;
	const live = liveChanges(view);
	if (app === "research") return live.some((change) => /\.(md|markdown|mdx|txt)$/i.test(change.path)) ? "note" : undefined;
	return live.length ? "document" : undefined;
}

export type PanelKind = "changes" | "note" | "document";

/** The side panel each app has, whether or not this session has anything for it yet. */
export function panelKind(app: AppId): PanelKind {
	return app === "code" ? "changes" : app === "research" ? "note" : "document";
}

/** Open or closed as the user last set it for this session; otherwise open once there is something to show. */
export function panelOpen(app: AppId, view: SessionView, hidden: boolean | undefined): boolean {
	return hidden === undefined ? panelFor(app, view) !== undefined : !hidden;
}

/**
 * What the tabbed panel can show: Source Control (the repository's changes, commits and history, or outside one this
 * session's edits), the project's files, files open to read, what commands left running, or a document's edits to
 * accept or reject.
 */
export type PanelView = "git" | "files" | "preview" | "services" | "review";

/**
 * The views in a session's tabbed panel. Code's are the ones open as tabs, in the order they were opened, or Source
 * Control and Files before the user changes them. Write always has its documents, and Review for as long as there are edits.
 */
export function panelViews(view: Pick<SessionView, "app" | "changes">, open: PanelView[] | undefined): PanelView[] {
	if (view.app === "write") return liveChanges(view).length ? ["preview", "review"] : ["preview"];
	return open?.length ? open : ["git", "files"];
}

/** A closed panel tab, enough to open it again: a view, or a file by its path (a web page by its address). */
export type ClosedTab = { kind: "view"; view: PanelView } | { kind: "file"; path: string; name: string; web: boolean };

/** How many closed tabs a session remembers. */
export const CLOSED_TABS = 10;

/** A file's tab key, by its path, which stays the same when the file is opened again. */
export function fileTabKey(path: string): string {
	return `file:${path}`;
}

/**
 * Tabs in the order the user dragged them into. Tabs the order doesn't name, such as ones opened since, keep their
 * own order after the rest, as a browser opens a new tab at the end.
 */
export function orderTabs<T extends { key: string }>(tabs: T[], order: string[] | undefined): T[] {
	if (!order?.length) return tabs;
	const rank = new Map(order.map((key, index) => [key, index]));
	const known = tabs.filter((tab) => rank.has(tab.key)).sort((a, b) => rank.get(a.key)! - rank.get(b.key)!);
	return [...known, ...tabs.filter((tab) => !rank.has(tab.key))];
}

/** The keys with one moved to a new index, as a drag leaves them. */
export function moveTab(keys: string[], key: string, to: number): string[] {
	const rest = keys.filter((other) => other !== key);
	if (rest.length === keys.length) return keys;
	const at = Math.max(0, Math.min(to, rest.length));
	return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/** Remembers a closed tab, most recent last, once each and at most `CLOSED_TABS`. */
export function withClosed(closed: ClosedTab[] | undefined, tab: ClosedTab): ClosedTab[] {
	const same = (other: ClosedTab) => (other.kind === "view" && tab.kind === "view" ? other.view === tab.view : other.kind === "file" && tab.kind === "file" && other.path === tab.path);
	return [...(closed ?? []).filter((other) => !same(other)), tab].slice(-CLOSED_TABS);
}

/** The tab showing: the one the user picked while it is open, else the last one. */
export function shownView(views: PanelView[], picked: PanelView | undefined): PanelView {
	return picked && views.includes(picked) ? picked : views.at(-1)!;
}

/**
 * The file a Write session is working on, to show without waiting for a change: the last one it edited, or
 * while no document is open, the last one it read.
 */
export function workingDocument(runs: Run[], noneOpen: boolean): string | undefined {
	const steps = runs.flatMap((run) => run.steps).filter((step) => step.status === "done" && step.target);
	const edited = steps.findLast((step) => step.tool === "edit" || step.tool === "write");
	if (edited || !noneOpen) return edited?.target;
	return steps.findLast((step) => step.tool === "read" && /\.(md|markdown|mdx|txt)$/i.test(step.target))?.target;
}
