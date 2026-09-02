/**
 * Key, setting `direction` prev|next. Paints the track it will land on, in
 * that track's colour, and moves the selection there on press.
 */

import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type SelectionState, type StepDirection, type TrackSummary } from "../magda/types.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";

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
		if (this.client.connected) {
			await this.refresh();
		}
	}

	override async onKeyDown(ev: KeyDownEvent<TrackStepSettings>): Promise<void> {
		const direction = ev.payload.settings.direction ?? "next";
		const target = targetTrack(this.state.get().tracks, this.state.get().selection?.trackId ?? null, direction);
		if (!target) {
			await ev.action.showAlert();
			return;
		}
		try {
			await this.client.request(MAGDA_OPS.selectionSet, { trackId: target.id });
			this.state.setSelection({ trackId: target.id } satisfies SelectionState);
		} catch {
			await ev.action.showAlert();
		}
	}

	private async refresh(): Promise<void> {
		const [tracks, selection] = await Promise.all([
			this.client.request<TrackSummary[]>(MAGDA_OPS.tracksList),
			this.client.request<SelectionState>(MAGDA_OPS.selectionGet)
		]);
		this.state.setTracks(tracks);
		this.state.setSelection(selection);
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
			accentColour: target?.colour,
			dimmed: !connected
		});
		await instance.setImage(svgToDataUri(svg));
	}
}

export function targetTrack(
	tracks: TrackSummary[],
	currentTrackId: string | null,
	direction: StepDirection
): TrackSummary | undefined {
	if (tracks.length === 0) {
		return undefined;
	}
	const currentIndex = currentTrackId ? tracks.findIndex((track) => track.id === currentTrackId) : -1;
	if (currentIndex === -1) {
		return tracks[0];
	}
	const delta = direction === "next" ? 1 : -1;
	const nextIndex = (currentIndex + delta + tracks.length) % tracks.length;
	return tracks[nextIndex];
}
