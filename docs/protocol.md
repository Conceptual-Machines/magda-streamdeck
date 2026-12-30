# Protocol

What this plugin uses of MAGDA's remote API, and what magda-core still needs
to add. This is the only place the plugin's API demands are written down; keep
it in sync with `src/magda/types.ts` (`MAGDA_OPS`) and with magda-core's
registry as gaps close.

Checked on 2026-12-30 against magda-core `dev/1.0.0` (`31914e4`), with the built
plugin talking to the running app.

## Operations used

| Operation | Called from | Notes |
|---|---|---|
| `transport.play` / `transport.stop` | transport-play | Each transport write answers with the new transport state |
| `transport.setRecording` | transport-record | `{ recording }`; refused while the audio device is not running |
| `transport.setLoopEnabled` | transport-loop | `{ enabled }` |
| `transport.seek` | transport-play (long-press) | `{ positionBeats: 0 }` |
| `history.undo` / `history.redo` | undo | `{ anyAuthor: true }`; without it MAGDA only undoes the plugin's own steps |
| `tracks.list` | track-step, sync.ts | `colourArgb` is 0xAARRGGBB |
| `selection.set` | track-step | Every selection field is required |
| `focused.get` | sync.ts | Polled, see below |
| `focused.cycleDevice` | device-step | `{ direction: -1 \| 1 }` |
| `focused.setMacro` | macro-dial | `{ index, value }`, value 0 to 1; no relative form |
| `subscriptions.subscribe` | client.ts | `{ topics }`; the first snapshots are in the reply |
| `subscriptions.resync` | client.ts | Snapshots are in the reply here too |

Topics: `transport` and `selection` always carry the whole state. `tracks`
deltas are `{ added, updated, removed }` without positions, so the plugin reads
`tracks.list` again on each one.

A refused scope is JSON-RPC error `-32006`. MAGDA then asks the user, in its own
window, to grant that scope.

## Gaps to close in magda-core before plugin v1

- `view.get`, `view.set` for Session, Arrangement, Mix, plus a pushed event.
  Blocks: view-select.ts, and milestone 4 (the page-2 profile following MAGDA's
  view).
- Metronome in `transport.get` and a `transport.setClickEnabled`. Blocks:
  click.ts.
- A `focused` topic. Focusing another device on the same track, or turning a
  macro, changes nothing that `selection` or `devices` carry, so MAGDA pushes no
  event. Until then the plugin polls `focused.get` four times a second while a
  device key or a dial is showing.
- The devices either side of the focused one. The device keys paint the focused
  device, not the one a press would land on.
- A pushed event when tracks are only reordered. The plugin reads the order
  again on each press, so a press lands correctly, but the painted name can be
  out of date until then.
- A macro's default value. The plugin assumes 0.5, where MAGDA starts them all.

Until the first two close, the View and Click keys call the operation anyway;
MAGDA answers "method not found", which shows as the deck's alert.
