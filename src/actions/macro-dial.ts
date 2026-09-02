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
	type DialDownEvent,
	type DialRotateEvent,
	type FeedbackPayload,
	SingletonAction,
	type TouchTapEvent,
	type WillAppearEvent
} from "@elgato/streamdeck";

import type { MagdaClient } from "../magda/client.js";
import type { MagdaState } from "../magda/state.js";
import { MAGDA_OPS, type FocusedState, type MacroSummary } from "../magda/types.js";
import { renderEmptyMacroFeedback, renderMacroFeedback } from "../render/strip.js";

export type MacroDialSettings = {
	slot?: number;
};

type MacroDialGlobalSettings = {
	macroPage?: number;
};

const SLOTS_PER_PAGE = 4;
const PAGE_COUNT = 4;

@action({ UUID: "com.magda.streamdeck.macro-dial" })
export class MacroDialAction extends SingletonAction<MacroDialSettings> {
	constructor(
		private readonly client: MagdaClient,
		private readonly state: MagdaState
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
		await this.paint(ev.action, ev.payload.settings.slot ?? 0);
	}

	override async onDialRotate(ev: DialRotateEvent<MacroDialSettings>): Promise<void> {
		const index = await this.macroIndex(ev.payload.settings.slot ?? 0);
		try {
			const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedSetMacro, {
				index,
				delta: ev.payload.ticks
			});
			this.state.setFocused(focused);
		} catch {
			await ev.action.showAlert();
		}
	}

	override async onDialDown(ev: DialDownEvent<MacroDialSettings>): Promise<void> {
		const index = await this.macroIndex(ev.payload.settings.slot ?? 0);
		const macro = this.state.get().focused?.macros.find((m) => m.index === index);
		if (!macro) {
			await ev.action.showAlert();
			return;
		}
		try {
			const focused = await this.client.request<FocusedState>(MAGDA_OPS.focusedSetMacro, {
				index,
				value: macro.defaultValue
			});
			this.state.setFocused(focused);
		} catch {
			await ev.action.showAlert();
		}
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

	private async paint(instance: { setFeedback(feedback: FeedbackPayload): Promise<void> }, slot: number): Promise<void> {
		const index = await this.macroIndex(slot);
		const macro: MacroSummary | undefined = this.state.get().focused?.macros.find((m) => m.index === index);
		await instance.setFeedback(
			macro ? renderMacroFeedback({ macroName: macro.name, value: macro.value }) : renderEmptyMacroFeedback()
		);
	}
}
