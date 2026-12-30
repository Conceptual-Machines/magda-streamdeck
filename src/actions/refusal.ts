/** Tells the user on the key itself when MAGDA refuses a press. */

import { MagdaRequestError } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { renderKeySvg, svgToDataUri } from "../render/key.js";

export const NOTICE_MS = 4000;

export interface KeyFace {
	showAlert(): Promise<void>;
	setImage(image?: string): Promise<void>;
}

/** Flashes the alert, then says for a while what the user can do about it, if anything. */
export async function showRefusal(state: MagdaState, key: KeyFace, error?: unknown): Promise<void> {
	await key.showAlert();
	const notice = noticeFor(error);
	if (notice) {
		await key.setImage(svgToDataUri(renderKeySvg({ title: notice, accentColour: "#c2410c" })));
		setTimeout(() => state.repaint(), NOTICE_MS);
	}
}

function noticeFor(error: unknown): string | undefined {
	if (!(error instanceof MagdaRequestError)) {
		return undefined;
	}
	if (error.permissionDenied) {
		return "Allow in MAGDA";
	}
	return error.methodMissing ? "Update MAGDA" : undefined;
}
