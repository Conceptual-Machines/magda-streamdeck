/**
 * Single in-memory mirror of transport, selection, focused device, and tracks.
 * Actions read from this instead of calling MAGDA on every paint; the client
 * updates it from subscription events (and from request results, until pushed
 * events exist for everything - see docs/protocol.md).
 */

import { EventEmitter } from "node:events";

import type { FocusedState, SelectionState, TrackSummary, TransportState, ViewMode } from "./types.js";

export interface MagdaStateSnapshot {
	connected: boolean;
	apiVersionSupported: boolean;
	transport?: TransportState;
	selection?: SelectionState;
	focused?: FocusedState;
	tracks: TrackSummary[];
	/** Set once view.get exists server-side; see docs/protocol.md. */
	view?: ViewMode;
}

const INITIAL_SNAPSHOT: MagdaStateSnapshot = {
	connected: false,
	apiVersionSupported: true,
	tracks: []
};

// Declaration merging gives `on` a typed overload without widening
// EventEmitter's own signature; it does not add fields, so it is safe here.
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export declare interface MagdaState {
	on(event: "change", listener: (snapshot: Readonly<MagdaStateSnapshot>) => void): this;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MagdaState extends EventEmitter {
	private snapshot: MagdaStateSnapshot = INITIAL_SNAPSHOT;

	get(): Readonly<MagdaStateSnapshot> {
		return this.snapshot;
	}

	setConnected(connected: boolean): void {
		this.update({ connected });
	}

	setApiVersionSupported(apiVersionSupported: boolean): void {
		this.update({ apiVersionSupported });
	}

	setTransport(transport: TransportState): void {
		this.update({ transport });
	}

	setSelection(selection: SelectionState): void {
		this.update({ selection });
	}

	setFocused(focused: FocusedState): void {
		this.update({ focused });
	}

	setTracks(tracks: TrackSummary[]): void {
		this.update({ tracks });
	}

	setView(view: ViewMode): void {
		this.update({ view });
	}

	private update(partial: Partial<MagdaStateSnapshot>): void {
		this.snapshot = { ...this.snapshot, ...partial };
		this.emit("change", this.snapshot);
	}
}
