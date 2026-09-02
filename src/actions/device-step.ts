/**
 * Key, setting `direction` prev|next. Paints the device it will land on.
 * Steps the selected track's top-level devices and racks only - it never
 * descends into a rack chain, matching MAGDA's focus rules.
 */

import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type FocusedState, type StepDirection } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";

export type DeviceStepSettings = {
	direction?: StepDirection;
};

@action({ UUID: "com.magda.streamdeck.device-step" })
export class DeviceStepAction extends SingletonAction<DeviceStepSettings> {
	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent<DeviceStepSettings>): Promise<void> {
		await this.paint(ev.action, ev.payload.settings.direction ?? "next");
		if (this.client.connected) {
			await this.refresh();
		}
	}

	override async onKeyDown(ev: KeyDownEvent<DeviceStepSettings>): Promise<void> {
		const direction = ev.payload.settings.direction ?? "next";
		try {
			const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedCycleDevice, { direction });
			this.state.setFocused(focused);
		} catch {
			await ev.action.showAlert();
		}
	}

	private async refresh(): Promise<void> {
		const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedGet);
		this.state.setFocused(focused);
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
		const title = focused?.deviceName ? `${prefix} ${focused.deviceName}` : prefix;
		const svg = renderKeySvg({ title, dimmed: !connected });
		await instance.setImage(svgToDataUri(svg));
	}
}
