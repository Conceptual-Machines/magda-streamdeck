/**
 * Key: toggles play/stop. Long-press returns to the start.
 */

import { action, type KeyDownEvent, type KeyUpEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type TransportState } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";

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
		if (this.client.connected) {
			await this.refresh();
		}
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
			await this.client.request(transport?.playing ? MAGDA_OPS.transportStop : MAGDA_OPS.transportPlay);
			await this.refresh();
		} catch {
			await this.showAlertOnAll();
		}
	}

	private async returnToStart(): Promise<void> {
		try {
			await this.client.request(MAGDA_OPS.transportSeek, { positionSeconds: 0 });
		} catch {
			await this.showAlertOnAll();
		}
	}

	private async refresh(): Promise<void> {
		const result = await this.client.request<TransportState>(MAGDA_OPS.transportGet);
		this.state.setTransport(result);
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			await this.paint(instance);
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }): Promise<void> {
		const { transport, connected } = this.state.get();
		const playing = transport?.playing ?? false;
		const svg = renderKeySvg({
			title: playing ? "Stop" : "Play",
			accentColour: playing ? "#2f9e44" : undefined,
			dimmed: !connected
		});
		await instance.setImage(svgToDataUri(svg));
	}

	private async showAlertOnAll(): Promise<void> {
		for (const instance of this.actions) {
			if (instance.isKey()) {
				await instance.showAlert();
			}
		}
	}
}
