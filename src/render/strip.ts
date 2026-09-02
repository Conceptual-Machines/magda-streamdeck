/**
 * Touch strip feedback per dial, using the $B1 layout (icon, title, value, bar)
 * declared in the manifest. Custom layout only if $B1 proves too cramped.
 */

import type { FeedbackPayload } from "@elgato/streamdeck";

export interface StripRenderOptions {
	macroName: string;
	value: number;
	minValue?: number;
	maxValue?: number;
}

export function renderMacroFeedback(options: StripRenderOptions): FeedbackPayload {
	const { macroName, value, minValue = 0, maxValue = 127 } = options;
	const range = Math.max(1, maxValue - minValue);
	const ratio = Math.min(1, Math.max(0, (value - minValue) / range));

	return {
		title: macroName,
		value: `${Math.round(value)}`,
		indicator: Math.round(ratio * 100)
	};
}

export function renderEmptyMacroFeedback(): FeedbackPayload {
	return {
		title: "-",
		value: "",
		indicator: 0
	};
}
