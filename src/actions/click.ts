/**
 * Key: metronome.
 *
 * transport.setClickEnabled does not exist yet, and transport.get does not
 * report click state yet - see docs/protocol.md. Presses will show the
 * deck's alert until magda-core exposes them.
 */

import { action, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS } from "../magda/types.js";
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
		const clickEnabled = this.state.get().transport?.clickEnabled ?? false;
		try {
			await this.client.request(MAGDA_OPS.transportSetClickEnabled, { clickEnabled: !clickEnabled });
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
			accentColour: transport?.clickEnabled ? "#f08c00" : undefined,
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
