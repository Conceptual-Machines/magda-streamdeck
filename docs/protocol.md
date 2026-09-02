# Protocol

What this plugin uses of MAGDA's remote API, and what magda-core still needs
to add. This is the only place the plugin's API demands are written down; keep
it in sync with `src/magda/types.ts` (`MAGDA_OPS`) and with magda-core's
registry as gaps close.

## Operations already used

| Operation | Called from | Notes |
|---|---|---|
| `transport.get` | transport-play, transport-record, transport-loop, plugin.ts (on connect) | |
| `transport.play` / `transport.stop` | transport-play | |
| `transport.setRecording` | transport-record | |
| `transport.setLoopEnabled` | transport-loop | |
| `transport.seek` | transport-play (long-press) | `{ positionSeconds: 0 }` |
| `tracks.list` | track-step | |
| `selection.get` / `selection.set` | track-step | |
| `focused.get` | device-step, macro-dial | |
| `focused.cycleDevice` | device-step | assumed params: `{ direction: "prev" \| "next" }` |
| `focused.setMacro` | macro-dial | assumed params: `{ index, delta? , value? }` - confirm shape |
| `subscriptions.resync` | client.ts | |

## Assumed but unconfirmed against the registry

- The op name for the initial subscribe call. `client.ts` sends
  `subscriptions.subscribe` with `{ topics }`; docs/SPEC.md section 6 names
  `subscriptions.resync` but not the subscribe call itself. Confirm the name
  and payload shape once the loop milestone runs against a live MAGDA.
- `focused.cycleDevice` and `focused.setMacro` parameter shapes are guesses
  from their names; confirm against the registry.
- Whether `tracks.list` already projects track colour (needed to paint the
  step keys). If not, that is a small addition on top of the gap list below.

## Gaps to close in magda-core before plugin v1

Not remote operations today. Each is small; the internal API already exists.

- `undo.undo`, `undo.redo`. `UndoApi` is internal only. Blocks: undo.ts.
- `view.get`, `view.set` for Session, Arrangement, Mix, plus a pushed event.
  `ViewModeController` has it; the registry does not. Blocks: view-select.ts,
  and milestone 4 (the page-2 profile following MAGDA's view).
- Metronome in `transport.get` and a `transport.setClickEnabled`. The transport
  panel has the button; the API does not. Blocks: click.ts.
- Focused-device changes as a pushed event. There is no `focused` topic; until
  one exists the plugin re-reads `focused.get` after every `selection` and
  `devices` delta (see the TODO in `client.ts`'s `event` handling).
- Track colour in `tracks.list`, if it is not already projected.
- A `streamdeck` client entry granted Transport, Edit and Session in one click
  from the Connections dialog, so first run is one confirmation rather than
  three toggles.

Until each gap closes, the corresponding action calls the op anyway; MAGDA
will reply with a JSON-RPC "method not found" error, which the action turns
into the deck's alert. Nothing needs to change in the plugin once the op
exists server-side.
