# LBL Loot Manager: notes for working on this repository

An internal loot tool for the guild **Low Battery Lounge** on World of Warcraft: **Forever** (interface
`16001`, client 1.60.x): main spec over off spec, +1. Not published on CurseForge. The owner's design
doc is *MS>OS+1 loot system: design proposal* (a Claude Doc); `docs/RULES.md` and `docs/FORMAT.md` are
the reference the code is built and tested against. When a rule changes, `docs/RULES.md` changes first.

## Parts

- `addon/LBL_LootManager/`: the WoW addon (stage 3). Listed under the **Skeletor** category like the
  owner's other addons (`## X-Category: Skeletor`, `## Category: Skeletor`). Slash command **`/lbl`**.
- `app/`: the Windows app, **Tauri** (stage 5). Review only: paste in, link, check, copy out.
- `viewer/`: the read-only web ledger, published as a Claude artifact
  (https://claude.ai/artifact/MRJ9bUko8LMbUnkbfABXjN, shared publicly by the owner). Its `data.json`
  follows `schema/viewer.schema.json`; it is refreshed when the owner pastes the app's viewer data.
- `schema/`, `tools/lblstring.py`, `tests/`: the formats, the reference codec and their tests.
- `art/`: the guild crest (cleaned to transparency), the teacup icon for small sizes, TGA icons for
  the addon, `lbl.ico` for the app. Internal use, so the Alliance crest on them stays.

## The owner's decisions (Dec 2026)

- **The addon does the heavy lifting; the loot master's input is minimal**: `!roll [item]`, `!close`,
  `!undo`. The Windows app reviews.
- **Copy and paste, no files**: `!LBL:<v>:<kind>:<adler32>!` + LibDeflate raw DEFLATE + EncodeForPrint
  (WeakAuras style). LibDeflate is the addon's only library. SavedVariables is only a safety net.
- **No guild notes.** Guild ranks come from the game; the app links characters to players.
- +1 per player (Discord handle); characters kept for swaps. Off-spec wins add no +1.
- `/roll 100` main spec, `/roll 99` off spec, counted only between `!roll` and `!close`. Ties: the
  addon asks the tied to reroll (raid chat or raid warning, a setting).
- Exclusions: legendaries always, plus an optional list (BoE default still open).
- PUGs: roll after guild main spec (proposed default, a setting); night-only +1; not in standings.
- One loot master, no backup (an accepted single point of failure).
- Forever has master loot and need-before-greed; drops trade until equipped.
- Discord: the app prepares a copy-and-paste summary (no webhook).
- **Open:** the +1 reset (raid night, lockout or phase) is parked.
- **MIT everywhere.**

## Conventions (shared with the owner's sister addons: By the Fire, Skeletor's Ecologies)

- One global table for the addon, plus its SavedVariables; a test fails on any other global (taint).
- Everything from an event, a timer or a click goes through a SafeCall; errors to a Diagnostics log,
  never a pop-up. Options declared once in a Config array.
- Secret values: read game booleans through a safe Bool/Try, strings and numbers through
  SafeString/SafeNumber. Nothing visible on a flight path.
- Tests run on a mock client in plain Lua 5.3 (`lua5.3` or `texlua`), in CI on every push.
- Commits: author `Skeletor-gh`, email `noreply@anthropic.com`
  (`git -c user.name="Skeletor-gh" -c user.email="noreply@anthropic.com" commit ...`), as in the
  sister repos. Never share the owner's email with external services.

## Tests

`python3 tests/test_codec.py` (with `lua5.3` or `texlua`: cross-checks LibDeflate, vendored unmodified in
`addon/LBL_LootManager/Libs/LibDeflate/` at 1.0.2, against `tools/lblstring.py`) and
`python3 tests/test_schemas.py` (needs `jsonschema`). CI runs both on every push.

## Versioning

0.x versions are GitHub-only test versions. A release: add it to `CHANGELOG.md` (top), run the tests,
commit, push to `main`. The owner creates the tag `v<version>` (the session proxy blocks pushing tags).
