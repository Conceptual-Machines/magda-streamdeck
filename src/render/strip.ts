/**
 * Touch strip feedback per dial, using the $B1 layout (icon, title, value, bar)
 * declared in the manifest. Custom layout only if $B1 proves too cramped.
 */

import type { FeedbackPayload } from "@elgato/streamdeck";

export interface StripRenderOptions {
	macroName: string;
	/** Normalized, 0 to 1. */
	value: number;
}

export function renderMacroFeedback(options: StripRenderOptions): FeedbackPayload {
	const percent = Math.round(Math.min(1, Math.max(0, options.value)) * 100);
	return {
		title: options.macroName,
		value: `${percent}%`,
		indicator: percent
	};
}

/** A dial with nothing to turn; `title` says why when there is a reason to give. */
export function renderEmptyMacroFeedback(title = "-"): FeedbackPayload {
	return {
		title,
		value: "",
		indicator: 0
	};
}
