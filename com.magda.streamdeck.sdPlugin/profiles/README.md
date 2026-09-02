# profiles/

Holds `MAGDA.streamDeckProfile`, the bundled read-only Stream Deck + profile
(2 pages, see docs/layout.md). It is authored by building the layout in the
Stream Deck app and exporting it here, not by hand-writing the file.

Not yet present, and not yet referenced from `manifest.json`'s `Profiles`
array: milestone 4 (docs/SPEC.md section 10) adds it once page 2 exists.
Adding a `Profiles` entry before the file exists here would fail
`streamdeck validate` and `streamdeck pack`.
