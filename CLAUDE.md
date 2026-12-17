# LBL Raid Attendance: notes for working on this repository

An internal attendance tracker for the guild **Low Battery Lounge** on World of Warcraft: **Forever**.
On 17 Dec 2026 the owner scrapped the earlier loot manager (an in-game addon manages the loot now);
this repository (still named `LBL_LootManager`) is the attendance tracker. Not a CurseForge project.

## Parts

- `app/ui/`: the Windows app's interface, plain HTML/CSS/JS (no build step). `core.js` holds every
  data rule (parsers, merge, standings, exports, Discord text) and has no DOM, so Node tests it.
  `app.js` is the screens; it falls back to localStorage when not inside the Windows app, so the UI
  can be tested in a browser.
- `app/src-tauri/`: the Tauri 2 shell. Commands: `load_db`, `save_db` (atomic write + one backup per
  day, 60 kept), `data_dir`, `open_data_dir`, `post_webhook` (Discord only, no pings,
  `allowed_mentions.parse = []`).
- `viewer/`: the online sheet, published as a public Claude artifact
  (https://claude.ai/artifact/MRJ9bUko8LMbUnkbfABXjN). Its `data.json` is the app's
  "Copy online-sheet data" (`schema: 2`, `kind: "lbl-attendance"`); the owner pastes it to Claude,
  who republishes `data.json`.
- `tests/`: `node --test`; fixtures from `tools/make_sample.mjs` (invented sample data).
- `art/`: the guild crest (cleaned), the teacup icon, icons. Internal use, so the Alliance crest stays.

## Imports (detected by `core.detect`)

- **Attendwise** CSV (`/attend export`): `date,raid,player,class,status,minutes,late,left_early,bosses`;
  status attended | bench | partial | absent; class is the English token (WARRIOR). Raid names are
  Attendwise's short names (Onyxia, Hyjal, Barrow Deeps). A night (date|raid) is replaced on re-import.
- **Gargul** loot: JSON (raw AwardHistory: timestamp, itemID, itemLink, awardedTo, OS, SR, checksum),
  TMB CSV (`dateTime,character,itemID,offspec,id`, id = checksum) or the default custom format
  (`@ID;@DATE @TIME;@WINNER`). Realms stripped; `_disenchanted` becomes "Disenchanted". Added once each.
- **LBL backup** (`kind: "lbl-attendance-backup"`): restores the whole database.

## The owner's decisions

- Lives on Windows; data stays local; exports from Attendwise and Gargul; online sheet via the
  Claude artifact; Discord optional (copy text, or post through a webhook set in Settings).
- Characters are linked to players by **Discord handle** in the app (no guild notes).
- One officer runs the app. **MIT everywhere.**

## Conventions

- Escape every value that reaches HTML (`esc`); the viewer uses textContent or escapes too.
- Every change in the app goes through `change()` (undo step, save, redraw).
- Commits: author `Skeletor-gh`, email `noreply@anthropic.com`
  (`git -c user.name="Skeletor-gh" -c user.email="noreply@anthropic.com" commit ...`). Never share
  the owner's email with external services.
- Versions: `app/src-tauri/tauri.conf.json` and `Cargo.toml` carry the version; note it in
  `CHANGELOG.md`. The owner creates tags (the session proxy blocks pushing tags).

## Build

GitHub Actions (`.github/workflows/build.yml`): Node tests, then `npx tauri build` on windows-latest;
artifact `lbl-raid-attendance-windows` holds the NSIS installer, the MSI and a portable exe. This
sandbox can't fetch the Windows Rust target, so Rust changes are verified by that CI run.
