/** Tells the user on the key itself when MAGDA refuses a press. */

import { MagdaRequestError } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";

export const DENIED_KEY_MS = 4000;

export interface KeyFace {
	showAlert(): Promise<void>;
	setImage(image?: string): Promise<void>;
}

/** Flashes the alert; if a permission is missing, the key then reads "Allow in MAGDA" for a while. */
export async function showRefusal(state: MagdaState, key: KeyFace, error?: unknown): Promise<void> {
	await key.showAlert();
	if (error instanceof MagdaRequestError && error.permissionDenied) {
		await key.setImage(svgToDataUri(renderKeySvg({ title: "Allow in MAGDA", accentColour: "#c2410c" })));
		setTimeout(() => state.repaint(), DENIED_KEY_MS);
	}
}
