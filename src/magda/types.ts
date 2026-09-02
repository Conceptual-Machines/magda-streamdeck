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

/** The record MAGDA writes to remote-api-<pid>.json in its data directory. */
export interface RemoteApiRecord {
	pid: number;
	port: number;
	token: string;
	url: string;
	mcpPort?: number;
	mcpUrl?: string;
}

export const SUBSCRIPTION_TOPICS = ["transport", "selection", "tracks", "devices", "session"] as const;
export type SubscriptionTopic = (typeof SUBSCRIPTION_TOPICS)[number];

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
	// Not yet registered server-side; see docs/protocol.md.
	undoUndo: "undo.undo",
	undoRedo: "undo.redo",
	viewGet: "view.get",
	viewSet: "view.set",
	transportSetClickEnabled: "transport.setClickEnabled"
} as const;

export interface TransportState {
	playing: boolean;
	recording: boolean;
	loopEnabled: boolean;
	positionSeconds: number;
	/** Not in transport.get yet; see docs/protocol.md. */
	clickEnabled?: boolean;
}

export interface TrackSummary {
	id: string;
	name: string;
	/** Assumed already projected by tracks.list; confirm in docs/protocol.md. */
	colour?: string;
}

export interface SelectionState {
	trackId: string | null;
}

export interface MacroSummary {
	index: number;
	name: string;
	value: number;
	defaultValue: number;
}

export interface FocusedState {
	trackId: string | null;
	deviceId: string | null;
	deviceName?: string;
	macros: MacroSummary[];
}

export type StepDirection = "prev" | "next";

/** Session, Arrangement, Mix. view.get/view.set do not exist yet; see docs/protocol.md. */
export type ViewMode = "session" | "arrange" | "mix";
