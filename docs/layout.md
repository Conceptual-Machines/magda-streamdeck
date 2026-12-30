# Layout

The grid this plugin ships, and the manual checklist for verifying it on real
hardware. Screenshots go here once the profile exists (milestone 4).

## Page 1, the working page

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

## Page 2, one swipe away

```
+-----------+-----------+-----------+-----------+
| PLAY/STOP |    REC    |   LOOP    |   CLICK   |
+-----------+-----------+-----------+-----------+
|  SESSION  |  ARRANGE  |    MIX    |   UNDO    |
+-----------+-----------+-----------+-----------+
```

## Manual checklist

No hardware in CI, so run this on a real Stream Deck + before every release,
and again on a key-only deck (e.g. a Mini) to confirm dial actions simply do
not appear.

- [ ] Play/Stop: press toggles; long-press (400 ms) returns to start instead.
- [ ] Record: press toggles; key colour reflects recording state.
- [ ] Loop: press toggles; key colour reflects loop state.
- [ ] Undo: press undoes; long-press redoes instead.
- [ ] Track step (both keys): paints the track it will land on, in that
      track's colour; press moves the selection there.
- [ ] Device step (both keys): paints the focused device; press moves focus to
      the one before or after it; never descends into a rack chain.
- [ ] Macro dials (all 4): rotate adjusts the macro; press resets it to
      default; touch steps the macro page; strip shows name and value.
- [ ] View keys (page 2): press switches MAGDA's view; the active one is lit
      in MAGDA's own accent colour.
- [ ] Click (page 2): press toggles the metronome.
- [ ] Disconnect MAGDA: every key dims, slot 1 shows "MAGDA offline".
- [ ] Reconnect MAGDA: keys repaint within one discovery cycle, no restart
      needed.
- [ ] Ungranted client: a press shows the deck's alert, a turned dial's
      strip and a pressed key say "Allow in MAGDA"; granting fixes it without a
      plugin restart.
- [ ] Key-only deck (Mini/XL/etc.): page 1 and 2 keys appear; dial actions are
      simply absent, nothing crashes.
