/**
 * JSON-RPC 2.0 client for MAGDA's remote WebSocket API. Owns discovery re-runs,
 * bearer auth, id correlation, reconnection, subscriptions, and the version
 * handshake. See docs/SPEC.md section 6.
 */

import { EventEmitter } from "node:events";
import WebSocket from "ws";

import type {
	JsonRpcErrorObject,
	JsonRpcInboundMessage,
	JsonRpcRequestMeta,
	RemoteApiRecord,
	SubscriptionEventParams,
	SubscriptionResult
} from "./types.js";
import {
	BASE_TOPICS,
	isJsonRpcResponse,
	isJsonRpcSuccess,
	MAGDA_OPS,
	METHOD_NOT_FOUND,
	PERMISSION_DENIED,
	SUBSCRIPTION_TOPICS
} from "./types.js";

export interface Logger {
	debug(message: string): void;
	info(message: string): void;
	warn(message: string): void;
	error(message: string): void;
}

const noopLogger: Logger = {
	debug: () => undefined,
	info: () => undefined,
	warn: () => undefined,
	error: () => undefined
};

export class MagdaRequestError extends Error {
	constructor(
		public readonly method: string,
		public readonly rpcError: JsonRpcErrorObject
	) {
		super(`${method}: ${rpcError.message} (${rpcError.code})`);
		this.name = "MagdaRequestError";
	}

	/** The user has not granted this client the scope the operation needs. */
	get permissionDenied(): boolean {
		return this.rpcError.code === PERMISSION_DENIED;
	}

	/** This MAGDA is too old to have the operation. */
	get methodMissing(): boolean {
		return this.rpcError.code === METHOD_NOT_FOUND;
	}
}

export interface MagdaClientOptions {
	/** Re-runs discovery; called on first connect and after every disconnect. */
	discover: () => Promise<RemoteApiRecord | undefined>;
	/** Query string client name; also the grant key shown in Settings > Connections. */
	clientName?: string;
	/** Minimum apiVersion this plugin requires. Below it, requests are refused. */
	minApiVersion: string;
	/** Delay before retrying discovery or reconnecting, in milliseconds. */
	reconnectDelayMs?: number;
	logger?: Logger;
}

interface PendingRequest {
	resolve: (value: unknown) => void;
	reject: (reason: unknown) => void;
	method: string;
}

/**
 * Compares two "a.b.c" version strings. Returns negative, zero, or positive as
 * `a` is less than, equal to, or greater than `b`. Missing segments are 0.
 */
export function compareVersions(a: string, b: string): number {
	const partsA = a.split(".").map((part) => Number.parseInt(part, 10) || 0);
	const partsB = b.split(".").map((part) => Number.parseInt(part, 10) || 0);
	const length = Math.max(partsA.length, partsB.length);
	for (let i = 0; i < length; i += 1) {
		const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
		if (diff !== 0) {
			return diff;
		}
	}
	return 0;
}

// Declaration merging gives `on` typed overloads per event without widening
// EventEmitter's own signature; it does not add fields, so it is safe here.
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export declare interface MagdaClient {
	on(event: "open", listener: () => void): this;
	on(event: "close", listener: () => void): this;
	on(event: "event", listener: (params: SubscriptionEventParams) => void): this;
	on(event: "versionRejected", listener: (apiVersion: string) => void): this;
}

