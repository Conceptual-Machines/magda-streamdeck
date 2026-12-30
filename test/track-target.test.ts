import { describe, expect, it } from "vitest";

import { targetTrack } from "../src/magda/track-target.js";
import { argbToCss } from "../src/render/key.js";

const tracks = [0, 1, 2].map((id) => ({ id, name: `Track ${id}`, colourArgb: 0 }));

describe("targetTrack", () => {
	it("steps from track 0, whose id is falsy", () => {
		expect(targetTrack(tracks, 0, "next")?.id).toBe(1);
		expect(targetTrack(tracks, 0, "prev")?.id).toBe(2);
	});

	it("starts at the first track when none is selected", () => {
		expect(targetTrack(tracks, null, "next")?.id).toBe(0);
		expect(targetTrack([], null, "next")).toBeUndefined();
	});
});

describe("argbToCss", () => {
	it("drops the alpha and keeps leading zeros", () => {
		expect(argbToCss(0xff00a0ff)).toBe("#00a0ff");
	});
});
