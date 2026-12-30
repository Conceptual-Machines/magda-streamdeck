/**
 * Wire types for MAGDA's remote JSON-RPC 2.0 API, and the request/result shapes
 * for the operations this plugin uses. See docs/protocol.md for the operations
 * that do not exist on the server yet.
 */

export type JsonRpcId = number | string;

export interface JsonRpcRequestMeta {
	expectedRevision?: number;
	idempotencyKey?: string;
}

export interface JsonRpcRequestMessage<TParams = unknown> {
	jsonrpc: "2.0";
	id: JsonRpcId;
	method: string;
	params?: TParams;
	meta?: JsonRpcRequestMeta;
}

export interface JsonRpcResponseMeta {
	revision?: number;
	apiVersion?: string;
}

export interface JsonRpcErrorObject {
	code: number;
	message: string;
	data?: unknown;
}

export interface JsonRpcSuccessMessage<TResult = unknown> {
	jsonrpc: "2.0";
	id: JsonRpcId;
	result: TResult;
	meta?: JsonRpcResponseMeta;
}

export interface JsonRpcErrorMessage {
	jsonrpc: "2.0";
	id: JsonRpcId;
	error: JsonRpcErrorObject;
	meta?: JsonRpcResponseMeta;
}

export type JsonRpcResponseMessage<TResult = unknown> = JsonRpcSuccessMessage<TResult> | JsonRpcErrorMessage;

export interface SubscriptionEventParams<TPayload = unknown> {
	topic: string;
	type: string;
	revision: number;
	payload: TPayload;
}

export interface JsonRpcNotificationMessage<TParams = unknown> {
	jsonrpc: "2.0";
	method: string;
	params: TParams;
}

export type SubscriptionEventNotification = JsonRpcNotificationMessage<SubscriptionEventParams>;

export type JsonRpcInboundMessage = JsonRpcResponseMessage | JsonRpcNotificationMessage;

export function isJsonRpcResponse(message: JsonRpcInboundMessage): message is JsonRpcResponseMessage {
	return "id" in message && message.id !== undefined;
}

export function isJsonRpcSuccess(message: JsonRpcResponseMessage): message is JsonRpcSuccessMessage {
	return "result" in message;
}

/** MAGDA's JSON-RPC code for a client whose grant lacks the operation's scope. */
export const PERMISSION_DENIED = -32006;

/** JSON-RPC's code for an operation this MAGDA does not have. */
export const METHOD_NOT_FOUND = -32601;

/**
 * The record MAGDA writes to remote-api-<pid>.json in its data directory.
 * `port`, `token` and `url` are the WebSocket's; discovery drops records without
 * them, which MAGDA writes when only its MCP endpoint is on.
 */
export interface RemoteApiRecord {
	pid: number;
	port: number;
	token: string;
	url: string;
	mcpPort?: number;
	mcpUrl?: string;
}

/** The topics every supported MAGDA has. */
export const BASE_TOPICS = ["transport", "selection", "tracks"] as const;
/** What the plugin follows. Older MAGDA builds refuse the whole list for one topic they don't know. */
export const SUBSCRIPTION_TOPICS = [...BASE_TOPICS, "focused", "view"] as const;

/** Operation names this plugin calls. Names match section 6 of docs/SPEC.md exactly. */
export const MAGDA_OPS = {
	transportGet: "transport.get",
	transportPlay: "transport.play",
	transportStop: "transport.stop",
	transportSetRecording: "transport.setRecording",
	transportSetLoopEnabled: "transport.setLoopEnabled",
	transportSeek: "transport.seek",
	tracksList: "tracks.list",
	selectionGet: "selection.get",
	selectionSet: "selection.set",
	focusedGet: "focused.get",
	focusedCycleDevice: "focused.cycleDevice",
	focusedSetMacro: "focused.setMacro",
	sessionLaunchScene: "session.launchScene",
	sessionStopAll: "session.stopAll",
	subscriptionsResync: "subscriptions.resync",
	subscriptionsSubscribe: "subscriptions.subscribe",
	historyUndo: "history.undo",
	historyRedo: "history.redo",
	// Not in every MAGDA with apiVersion 1.0; see docs/protocol.md.
	viewSet: "view.set",
	transportSetMetronomeEnabled: "transport.setMetronomeEnabled"
} as const;

export interface TransportState {
	playing: boolean;
	recording: boolean;
	loopEnabled: boolean;
	positionBeats: number;
	/** Absent from MAGDA builds without transport.setMetronomeEnabled. */
	metronomeEnabled?: boolean;
}

export interface TrackSummary {
	id: number;
	name: string;
	colourArgb: number;
}

/** What `selection.get` returns, and what `selection.set` requires in full. */
export interface SelectionState {
	trackId: number | null;
	clipId: number | null;
	clipIds: number[];
	automationLaneId: number | null;
	automationClipId: number | null;
	noteClipId: number | null;
	noteIndices: number[];
}

/** A selection of one track and nothing else. */
export function trackSelection(trackId: number): SelectionState {
	return {
		trackId,
		clipId: null,
		clipIds: [],
		automationLaneId: null,
		automationClipId: null,
		noteClipId: null,
		noteIndices: []
	};
}

/** The reply to `subscriptions.subscribe` and `subscriptions.resync`. */
export interface SubscriptionResult {
	topics: string[];
	revision: number;
	snapshots: SubscriptionEventParams[];
}

export interface MacroSummary {
	index: number;
	name: string;
	/** Normalized, 0 to 1. */
	value: number;
}

export interface FocusedState {
	hasFocus: boolean;
	/** The focused device or rack; empty when nothing is focused. */
	name: string;
	macros: MacroSummary[];
}

export type StepDirection = "prev" | "next";

/** The views a key can switch to. */
export type ViewMode = "session" | "arrange" | "mix";

/** The view on screen; it can be one that no key switches to. */
export interface ViewState {
	view: string;
}
