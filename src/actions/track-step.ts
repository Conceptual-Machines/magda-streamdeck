/**
 * Key, setting `direction` prev|next. Paints the track it will land on, in
 * that track's colour, and moves the selection there on press.
 */

import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { targetTrack } from "../magda/track-target.js";
import {
	MAGDA_OPS,
	type SelectionState,
	type StepDirection,
	type TrackSummary,
	trackSelection
} from "../magda/types.js";
import { argbToCss, renderKeySvg, svgToDataUri } from "../render/key.js";
import { showRefusal } from "./refusal.js";

export type TrackStepSettings = {
	direction?: StepDirection;
};

@action({ UUID: "com.magda.streamdeck.track-step" })
export class TrackStepAction extends SingletonAction<TrackStepSettings> {
	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent<TrackStepSettings>): Promise<void> {
		await this.paint(ev.action, ev.payload.settings.direction ?? "next");
	}

	override async onKeyDown(ev: KeyDownEvent<TrackStepSettings>): Promise<void> {
		const direction = ev.payload.settings.direction ?? "next";
		try {
			// MAGDA pushes nothing when tracks are only reordered, so read the order now.
			this.state.setTracks(await this.client.request<TrackSummary[]>(MAGDA_OPS.tracksList));
			const { tracks, selection } = this.state.get();
			const target = targetTrack(tracks, selection?.trackId ?? null, direction);
			if (!target) {
				await ev.action.showAlert();
				return;
			}
			this.state.setSelection(
				await this.client.request<SelectionState>(MAGDA_OPS.selectionSet, trackSelection(target.id))
			);
		} catch (error) {
			await showRefusal(this.state, ev.action, error);
		}
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			if (!instance.isKey()) {
				continue;
			}
			const settings = await instance.getSettings<TrackStepSettings>();
			await this.paint(instance, settings.direction ?? "next");
		}
	}

	private async paint(instance: { setImage(image?: string): Promise<void> }, direction: StepDirection): Promise<void> {
		const { tracks, selection, connected } = this.state.get();
		const target = targetTrack(tracks, selection?.trackId ?? null, direction);
		const prefix = direction === "next" ? ">" : "<";
		const svg = renderKeySvg({
			title: target ? `${prefix} ${target.name}` : prefix,
			accentColour: target ? argbToCss(target.colourArgb) : undefined,
			dimmed: !connected
		});
		await instance.setImage(svgToDataUri(svg));
	}
}
