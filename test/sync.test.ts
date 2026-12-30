import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MagdaClient } from "../src/magda/client.js";
import { MacroWriter } from "../src/magda/macro-writer.js";
import { MagdaState } from "../src/magda/state.js";
import { MagdaSync } from "../src/magda/sync.js";
import type { FocusedState } from "../src/magda/types.js";

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

function focused(name: string, value = 0.5): FocusedState {
	return { hasFocus: true, name, macros: [{ index: 0, name: "Cutoff", value }] };
}

const track = (id: number, name: string) => ({ id, name, colourArgb: 0xff112233 });

class FakeClient extends EventEmitter {
	connected = false;
	request = vi.fn<(method: string, params?: unknown) => Promise<unknown>>();

	open(): void {
		this.connected = true;
		this.emit("open");
	}

	event(topic: string, type: string, payload: unknown): void {
		this.emit("event", { topic, type, revision: 1, payload });
	}
}

describe("MagdaSync", () => {
	let client: FakeClient;
	let state: MagdaState;
	let sync: MagdaSync;

	beforeEach(() => {
		vi.useFakeTimers();
		client = new FakeClient();
		client.request.mockResolvedValue(focused("Synth"));
		state = new MagdaState();
		sync = new MagdaSync(client as unknown as MagdaClient, state, logger, 100);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("mirrors transport and selection events", () => {
		client.event("transport", "delta", { playing: true, recording: false, loopEnabled: false, positionBeats: 4 });
		client.event("selection", "snapshot", { trackId: 3 });
		expect(state.get().transport?.playing).toBe(true);
		expect(state.get().selection?.trackId).toBe(3);
	});

	it("takes a tracks snapshot as is and reads the list again on a delta", async () => {
		client.event("tracks", "snapshot", [track(1, "Drums")]);
		expect(state.get().tracks.map((t) => t.name)).toEqual(["Drums"]);

		client.request.mockResolvedValue([track(2, "Bass"), track(1, "Drums")]);
		client.event("tracks", "delta", { added: [track(2, "Bass")], updated: [], removed: [] });
		await vi.advanceTimersByTimeAsync(0);
		expect(client.request).toHaveBeenCalledWith("tracks.list");
		expect(state.get().tracks.map((t) => t.name)).toEqual(["Bass", "Drums"]);
	});

	it("polls the focused device only while connected and shown on the deck", async () => {
		client.open();
		await vi.advanceTimersByTimeAsync(500);
		expect(client.request).not.toHaveBeenCalled();

		sync.watchFocused("dial-1");
		await vi.advanceTimersByTimeAsync(0);
		expect(state.get().focused?.name).toBe("Synth");
		client.request.mockResolvedValue(focused("Delay"));
		await vi.advanceTimersByTimeAsync(100);
		expect(state.get().focused?.name).toBe("Delay");

		sync.unwatchFocused("dial-1");
		client.request.mockClear();
		await vi.advanceTimersByTimeAsync(500);
		expect(client.request).not.toHaveBeenCalled();
	});

	it("stops polling once MAGDA pushes the focused device, and starts again after a reconnect", async () => {
		sync.watchFocused("dial-1");
		client.open();
		client.event("focused", "snapshot", focused("Delay"));
		await vi.advanceTimersByTimeAsync(0);
		// The poll that was already under way answers "Synth", which is older.
		expect(state.get().focused?.name).toBe("Delay");
		client.request.mockClear();
		await vi.advanceTimersByTimeAsync(500);
		expect(client.request).not.toHaveBeenCalled();

		client.connected = false;
		client.emit("close");
		client.open();
		await vi.advanceTimersByTimeAsync(0);
		expect(client.request).toHaveBeenCalledWith("focused.get");
	});

	it("mirrors the view", () => {
		client.event("view", "snapshot", { view: "mix" });
		expect(state.get().view).toBe("mix");
	});

	it("applies a push that came during a refused macro write", async () => {
		state.setFocused(focused("Synth", 0.1));
		let refuse: (reason: Error) => void = () => undefined;
		client.request.mockImplementationOnce(() => new Promise((_resolve, reject) => (refuse = reject)));
		const write = new MacroWriter(client as unknown as MagdaClient, state).set(0, 0.8);
		client.event("focused", "delta", focused("Delay", 0.3));
		expect(state.get().focused?.name).toBe("Synth");
		refuse(new Error("denied"));
		await expect(write).rejects.toThrow("denied");
		expect(state.get().focused?.name).toBe("Delay");
	});

	it("drops a focused reading that a macro write overtook", async () => {
		client.open();
		sync.watchFocused("dial-1");
		await vi.advanceTimersByTimeAsync(0);

		let answerPoll: (value: unknown) => void = () => undefined;
		client.request.mockImplementationOnce(() => new Promise((resolve) => (answerPoll = resolve)));
		await vi.advanceTimersByTimeAsync(100);

		client.request.mockResolvedValue(focused("Synth", 0.8));
		await new MacroWriter(client as unknown as MagdaClient, state).set(0, 0.8);
		answerPoll(focused("Synth", 0.5));
		await vi.advanceTimersByTimeAsync(0);
		expect(state.get().focused?.macros[0]?.value).toBe(0.8);
	});

	it("does not announce a reading that changed nothing", async () => {
		client.open();
		sync.watchFocused("dial-1");
		await vi.advanceTimersByTimeAsync(0);
		const changed = vi.fn();
		state.on("change", changed);
		await vi.advanceTimersByTimeAsync(500);
		expect(changed).not.toHaveBeenCalled();
	});
});

describe("MacroWriter", () => {
	it("sends one write at a time and skips to the newest value", async () => {
		const state = new MagdaState();
		state.setFocused(focused("Synth", 0.1));
		const answers: (() => void)[] = [];
		const sent: number[] = [];
		const request = vi.fn((_method: string, params?: unknown) => {
			const { value } = params as { value: number };
			sent.push(value);
			return new Promise((resolve) => answers.push(() => resolve(focused("Synth", value))));
		});
		const writer = new MacroWriter({ request } as unknown as MagdaClient, state);

		const done = Promise.all([writer.set(0, 0.2), writer.set(0, 0.3), writer.set(0, 1.4)]);
		expect(sent).toEqual([0.2]);
		expect(state.get().focused?.macros[0]?.value).toBe(1);
		answers[0]?.();
		await vi.waitFor(() => expect(sent).toEqual([0.2, 1]));
		answers[1]?.();
		await done;
		expect(state.get().focused?.macros[0]?.value).toBe(1);
	});

	it("puts the old value back when MAGDA refuses", async () => {
		const state = new MagdaState();
		state.setFocused(focused("Synth", 0.1));
		const request = vi.fn().mockRejectedValue(new Error("denied"));
		const writer = new MacroWriter({ request } as unknown as MagdaClient, state);
		await expect(writer.set(0, 0.9)).rejects.toThrow("denied");
		expect(state.get().focused?.macros[0]?.value).toBe(0.1);
		state.setFocused(focused("Synth", 0.4));
		expect(state.get().focused?.macros[0]?.value).toBe(0.4);
	});
});
