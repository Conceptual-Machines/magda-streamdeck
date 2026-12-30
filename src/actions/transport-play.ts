/**
 * Key: toggles play/stop. Long-press returns to the start.
 */

import { action, type KeyDownEvent, type KeyUpEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type TransportState } from "../magda/types.js";
import { renderKeySvg, renderStatusKeySvg, svgToDataUri } from "../render/key.js";
import { showRefusal } from "./refusal.js";

const LONG_PRESS_MS = 400;

@action({ UUID: "com.magda.streamdeck.transport-play" })
export class TransportPlayAction extends SingletonAction {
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
			void this.returnToStart();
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
		await this.toggle();
	}

	private async toggle(): Promise<void> {
		const { transport } = this.state.get();
		try {
			this.state.setTransport(
				await this.client.request<TransportState>(
					transport?.playing ? MAGDA_OPS.transportStop : MAGDA_OPS.transportPlay
				)
			);
		} catch (error) {
			await this.showRefusalOnAll(error);
		}
	}

	private async returnToStart(): Promise<void> {
		try {
			await this.client.request(MAGDA_OPS.transportSeek, { positionBeats: 0 });
		} catch (error) {
			await this.showRefusalOnAll(error);
		}
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			await this.paint(instance);
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }): Promise<void> {
		const { transport, connected, apiVersionSupported } = this.state.get();
		const playing = transport?.playing ?? false;
		const status = renderStatusKeySvg(connected, apiVersionSupported);
		const svg = status ?? renderKeySvg({
			title: playing ? "Stop" : "Play",
			icon: playing ? "stop" : "play",
			accentColour: playing ? "#2f9e44" : undefined
		});
		await instance.setImage(svgToDataUri(svg));
	}

	private async showRefusalOnAll(error: unknown): Promise<void> {
		for (const instance of this.actions) {
			if (instance.isKey()) {
				await showRefusal(this.state, instance, error);
			}
		}
	}
}
