/**
 * Writes macro values for the dials. A dial turns faster than MAGDA answers, and
 * MAGDA allows a connection 8 requests in flight and 50 a second, so each macro
 * has at most one write in flight and only the newest value waits behind it.
 */

import type { MagdaClient } from "./client.js";
import type { MagdaState } from "./state.js";
import { type FocusedState, MAGDA_OPS } from "./types.js";

/** Where MAGDA starts every macro. The API does not report it (docs/protocol.md). */
export const MACRO_DEFAULT = 0.5;

interface Write {
	/** The newest value not sent yet. */
	waiting?: number;
	done: Promise<void>;
}

export class MacroWriter {
	private readonly writes = new Map<number, Write>();

	constructor(
		private readonly client: Pick<MagdaClient, "request">,
		private readonly state: MagdaState
	) {}

	/** Shows `value` at once and sends it. When MAGDA refuses, puts the old value back and rejects. */
	set(index: number, value: number): Promise<void> {
		const clamped = Math.min(1, Math.max(0, value));
		const before = this.valueOf(index);
		this.state.setMacroValue(index, clamped);

		const active = this.writes.get(index);
		if (active) {
			active.waiting = clamped;
			return active.done;
		}
		const write: Write = { waiting: clamped, done: Promise.resolve() };
		this.writes.set(index, write);
		this.state.holdFocused();
		write.done = this.drain(index, write, before);
		return write.done;
	}

	private valueOf(index: number): number | undefined {
		return this.state.get().focused?.macros.find((macro) => macro.index === index)?.value;
	}

	private async drain(index: number, write: Write, before: number | undefined): Promise<void> {
		let latest: FocusedState | undefined;
		try {
			while (write.waiting !== undefined) {
				const value = write.waiting;
				write.waiting = undefined;
				latest = await this.client.request<FocusedState>(MAGDA_OPS.focusedSetMacro, { index, value });
			}
		} catch (error) {
			const confirmed = latest?.macros.find((macro) => macro.index === index)?.value ?? before;
			if (confirmed !== undefined) {
				this.state.setMacroValue(index, confirmed);
			}
			throw error;
		} finally {
			this.writes.delete(index);
			this.state.releaseFocused(latest);
		}
	}
}
