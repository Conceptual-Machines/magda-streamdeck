/**
 * Key, setting `direction` prev|next. Paints the focused device: MAGDA does
 * not say which one a step would land on (docs/protocol.md). Steps the selected track's top-level devices and racks only - it never
 * descends into a rack chain, matching MAGDA's focus rules.
 */

import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import type { MagdaSync } from "../magda/sync.js";
import { MAGDA_OPS, type FocusedState, type StepDirection } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";
import { showRefusal } from "./refusal.js";

export type DeviceStepSettings = {
	direction?: StepDirection;
};

@action({ UUID: "com.magda.streamdeck.device-step" })
export class DeviceStepAction extends SingletonAction<DeviceStepSettings> {
	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState,
		private readonly sync: MagdaSync
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent<DeviceStepSettings>): Promise<void> {
		this.sync.watchFocused(ev.action.id);
		await this.paint(ev.action, ev.payload.settings.direction ?? "next");
	}

	override onWillDisappear(ev: WillDisappearEvent<DeviceStepSettings>): void {
		this.sync.unwatchFocused(ev.action.id);
	}

	override async onKeyDown(ev: KeyDownEvent<DeviceStepSettings>): Promise<void> {
		const direction = ev.payload.settings.direction ?? "next";
		try {
			const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedCycleDevice, {
				direction: direction === "next" ? 1 : -1
			});
			this.state.setFocused(focused);
		} catch (error) {
			await showRefusal(this.state, ev.action, error);
		}
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			if (!instance.isKey()) {
				continue;
			}
			const settings = await instance.getSettings<DeviceStepSettings>();
			await this.paint(instance, settings.direction ?? "next");
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }, direction: StepDirection): Promise<void> {
		const { focused, connected } = this.state.get();
		const prefix = direction === "next" ? ">" : "<";
		const title = focused?.name ? `${prefix} ${focused.name}` : prefix;
		const svg = renderKeySvg({ title, dimmed: !connected });
		await instance.setImage(svgToDataUri(svg));
	}
}
