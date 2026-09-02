# magda-streamdeck spec

Stream Deck + plugin that drives MAGDA over its remote WebSocket API. Public
repo, no registration gate, same licence as magda-core.

## 1. Scope for v1

- Target device: Stream Deck + (8 keys, 4 push dials, touch strip). Other decks
  get the key pages only; dial actions simply never appear on them.
- Talks only to a MAGDA running on the same machine, over the JSON-RPC
  WebSocket the app already exposes. No MIDI, no OSC, no MCP.
- Distributed through the Elgato Marketplace from the first release, free. A
  bare GitHub download is the fallback, not the front door.
- Everything the deck shows is painted by the plugin from MAGDA state. No key
  has a static two-state image; the plugin owns every pixel.

## 2. Repo layout

```
magda-streamdeck/
  README.md                       what it is, install, enable WebSocket in MAGDA
  LICENSE
  package.json
  tsconfig.json
  rollup.config.mjs               the SDK template's build, unchanged
  .github/workflows/ci.yml        lint, typecheck, unit tests, build, validate; pack on tag
  src/
    plugin.ts                     entry: connect to Stream Deck, register actions
    magda/
      discovery.ts                find and parse remote-api-<pid>.json
      client.ts                   JSON-RPC 2.0 over ws, bearer auth, reconnect, subscriptions
      state.ts                    single in-memory mirror of transport, selection, focused, tracks
      types.ts                    request and result shapes for the ops we use
    actions/
      transport-play.ts           key: toggle play, long-press returns to start
      transport-record.ts         key
      transport-loop.ts           key
      undo.ts                     key: undo, long-press redo
      track-step.ts               key, setting direction prev|next, paints target track
      device-step.ts              key, setting direction prev|next, paints target device
      macro-dial.ts                dial, setting slot 0..3, follows macro page
      view-select.ts              key, setting session|arrange|mix
      click.ts                    key: metronome
    render/
      key.ts                      SVG key images: title, state colour, track colour
      strip.ts                    touch strip feedback per dial
  com.magda.streamdeck.sdPlugin/
    manifest.json
    bin/plugin.js                 build output, gitignored
    imgs/                         category icon and per-action icons, @1x and @2x
    ui/                           property inspectors: direction, dial slot, view
    profiles/MAGDA.streamDeckProfile   bundled read-only Stream Deck + profile, 2 pages
  docs/
    SPEC.md                       this file
    layout.md                     the grid, with screenshots once it exists
    protocol.md                   what the plugin uses of the MAGDA API, and what it needs added
  test/
    client.test.ts                against a mock ws server
    discovery.test.ts             temp dirs with fake records, dead pids
```

## 3. Toolchain

- Node 20, matching the runtime the Stream Deck app bundles and the manifest's
  `Nodejs.Version`. The user installs nothing but the plugin file.
- `@elgato/streamdeck` for the plugin API, `@elgato/cli` for `create`, `link`,
  `restart`, `validate`, `pack`. TypeScript, rollup, eslint, vitest.
- Scripts: `build`, `watch`, `link` (symlink the `.sdPlugin` into the app for
  development), `validate`, `pack` (emits `com.magda.streamdeck.streamDeckPlugin`).
- ASCII only in every script and workflow file.

## 4. Manifest essentials

- `UUID` `com.magda.streamdeck`, `SDKVersion` 2, `Software.MinimumVersion` 6.5.
- `Nodejs` `{ "Version": "20" }`. `OS`: macOS 12+, Windows 10+.
- `ApplicationsToMonitor`: MAGDA's macOS bundle id and Windows exe name, read
  from magda-core's CMake at scaffold time. Gives the plugin launch and quit
  events so it can start discovery the moment MAGDA is up.
- `Profiles`: one entry, `MAGDA`, `DeviceType` Stream Deck +, `Readonly` true.
  The plugin switches to it when MAGDA launches and switches pages to follow
  MAGDA's view.
- Every action: `DisableAutomaticStates` true, `UserTitleEnabled` false. Dial
  actions declare `Controllers: ["Encoder"]` and a `$B1` default layout (icon,
  title, value, bar). Key actions declare `Controllers: ["Keypad"]`.

## 5. Layout

Page 1, the working page:

```
+-----------+-----------+-----------+-----------+
| PLAY/STOP |    REC    |   LOOP    |   UNDO    |
+-----------+-----------+-----------+-----------+
|  < TRACK  |  TRACK >  |  < DEVICE |  DEVICE > |
+-----------+-----------+-----------+-----------+
  strip:  [ track name | device name | macros 1-4 of 16 ]
          [ macro 1 ]  [ macro 2 ]  [ macro 3 ]  [ macro 4 ]
           (dial 1)     (dial 2)     (dial 3)     (dial 4)
```

Page 2, one swipe away:

```
+-----------+-----------+-----------+-----------+
| PLAY/STOP |    REC    |   LOOP    |   CLICK   |
+-----------+-----------+-----------+-----------+
|  SESSION  |  ARRANGE  |    MIX    |   UNDO    |
+-----------+-----------+-----------+-----------+
```

Rules:

