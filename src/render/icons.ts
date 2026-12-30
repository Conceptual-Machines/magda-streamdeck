/** Key icons, drawn around (0, 0) in a 64-unit box. They inherit the key's ink colour. */

const outline = (paths: string) =>
	`<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;

export const KEY_ICONS = {
	play: '<path d="M-20 -28 L28 0 L-20 28 Z" fill="currentColor"/>',
	stop: '<rect x="-24" y="-24" width="48" height="48" rx="5" fill="currentColor"/>',
	record: '<circle r="25" fill="currentColor"/>',
	loop: outline(
		'<path d="M-28 -2 V-6 A12 12 0 0 1 -16 -18 H24 M14 -28 L24 -18 L14 -8 M28 2 V6 A12 12 0 0 1 16 18 H-24 M-14 28 L-24 18 L-14 8"/>'
	),
	undo: outline('<path d="M-12 -26 L-26 -12 L-12 2 M-26 -12 H10 A17 17 0 0 1 10 22 H-10"/>'),
	previous: outline('<path d="M10 -24 L-14 0 L10 24"/>'),
	next: outline('<path d="M-10 -24 L14 0 L-10 24"/>'),
	metronome: outline('<path d="M-10 -28 H10 L22 28 H-22 Z M0 14 L20 -18"/>'),
	session: outline('<path d="M-24 -24 H-6 V-6 H-24 Z M6 -24 H24 V-6 H6 Z M-24 6 H-6 V24 H-24 Z M6 6 H24 V24 H6 Z"/>'),
	arrange: outline('<path d="M-28 -20 H4 M-10 0 H28 M-28 20 H14"/>'),
	mix: outline('<path d="M-20 -26 V26 M0 -26 V26 M20 -26 V26 M-27 10 H-13 M-7 -10 H7 M13 4 H27"/>')
} as const;

export type KeyIcon = keyof typeof KEY_ICONS;
