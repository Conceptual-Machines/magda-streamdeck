/**
 * SVG key images, built at runtime. 144x144 logical, so one renderer serves
 * every deck resolution. No PNG per state; the plugin owns every pixel.
 */

import { KEY_ICONS, type KeyIcon } from "./icons.js";

const CANVAS = 144;
const OFFLINE_COLOUR = "#1a1a1e";
const DEFAULT_COLOUR = "#4a5262";
const LIGHT_INK = "#ffffff";
const DARK_INK = "#14161a";

export interface KeyRenderOptions {
	title: string;
	icon?: KeyIcon;
	/** Track or accent colour, as #rrggbb. */
	accentColour?: string;
	/** Dims the key, used while MAGDA is disconnected or the action is ungranted. */
	dimmed?: boolean;
}

export function renderKeySvg(options: KeyRenderOptions): string {
	const { title, icon, accentColour = DEFAULT_COLOUR, dimmed = false } = options;
	const opacity = dimmed ? 0.35 : 1;
	const ink = inkFor(accentColour);
	const label = truncateTitle(title);
	const middle = CANVAS / 2;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">`,
		`<rect width="${CANVAS}" height="${CANVAS}" rx="16" fill="${accentColour}" opacity="${opacity}" />`,
		icon
			? `<g transform="translate(${middle} 56)" opacity="${opacity}">${KEY_ICONS[icon].replaceAll("currentColor", ink)}</g>`
			: "",
		`<text x="${middle}" y="${icon ? CANVAS - 18 : middle + 6}" text-anchor="middle" font-family="sans-serif" `,
		`font-size="${label.length > 10 ? 18 : 24}" font-weight="600" fill="${ink}" opacity="${opacity}">${escapeXml(label)}</text>`,
		"</svg>"
	].join("");
}

/** Dark on bright colours, white on the rest. Track colours can be either. */
function inkFor(colour: string): string {
	const rgb = Number.parseInt(colour.slice(1), 16);
	const brightness = 0.299 * (rgb >> 16) + 0.587 * ((rgb >> 8) & 0xff) + 0.114 * (rgb & 0xff);
	return brightness > 150 ? DARK_INK : LIGHT_INK;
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
