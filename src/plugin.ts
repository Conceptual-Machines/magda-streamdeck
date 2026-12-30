/**
 * Entry point: connects to the Stream Deck, discovers and connects to MAGDA,
 * and registers every action. See docs/SPEC.md.
 */

import streamDeck from "@elgato/streamdeck";

import { ClickAction } from "./actions/click.js";
import { DeviceStepAction } from "./actions/device-step.js";
import { MacroDialAction } from "./actions/macro-dial.js";
import { TrackStepAction } from "./actions/track-step.js";
import { TransportLoopAction } from "./actions/transport-loop.js";
import { TransportPlayAction } from "./actions/transport-play.js";
import { TransportRecordAction } from "./actions/transport-record.js";
import { UndoAction } from "./actions/undo.js";
import { ViewSelectAction } from "./actions/view-select.js";
import { MagdaClient } from "./magda/client.js";
import { discoverMagda } from "./magda/discovery.js";
import { MacroWriter } from "./magda/macro-writer.js";
import { MagdaState } from "./magda/state.js";
import { MagdaSync } from "./magda/sync.js";

/** The minimum MAGDA remote apiVersion this plugin requires. Below it, requests are refused and the Play key says "Update MAGDA". */
const MIN_API_VERSION = "1.0";

streamDeck.logger.setLevel("info");

const state = new MagdaState();

const client = new MagdaClient({
	discover: () => discoverMagda(),
	clientName: "streamdeck",
	minApiVersion: MIN_API_VERSION,
	logger: streamDeck.logger
});

const sync = new MagdaSync(client, state, streamDeck.logger);
const macroWriter = new MacroWriter(client, state);

client.on("versionRejected", (apiVersion) => {
	streamDeck.logger.warn(`MAGDA's apiVersion (${apiVersion}) is below the minimum this plugin supports (${MIN_API_VERSION})`);
});

// Re-scan for MAGDA the moment it is up; connection loss already retries on
// its own timer inside MagdaClient.
streamDeck.system.onApplicationDidLaunch(() => client.connect());

streamDeck.actions.registerAction(new TransportPlayAction(client, state));
streamDeck.actions.registerAction(new TransportRecordAction(client, state));
streamDeck.actions.registerAction(new TransportLoopAction(client, state));
streamDeck.actions.registerAction(new UndoAction(client, state));
streamDeck.actions.registerAction(new TrackStepAction(client, state));
streamDeck.actions.registerAction(new DeviceStepAction(client, state, sync));
streamDeck.actions.registerAction(new MacroDialAction(state, sync, macroWriter));
streamDeck.actions.registerAction(new ViewSelectAction(client, state));
streamDeck.actions.registerAction(new ClickAction(client, state));

// Presses are rare, and the log is the only way to tell a dead key from a refused one.
streamDeck.actions.onKeyDown((ev) => streamDeck.logger.info(`Pressed ${ev.action.manifestId}`));

client.connect();

streamDeck.connect();
