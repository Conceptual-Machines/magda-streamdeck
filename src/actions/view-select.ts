/**
 * Key, setting `view` session|arrange|mix. Uses the same accent colours as
 * MAGDA's footer buttons, active one lit.
 *
 * view.get and view.set are not registered on the remote API yet - see
 * docs/protocol.md. Presses will show the deck's alert until magda-core
 * exposes them.
 */

import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type ViewMode } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";
import { showRefusal } from "./refusal.js";

export type ViewSelectSettings = {
	view?: ViewMode;
};

const VIEW_LABELS: Record<ViewMode, string> = {
	session: "Session",
	arrange: "Arrange",
	mix: "Mix"
};

const ACTIVE_COLOUR = "#7048e8";

@action({ UUID: "com.magda.streamdeck.view-select" })
export class ViewSelectAction extends SingletonAction<ViewSelectSettings> {
	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent<ViewSelectSettings>): Promise<void> {
		await this.paint(ev.action, ev.payload.settings.view ?? "session");
	}

	override async onKeyDown(ev: KeyDownEvent<ViewSelectSettings>): Promise<void> {
		const view = ev.payload.settings.view ?? "session";
		try {
			await this.client.request(MAGDA_OPS.viewSet, { view });
			this.state.setView(view);
		} catch (error) {
			await showRefusal(this.state, ev.action, error);
		}
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			if (!instance.isKey()) {
				continue;
			}
			const settings = await instance.getSettings<ViewSelectSettings>();
			await this.paint(instance, settings.view ?? "session");
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }, view: ViewMode): Promise<void> {
		const { view: activeView, connected } = this.state.get();
		const svg = renderKeySvg({
			title: VIEW_LABELS[view],
			icon: view,
			accentColour: activeView === view ? ACTIVE_COLOUR : undefined,
			dimmed: !connected
		});
		await instance.setImage(svgToDataUri(svg));
	}
}
