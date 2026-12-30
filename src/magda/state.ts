/**
 * Single in-memory mirror of transport, selection, focused device, and tracks.
 * Actions read from this instead of calling MAGDA on every paint; MagdaSync
 * and the actions' own request results keep it current.
 */

import { EventEmitter } from "node:events";
import { isDeepStrictEqual } from "node:util";

import type { FocusedState, SelectionState, TrackSummary, TransportState } from "./types.js";

export interface MagdaStateSnapshot {
	connected: boolean;
	apiVersionSupported: boolean;
	transport?: TransportState;
	selection?: SelectionState;
	focused?: FocusedState;
	tracks: TrackSummary[];
	/** Unknown until MAGDA pushes it; older builds never do. */
	view?: string;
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
	private focusedHolds = 0;
	private heldBack: FocusedState | undefined;
	private epoch = 0;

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

	/** Held back while a dial is writing, so an older reading never moves its value back. */
	setFocused(focused: FocusedState): void {
		if (this.focusedHolds === 0) {
			this.update({ focused });
		} else {
			this.heldBack = focused;
		}
	}

	/** Moves one macro ahead of MAGDA's answer. */
	setMacroValue(index: number, value: number): void {
		const { focused } = this.snapshot;
		if (focused) {
			const macros = focused.macros.map((macro) => (macro.index === index ? { ...macro, value } : macro));
			this.update({ focused: { ...focused, macros } });
		}
	}

	/** Changes whenever a dial starts or finishes writing. */
	get focusedEpoch(): number {
		return this.epoch;
	}

	holdFocused(): void {
		this.focusedHolds += 1;
		this.epoch += 1;
	}

	/** Ends one hold. The newest state, `focused` when given, applies once no other dial is writing. */
	releaseFocused(focused?: FocusedState): void {
		this.focusedHolds -= 1;
		this.epoch += 1;
		const newest = focused ?? this.heldBack;
		this.heldBack = undefined;
		if (newest) {
			this.setFocused(newest);
		}
	}

	setTracks(tracks: TrackSummary[]): void {
		this.update({ tracks });
	}

	setView(view: string): void {
		this.update({ view });
	}

	/** Makes every key draw itself again, to clear a notice drawn over it. */
	repaint(): void {
		this.emit("change", this.snapshot);
	}

	/** Emits only on a real difference: every change repaints every key. */
	private update(partial: Partial<MagdaStateSnapshot>): void {
		const changed = (Object.keys(partial) as (keyof MagdaStateSnapshot)[]).some(
			(key) => !isDeepStrictEqual(this.snapshot[key], partial[key])
		);
		if (!changed) {
			return;
		}
		this.snapshot = { ...this.snapshot, ...partial };
		this.emit("change", this.snapshot);
	}
}
