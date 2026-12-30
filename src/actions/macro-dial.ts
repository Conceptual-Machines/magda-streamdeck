/**
 * Dial, setting `slot` 0..3. Shows macro (page * 4 + slot) of the focused
 * device's 16 macros. Macro page is a plugin setting stepped by strip tap.
 *
 * Dial press and strip tap are open decisions (docs/SPEC.md section 5).
 * Default until decided: press resets the macro to its default, tap steps
 * the macro page.
 */

import streamDeck, {
	action,
	type DialAction,
	type DialDownEvent,
	type DialRotateEvent,
	type FeedbackPayload,
	SingletonAction,
	type TouchTapEvent,
	type WillAppearEvent,
	type WillDisappearEvent
} from "@elgato/streamdeck";

import { MagdaRequestError } from "../magda/client.js";
import { MACRO_DEFAULT, type MacroWriter } from "../magda/macro-writer.js";
import type { MagdaState } from "../magda/state.js";
import type { MagdaSync } from "../magda/sync.js";
import type { MacroSummary } from "../magda/types.js";
import { renderEmptyMacroFeedback, renderMacroFeedback } from "../render/strip.js";

export type MacroDialSettings = {
	slot?: number;
};

type MacroDialGlobalSettings = {
	macroPage?: number;
};

const SLOTS_PER_PAGE = 4;
const PAGE_COUNT = 4;
/** One detent of the dial, as a share of the macro's range. */
const TICK_STEP = 0.01;
/** How long the strip asks for permission after MAGDA refuses a write. */
const DENIED_NOTICE_MS = 3000;

@action({ UUID: "com.magda.streamdeck.macro-dial" })
export class MacroDialAction extends SingletonAction<MacroDialSettings> {
	private readonly deniedNotices = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(
		private readonly state: MagdaState,
		private readonly sync: MagdaSync,
		private readonly writer: MacroWriter
	) {
		super();
		this.state.on("change", () => {
			void this.paintAll();
		});
	}

	override async onWillAppear(ev: WillAppearEvent<MacroDialSettings>): Promise<void> {
		if (!ev.action.isDial()) {
			return;
		}
		this.sync.watchFocused(ev.action.id);
		await this.paint(ev.action, ev.payload.settings.slot ?? 0);
	}

	override onWillDisappear(ev: WillDisappearEvent<MacroDialSettings>): void {
		this.sync.unwatchFocused(ev.action.id);
	}

	override async onDialRotate(ev: DialRotateEvent<MacroDialSettings>): Promise<void> {
		await this.write(ev.action, ev.payload.settings.slot ?? 0, (value) => value + ev.payload.ticks * TICK_STEP);
	}

	override async onDialDown(ev: DialDownEvent<MacroDialSettings>): Promise<void> {
		await this.write(ev.action, ev.payload.settings.slot ?? 0, () => MACRO_DEFAULT);
	}

	private async write(dial: DialAction<MacroDialSettings>, slot: number, change: (value: number) => number): Promise<void> {
		const index = await this.macroIndex(slot);
		const macro = this.state.get().focused?.macros.find((m) => m.index === index);
		if (!macro) {
			await dial.showAlert();
			return;
		}
		try {
			await this.writer.set(index, change(macro.value));
		} catch (error) {
			await dial.showAlert();
			if (error instanceof MagdaRequestError && error.permissionDenied) {
				await this.showDenied(dial, slot);
			}
		}
	}

	private async showDenied(dial: DialAction<MacroDialSettings>, slot: number): Promise<void> {
		clearTimeout(this.deniedNotices.get(dial.id));
		this.deniedNotices.set(
			dial.id,
			setTimeout(() => {
				this.deniedNotices.delete(dial.id);
				void this.paint(dial, slot);
			}, DENIED_NOTICE_MS)
		);
		await this.paint(dial, slot);
	}

	override async onTouchTap(_ev: TouchTapEvent<MacroDialSettings>): Promise<void> {
		const globalSettings = await streamDeck.settings.getGlobalSettings<MacroDialGlobalSettings>();
		const nextPage = ((globalSettings.macroPage ?? 0) + 1) % PAGE_COUNT;
		await streamDeck.settings.setGlobalSettings<MacroDialGlobalSettings>({ ...globalSettings, macroPage: nextPage });
		await this.paintAll();
	}

	private async macroIndex(slot: number): Promise<number> {
		const globalSettings = await streamDeck.settings.getGlobalSettings<MacroDialGlobalSettings>();
		return (globalSettings.macroPage ?? 0) * SLOTS_PER_PAGE + slot;
	}

	private async paintAll(): Promise<void> {
		for (const instance of this.actions) {
			if (!instance.isDial()) {
				continue;
			}
			const settings = await instance.getSettings<MacroDialSettings>();
			await this.paint(instance, settings.slot ?? 0);
		}
	}

	private async paint(
		instance: { id: string; setFeedback(feedback: FeedbackPayload): Promise<void> },
		slot: number
	): Promise<void> {
		const index = await this.macroIndex(slot);
		const { connected, focused } = this.state.get();
		if (!connected) {
			await instance.setFeedback(renderEmptyMacroFeedback("MAGDA offline"));
			return;
		}
		if (this.deniedNotices.has(instance.id)) {
			await instance.setFeedback(renderEmptyMacroFeedback("Allow in MAGDA"));
			return;
		}
		const macro: MacroSummary | undefined = focused?.macros.find((m) => m.index === index);
		await instance.setFeedback(
			macro ? renderMacroFeedback({ macroName: macro.name, value: macro.value }) : renderEmptyMacroFeedback()
		);
	}
}