/** A long-lived client that re-discovers MAGDA and reconnects for as long as it exists. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MagdaClient extends EventEmitter {
	private readonly discover: () => Promise<RemoteApiRecord | undefined>;
	private readonly clientName: string;
	private readonly minApiVersion: string;
	private readonly reconnectDelayMs: number;
	private readonly logger: Logger;

	private socket: WebSocket | undefined;
	private nextId = 1;
	private readonly pending = new Map<number, PendingRequest>();
	private closing = false;
	private connecting = false;
	private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
	private apiVersion: string | undefined;
	private versionSupported = true;

	constructor(options: MagdaClientOptions) {
		super();
		this.discover = options.discover;
		this.clientName = options.clientName ?? "streamdeck";
		this.minApiVersion = options.minApiVersion;
		this.reconnectDelayMs = options.reconnectDelayMs ?? 2000;
		this.logger = options.logger ?? noopLogger;
	}

	get connected(): boolean {
		return this.socket?.readyState === WebSocket.OPEN;
	}

	get currentApiVersion(): string | undefined {
		return this.apiVersion;
	}

	get isVersionSupported(): boolean {
		return this.versionSupported;
	}

	/** Starts the connect loop, or retries now if it is waiting. Does nothing while connected. */
	connect(): void {
		this.closing = false;
		this.clearReconnectTimer();
		void this.attemptConnect();
	}

	/** Stops the client and cancels any pending reconnect. */
	close(): void {
		this.closing = true;
		this.clearReconnectTimer();
		if (this.socket) {
			// Closing a socket that is still mid-handshake makes ws emit an
			// "error" instead of a clean "close"; terminate() avoids that.
			if (this.socket.readyState === WebSocket.CONNECTING) {
				this.socket.terminate();
			} else {
				this.socket.close();
			}
		}
		this.rejectAllPending(new Error("MagdaClient closed"));
	}

	async request<TResult = unknown>(method: string, params?: unknown, meta?: JsonRpcRequestMeta): Promise<TResult> {
		if (!this.versionSupported) {
			throw new Error(`MAGDA's API is below the minimum supported version (${this.minApiVersion})`);
		}
		if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
			throw new Error("Not connected to MAGDA");
		}

		const id = this.nextId;
		this.nextId += 1;

		return new Promise<TResult>((resolve, reject) => {
			this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, method });
			const message = { jsonrpc: "2.0" as const, id, method, params, meta };
			this.socket?.send(JSON.stringify(message), (error) => {
				if (error) {
					this.pending.delete(id);
					reject(error);
				}
			});
		});
	}

	/** Asks for a complete snapshot of every subscribed topic, emitted as events. */
	async resync(): Promise<void> {
		this.emitSnapshots(await this.request<SubscriptionResult>(MAGDA_OPS.subscriptionsResync));
	}

	private async subscribe(): Promise<void> {
		try {
			await this.subscribeTo(SUBSCRIPTION_TOPICS);
		} catch (error) {
			if (!(error instanceof MagdaRequestError)) {
				throw error;
			}
			this.logger.info("This MAGDA does not push the focused device or the view; following the rest");
			await this.subscribeTo(BASE_TOPICS);
		}
	}

	private async subscribeTo(topics: readonly string[]): Promise<void> {
		this.emitSnapshots(await this.request<SubscriptionResult>(MAGDA_OPS.subscriptionsSubscribe, { topics }));
	}

	/** Snapshots come back in the reply, not as notifications; listeners see one stream. */
	private emitSnapshots(result: SubscriptionResult | null): void {
		for (const snapshot of result?.snapshots ?? []) {
			this.emit("event", snapshot);
		}
	}

	private async attemptConnect(): Promise<void> {
		if (this.closing || this.connecting || this.socket) {
			return;
		}

		let record: RemoteApiRecord | undefined;
		this.connecting = true;
		try {
			record = await this.discover();
		} catch (error) {
			this.logger.warn(`MAGDA discovery failed: ${(error as Error).message}`);
		} finally {
			this.connecting = false;
		}
		if (this.closing) {
			return;
		}

		if (!record) {
			this.scheduleReconnect();
			return;
		}

		const url = `ws://127.0.0.1:${record.port}/rpc?client=${encodeURIComponent(this.clientName)}`;
		const socket = new WebSocket(url, {
			headers: { Authorization: `Bearer ${record.token}` }
		});
		this.socket = socket;

		socket.on("open", () => {
			this.logger.info("Connected to MAGDA");
			// The MAGDA that answers now may be newer than the one refused before.
			this.versionSupported = true;
			this.emit("open");
			void this.subscribe().catch((error) => {
				this.logger.warn(`Failed to subscribe: ${(error as Error).message}`);
			});
		});

		socket.on("message", (data) => {
			this.handleMessage(data.toString());
		});

		// ws always follows an error with "close", which reconnects.
		socket.on("error", (error) => {
			this.logger.error(`MAGDA connection error: ${error.message}`);
		});

		socket.on("close", () => {
			this.socket = undefined;
			this.apiVersion = undefined;
			this.rejectAllPending(new Error("Disconnected from MAGDA"));
			this.emit("close");
			this.scheduleReconnect();
		});
	}

	private handleMessage(raw: string): void {
		let message: JsonRpcInboundMessage;
		try {
			message = JSON.parse(raw) as JsonRpcInboundMessage;
		} catch {
			this.logger.warn("Received malformed JSON-RPC message from MAGDA");
			return;
		}

		if (isJsonRpcResponse(message)) {
			if (message.meta?.apiVersion && this.apiVersion === undefined) {
				this.apiVersion = message.meta.apiVersion;
				this.versionSupported = compareVersions(this.apiVersion, this.minApiVersion) >= 0;
				if (!this.versionSupported) {
					this.emit("versionRejected", this.apiVersion);
				}
			}

			const pending = this.pending.get(message.id as number);
			if (!pending) {
				return;
			}
			this.pending.delete(message.id as number);

			if (isJsonRpcSuccess(message)) {
				pending.resolve(message.result);
			} else {
				pending.reject(new MagdaRequestError(pending.method, message.error));
			}
			return;
		}

		if (message.method === "subscriptions.event") {
			this.emit("event", message.params as SubscriptionEventParams);
		}
	}

	private scheduleReconnect(): void {
		if (this.closing) {
			return;
		}
		this.clearReconnectTimer();
		this.reconnectTimer = setTimeout(() => {
			void this.attemptConnect();
		}, this.reconnectDelayMs);
	}

	private clearReconnectTimer(): void {
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = undefined;
		}
	}

	private rejectAllPending(reason: unknown): void {
		for (const pending of this.pending.values()) {
			pending.reject(reason);
		}
		this.pending.clear();
	}
}
