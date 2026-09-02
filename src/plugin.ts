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
import { MagdaState } from "./magda/state.js";

/** The minimum MAGDA remote apiVersion this plugin requires. Below it, every key paints "Update MAGDA". */
const MIN_API_VERSION = "1.0.0";

streamDeck.logger.setLevel("info");

const state = new MagdaState();

const client = new MagdaClient({
	discover: () => discoverMagda(),
	clientName: "streamdeck",
	minApiVersion: MIN_API_VERSION,
	logger: streamDeck.logger
});

client.on("open", () => state.setConnected(true));
client.on("close", () => state.setConnected(false));
client.on("versionRejected", (apiVersion) => {
	streamDeck.logger.warn(`MAGDA's apiVersion (${apiVersion}) is below the minimum this plugin supports (${MIN_API_VERSION})`);
	state.setApiVersionSupported(false);
});
client.on("event", (event) => {
	// TODO(docs/protocol.md): route by event.topic once every op used here has
	// a corresponding pushed event. Until then, actions re-read after writes.
	streamDeck.logger.debug(`MAGDA event: ${event.topic}.${event.type}`);
});

// Re-scan for MAGDA the moment it is up; connection loss already retries on
// its own timer inside MagdaClient.
streamDeck.system.onApplicationDidLaunch(() => client.connect());
streamDeck.system.onApplicationDidTerminate(() => state.setConnected(false));

streamDeck.actions.registerAction(new TransportPlayAction(client, state));
streamDeck.actions.registerAction(new TransportRecordAction(client, state));
streamDeck.actions.registerAction(new TransportLoopAction(client, state));
streamDeck.actions.registerAction(new UndoAction(client, state));
streamDeck.actions.registerAction(new TrackStepAction(client, state));
streamDeck.actions.registerAction(new DeviceStepAction(client, state));
streamDeck.actions.registerAction(new MacroDialAction(client, state));
streamDeck.actions.registerAction(new ViewSelectAction(client, state));
streamDeck.actions.registerAction(new ClickAction(client, state));

client.connect();

streamDeck.connect();
