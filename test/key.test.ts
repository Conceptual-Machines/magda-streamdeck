import { describe, expect, it } from "vitest";

import { renderKeySvg } from "../src/render/key.js";

describe("renderKeySvg", () => {
	it("draws the icon and label in dark ink on a bright track colour, white on a dark one", () => {
		expect(renderKeySvg({ title: "Bass", icon: "next", accentColour: "#ffe066" })).toContain('stroke="#14161a"');
		expect(renderKeySvg({ title: "Bass", icon: "next", accentColour: "#1c3a7e" })).toContain('stroke="#ffffff"');
	});
});
