import type { StepDirection, TrackSummary } from "./types.js";

/** The track a step lands on, wrapping at the ends; the first track when none is selected. */
export function targetTrack(
	tracks: TrackSummary[],
	currentTrackId: number | null,
	direction: StepDirection
): TrackSummary | undefined {
	if (tracks.length === 0) {
		return undefined;
	}
	const currentIndex = tracks.findIndex((track) => track.id === currentTrackId);
	if (currentIndex === -1) {
		return tracks[0];
	}
	const delta = direction === "next" ? 1 : -1;
	const nextIndex = (currentIndex + delta + tracks.length) % tracks.length;
	return tracks[nextIndex];
}
