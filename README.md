<p align="center"><img src="art/teacup.png" width="128" alt="Low Battery Lounge teacup icon"></p>

# LBL Loot Manager

*Main spec over off spec, +1, for the Low Battery Lounge on World of Warcraft: Forever.*

An internal guild tool in three parts:

- **The addon** (`addon/`) runs on the loot master's client and does the work: it opens a roll on
  `!roll [item]`, reads `/roll 100` (main spec) and `/roll 99` (off spec), decides the winner on
  `!close`, handles ties, exclusions and PUGs, tracks delivery, attempts and attendance, and keeps the
  +1 counts. Slash command `/lbl`.
- **The Windows app** (`app/`) is for review: paste in the addon's export, link characters to players,
  check the night, and copy out the import string, the viewer data and a Discord summary.
- **The viewer** (`viewer/`) is the guild's read-only ledger: standings, raid nights, bosses, drops,
  winners and attendance.

Everything moves by copy and paste, as `!LBL:` strings. No files change hands.

| Document | What it covers |
| --- | --- |
| [docs/RULES.md](docs/RULES.md) | The loot rules and exactly what the addon does |
| [docs/FORMAT.md](docs/FORMAT.md) | The `!LBL:` string format and the export, import and viewer data |
| [schema/](schema/) | JSON Schemas for the three payloads, with examples |
| [tools/lblstring.py](tools/lblstring.py) | Reference codec: encode, decode and check `!LBL:` strings |

## Status

| Stage | State |
| --- | --- |
| 1. Rules spec and schema | Done |
| 2. Probe addon (confirm the game's events in Forever) | Next |
| 3. The addon | |
| 4. The viewer on real data | Prototype in `viewer/`, on sample data |
| 5. The Windows app (Tauri) | |
| 6. Polish | |

## Tests

```
python3 tests/test_codec.py     # the string codec, cross-checked with LibDeflate (needs lua5.3)
python3 tests/test_schemas.py   # examples and viewer data against the schemas (needs jsonschema)
```

## Licence

MIT, see [LICENSE](LICENSE). The crest and icons are the Low Battery Lounge's own, for guild use.
