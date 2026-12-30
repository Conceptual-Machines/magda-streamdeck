/** Key: metronome. */

import { action, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type TransportState } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";
import { showRefusal } from "./refusal.js";

@action({ UUID: "com.magda.streamdeck.click" })
export class ClickAction extends SingletonAction {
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

	override async onKeyDown(): Promise<void> {
		const enabled = !(this.state.get().transport?.metronomeEnabled ?? false);
		try {
			this.state.setTransport(
				await this.client.request<TransportState>(MAGDA_OPS.transportSetMetronomeEnabled, { enabled })
			);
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
		const { transport, connected } = this.state.get();
		const svg = renderKeySvg({
			title: "Click",
			icon: "metronome",
			accentColour: transport?.metronomeEnabled ? "#f08c00" : undefined,
			dimmed: !connected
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
