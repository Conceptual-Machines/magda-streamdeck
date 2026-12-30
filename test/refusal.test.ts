import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTICE_MS, showRefusal } from "../src/actions/refusal.js";
import { MagdaRequestError } from "../src/magda/client.js";
import { MagdaState } from "../src/magda/state.js";
import { METHOD_NOT_FOUND, PERMISSION_DENIED } from "../src/magda/types.js";

describe("showRefusal", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	const press = async (error: unknown) => {
		const state = new MagdaState();
		const repainted = vi.fn();
		state.on("change", repainted);
		const key = { showAlert: vi.fn(async () => undefined), setImage: vi.fn(async (_image?: string) => undefined) };
		await showRefusal(state, key, error);
		return { key, repainted };
	};

	it("names the missing permission on the key, then restores it", async () => {
		const { key, repainted } = await press(new MagdaRequestError("transport.play", { code: PERMISSION_DENIED, message: "no" }));
		expect(key.showAlert).toHaveBeenCalledOnce();
		const image = key.setImage.mock.calls[0]?.[0] ?? "";
		expect(Buffer.from(image.split(",")[1] ?? "", "base64").toString()).toContain("Allow in MAGDA");
		expect(repainted).not.toHaveBeenCalled();
		vi.advanceTimersByTime(NOTICE_MS);
		expect(repainted).toHaveBeenCalledOnce();
	});

	it("asks for an update when this MAGDA lacks the operation", async () => {
		const { key } = await press(new MagdaRequestError("view.set", { code: METHOD_NOT_FOUND, message: "no" }));
		const image = key.setImage.mock.calls[0]?.[0] ?? "";
		expect(Buffer.from(image.split(",")[1] ?? "", "base64").toString()).toContain("Update MAGDA");
	});

	it("only alerts for any other failure", async () => {
		const { key } = await press(new Error("Not connected to MAGDA"));
		expect(key.showAlert).toHaveBeenCalledOnce();
		expect(key.setImage).not.toHaveBeenCalled();
	});
});
