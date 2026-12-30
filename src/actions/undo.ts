/**
 * Key: undo. Long-press redoes instead. Shows the deck's alert when there is
 * nothing to undo or redo.
 */

import { action, type KeyDownEvent, type KeyUpEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";
import { type KeyFace, showRefusal } from "./refusal.js";

const LONG_PRESS_MS = 400;

@action({ UUID: "com.magda.streamdeck.undo" })
export class UndoAction extends SingletonAction {
	private readonly pressTimers = new Map<string, ReturnType<typeof setTimeout>>();
	private readonly longPressed = new Set<string>();

	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent): Promise<void> {
		await this.paint(ev.action);
	}

	override onKeyDown(ev: KeyDownEvent): void {
		const id = ev.action.id;
		this.longPressed.delete(id);
		const timer = setTimeout(() => {
			this.longPressed.add(id);
			void this.run(MAGDA_OPS.historyRedo, ev.action);
		}, LONG_PRESS_MS);
		this.pressTimers.set(id, timer);
	}

	override async onKeyUp(ev: KeyUpEvent): Promise<void> {
		const id = ev.action.id;
		const timer = this.pressTimers.get(id);
		if (timer) {
			clearTimeout(timer);
			this.pressTimers.delete(id);
		}
		if (this.longPressed.delete(id)) {
			return;
		}
		await this.run(MAGDA_OPS.historyUndo, ev.action);
	}

	private async run(op: string, instance: KeyFace & { showOk?(): Promise<void> }): Promise<void> {
		try {
			// Without anyAuthor MAGDA only undoes this client's own steps, not the user's.
			await this.client.request(op, { anyAuthor: true });
			await instance.showOk?.();
		} catch (error) {
			await showRefusal(this.state, instance, error);
		}
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			await this.paint(instance);
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }): Promise<void> {
		const svg = renderKeySvg({ title: "Undo", icon: "undo", dimmed: !this.state.get().connected });
		await instance.setImage(svgToDataUri(svg));
	}
}