- Track and device step keys paint the name they will land on, in the track's
  colour. Device stepping walks the track's top-level devices and racks only;
  it never descends into a rack chain, matching MAGDA's focus rules.
- Dials are macros 1 to 4 of the focused device. The strip shows name and value
  under each dial. Macro page is a plugin setting stepped by strip tap; 16
  macros means four pages.
- View keys use the same accent colours as MAGDA's footer buttons, active one
  lit.
- Long-press is a plugin-side timer on key down and up, 400 ms. Two uses only:
  Play returns to start, Undo becomes Redo.
- Dial press and strip tap are still open decisions. Default until decided:
  press resets the macro to its default, tap steps the macro page.

## 6. MAGDA protocol

Discovery. MAGDA writes `remote-api-<pid>.json` into its data directory, the
platform application-data folder plus `MAGDA` unless the user relocated it in
settings. The record carries `port`, `token`, `url`, `mcpPort`, `mcpUrl`, `pid`.
The plugin reads every `remote-api-*.json`, drops records whose pid is dead,
and connects to the newest. It re-scans on MAGDA launch and on connection loss.

Connect. `ws://127.0.0.1:<port>/rpc?client=streamdeck` with header
`Authorization: Bearer <token>`. The client name is the key MAGDA stores grants
under; it appears in Settings > Connections. The WebSocket listener is off by
default; the README's first step is switching it on there.

Wire. JSON-RPC 2.0, every request has an id, `meta` beside `params` for
`expectedRevision` and `idempotencyKey`. Replies carry `meta.revision` and
`meta.apiVersion`. Pushed events arrive as `subscriptions.event` notifications
with `topic`, `type`, `revision`, `payload`.

Subscriptions on connect: `transport`, `selection`, `tracks`, `devices`,
`session`. Resync via `subscriptions.resync` after any gap.

Operations used:

| Purpose | Operation | Scope |
|---|---|---|
| Transport state and toggles | `transport.get`, `transport.play`, `transport.stop`, `transport.setRecording`, `transport.setLoopEnabled`, `transport.seek` | Transport |
| Track stepping | `tracks.list`, `selection.get`, `selection.set` | Edit |
| Device stepping and macros | `focused.get`, `focused.cycleDevice`, `focused.setMacro` | Edit |
| Page 2 session keys, later | `session.launchScene`, `session.stopAll` | Session |

Grants. First connect lands as read-only. The plugin paints normally but a
press on an ungranted action shows the deck's alert and the strip says
"Grant streamdeck in MAGDA Connections". Once granted, nothing to redo.

Version handshake. The plugin pins a minimum `apiVersion`. On the first reply
it compares; below the minimum every key paints "Update MAGDA" and ops are
refused. Above it, unknown fields are ignored. The plugin never half-works
against an older build.

## 7. Gaps to close in magda-core before plugin v1

These are not remote operations today. Each is small, and the internal API
already exists for all of them.

- `undo.undo`, `undo.redo`. `UndoApi` is internal only.
- `view.get`, `view.set` for Session, Arrangement, Mix, plus a pushed event.
  `ViewModeController` has it; the registry does not.
- Metronome in `transport.get` and a `transport.setClickEnabled`. The transport
  panel has the button; the API does not.
- Focused-device changes as a pushed event. There is no `focused` topic; until
  one exists the plugin re-reads `focused.get` after every `selection` and
  `devices` delta.
- Track colour in `tracks.list`, if it is not already projected. Needed to
  paint the step keys.
- A `streamdeck` client entry granted Transport, Edit and Session in one click
  from the Connections dialog, so first run is one confirmation rather than
  three toggles.

`docs/protocol.md` tracks this list and is the only place the plugin's API
demands are written down.

## 8. Rendering

- Keys are SVG built at runtime, 144x144 logical, so one renderer serves every
  deck resolution. No PNG per state.
- Strip uses the `$B1` layout per dial: icon, macro name, value, bar. Custom
  layout only if `$B1` proves too cramped.
- Titles are truncated to fit, ASCII-safe, never wrapped by the deck.
- A disconnected MAGDA paints every key dimmed with a single "MAGDA offline"
  key in slot 1. Keys never look live when they are not.

## 9. Testing

- Unit: client against a mock ws server (auth, id correlation, reconnect,
  event ordering, resync), discovery against temp dirs with live and dead pids.
- No hardware in CI. `streamdeck validate` runs in CI on the built plugin.
- Manual checklist in `docs/layout.md`: every key, dial, tap and long-press on a
  real Stream Deck +, plus the key-only fallback on a Mini.

## 10. Milestones

1. Scaffold: `streamdeck create`, CI green, `pack` produces an installable file.
2. Loop: discovery, connect, one Play key that mirrors `transport.get` and
   toggles it. This proves the whole round trip; everything after is repetition.
3. Page 1 complete, dials and strip live on the focused device's macros.
4. Page 2, profile following MAGDA's view. Needs the view ops from section 7.
5. Marketplace submission.

## 11. Open decisions

- Dial press: reset macro, or fine resolution while held.
- Strip tap: macro page step, or reset.
- Whether page 2 keeps a second transport row or spends those keys on session
  scene launch and stop-all.
- Licence file.
