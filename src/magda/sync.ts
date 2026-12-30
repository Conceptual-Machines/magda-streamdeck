/**
 * Keeps MagdaState current: subscription events for transport, selection and
 * tracks, and a poll for the focused device, which MAGDA does not push.
 */

import type { Logger, MagdaClient } from "./client.js";
import type { MagdaState } from "./state.js";
import {
	type FocusedState,
	MAGDA_OPS,
	type SelectionState,
	type SubscriptionEventParams,
	type TrackSummary,
	type TransportState
} from "./types.js";

/** Four reads a second, of the 50 requests a second MAGDA allows a connection. */
const FOCUSED_POLL_MS = 250;

export class MagdaSync {
	private readonly watchers = new Set<string>();
	private pollTimer: ReturnType<typeof setInterval> | undefined;
	private readingFocused = false;

	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState,
		private readonly logger: Logger,
		private readonly pollMs: number = FOCUSED_POLL_MS
	) {
		client.on("open", () => {
			state.setApiVersionSupported(true);
			state.setConnected(true);
			this.updatePolling();
		});
		client.on("close", () => {
			state.setConnected(false);
			this.updatePolling();
		});
		client.on("versionRejected", () => state.setApiVersionSupported(false));
		client.on("event", (event) => this.apply(event));
	}

	/** Polls the focused device while at least one key or dial on the deck shows it. */
	watchFocused(actionId: string): void {
		this.watchers.add(actionId);
		this.updatePolling();
	}

	unwatchFocused(actionId: string): void {
		this.watchers.delete(actionId);
		this.updatePolling();
	}

	private apply(event: SubscriptionEventParams): void {
		switch (event.topic) {
			case "transport":
				this.state.setTransport(event.payload as TransportState);
				break;
			case "selection":
				this.state.setSelection(event.payload as SelectionState);
				break;
			case "tracks":
				// A delta lists added tracks without their position, so read the whole list again.
				if (event.type === "snapshot") {
					this.state.setTracks(event.payload as TrackSummary[]);
				} else {
					void this.readTracks();
				}
				break;
		}
	}

	private async readTracks(): Promise<void> {
		try {
			this.state.setTracks(await this.client.request<TrackSummary[]>(MAGDA_OPS.tracksList));
		} catch (error) {
			this.logger.warn(`Could not read tracks: ${(error as Error).message}`);
		}
	}

	private async readFocused(): Promise<void> {
		if (this.readingFocused) {
			return;
		}
		this.readingFocused = true;
		const readFrom = this.state.focusedEpoch;
		try {
			const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedGet);
			// A write that began or ended meanwhile makes this reading out of date.
			if (this.state.focusedEpoch === readFrom) {
				this.state.setFocused(focused);
			}
		} catch (error) {
			this.logger.debug(`Could not read the focused device: ${(error as Error).message}`);
		} finally {
			this.readingFocused = false;
		}
	}

	private updatePolling(): void {
		const wanted = this.client.connected && this.watchers.size > 0;
		if (wanted && !this.pollTimer) {
			void this.readFocused();
			this.pollTimer = setInterval(() => void this.readFocused(), this.pollMs);
		} else if (!wanted && this.pollTimer) {
			clearInterval(this.pollTimer);
			this.pollTimer = undefined;
		}
	}
}
