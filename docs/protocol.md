# Protocol

What this plugin uses of MAGDA's remote API, and what magda-core still needs
to add. This is the only place the plugin's API demands are written down; keep
it in sync with `src/magda/types.ts` (`MAGDA_OPS`) and with magda-core's
registry as gaps close.

Checked on 2026-12-30 against magda-core `dev/1.0.0` (`70a9df4`), with the built
plugin talking to the running app.

## Operations used

| Operation | Called from | Notes |
|---|---|---|
| `transport.play` / `transport.stop` | transport-play | Each transport write answers with the new transport state |
| `transport.setRecording` | transport-record | `{ recording }`; refused while the audio device is not running |
| `transport.setLoopEnabled` | transport-loop | `{ enabled }` |
| `transport.seek` | transport-play (long-press) | `{ positionBeats: 0 }` |
| `transport.setMetronomeEnabled` | click | `{ enabled }`; `metronomeEnabled` in the transport state |
| `view.set` | view-select | `{ view }`; refused while a view the user has to leave in MAGDA is open |
| `history.undo` / `history.redo` | undo | `{ anyAuthor: true }`; without it MAGDA only undoes the plugin's own steps |
| `tracks.list` | track-step, sync.ts | `colourArgb` is 0xAARRGGBB |
| `selection.set` | track-step | Every selection field is required |
| `focused.get` | sync.ts | Only polled on older MAGDA builds, see below |
| `focused.cycleDevice` | device-step | `{ direction: -1 \| 1 }` |
| `focused.setMacro` | macro-dial | `{ index, value }`, value 0 to 1; no relative form |
| `subscriptions.subscribe` | client.ts | `{ topics }`; the first snapshots are in the reply |
| `subscriptions.resync` | client.ts | Snapshots are in the reply here too |

Topics: `transport`, `selection`, `focused` and `view` always carry the whole state. `tracks`
deltas are `{ added, updated, removed }` without positions, so the plugin reads
`tracks.list` again on each one.

A refused scope is JSON-RPC error `-32006`. MAGDA then asks the user, in its own
window, to grant that scope.

## Gaps to close in magda-core before plugin v1

- The devices either side of the focused one. The device keys paint the focused
  device, not the one a press would land on.
- A pushed event when tracks are only reordered. The plugin reads the order
  again on each press, so a press lands correctly, but the painted name can be
  out of date until then.
- A macro's default value. The plugin assumes 0.5, where MAGDA starts them all.

## Older MAGDA builds

`view.set`, `transport.setMetronomeEnabled` and the `focused` and `view` topics
came with magda-core PR 3876. `apiVersion` stayed 1.0, so the plugin finds out by
asking. Without them:

- MAGDA refuses the whole subscription, so the plugin subscribes again to
  `transport`, `selection` and `tracks` only, and polls `focused.get` four times a
  second while a device key or a dial is showing.
- The View and Click keys say "Update MAGDA" when pressed.
