/**
 * SVG key images, built at runtime. 144x144 logical, so one renderer serves
 * every deck resolution. No PNG per state; the plugin owns every pixel.
 */

const CANVAS = 144;
const OFFLINE_COLOUR = "#1a1a1e";
const DEFAULT_COLOUR = "#3a3a3a";

export interface KeyRenderOptions {
	title: string;
	/** Track or accent colour, as a CSS colour string. */
	accentColour?: string;
	/** Dims the key, used while MAGDA is disconnected or the action is ungranted. */
	dimmed?: boolean;
}

export function renderKeySvg(options: KeyRenderOptions): string {
	const { title, accentColour = DEFAULT_COLOUR, dimmed = false } = options;
	const opacity = dimmed ? 0.35 : 1;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">`,
		`<rect width="${CANVAS}" height="${CANVAS}" rx="16" fill="${accentColour}" opacity="${opacity}" />`,
		`<text x="${CANVAS / 2}" y="${CANVAS - 20}" text-anchor="middle" font-family="sans-serif" font-size="18" `,
		`fill="#ffffff" opacity="${opacity}">${escapeXml(truncateTitle(title))}</text>`,
		"</svg>"
	].join("");
}

/** What the Play key shows instead of itself when MAGDA cannot be driven; undefined when it can. */
export function renderStatusKeySvg(connected: boolean, apiVersionSupported: boolean): string | undefined {
	if (connected && apiVersionSupported) {
		return undefined;
	}
	const title = connected ? "Update MAGDA" : "MAGDA offline";
	return renderKeySvg({ title, accentColour: OFFLINE_COLOUR, dimmed: true });
}

/** MAGDA's 0xAARRGGBB as a CSS colour; the alpha is dropped, since keys are opaque. */
export function argbToCss(argb: number): string {
	return `#${(argb & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** Encodes an SVG string as a data URI accepted by Action.setImage. */
export function svgToDataUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const MAX_TITLE_LENGTH = 14;

/** Titles are ASCII-safe and truncated to fit; the deck never wraps them. */
function truncateTitle(title: string): string {
	const ascii = title.replace(/[^\x20-\x7e]/g, "");
	if (ascii.length <= MAX_TITLE_LENGTH) {
		return ascii;
	}
	return `${ascii.slice(0, MAX_TITLE_LENGTH - 1)}...`;
}

function escapeXml(value: string): string {
	return value.replace(/[&<>"']/g, (char) => {
		switch (char) {
			case "&":
				return "&amp;";
			case "<":
				return "&lt;";
			case ">":
				return "&gt;";
			case '"':
				return "&quot;";
			default:
				return "&apos;";
		}
	});
}
