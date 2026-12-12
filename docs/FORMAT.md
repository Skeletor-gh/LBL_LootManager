# LBL Loot Manager: the string format

Data moves between the addon, the Windows app and the viewer by copy and paste, as WeakAuras-style
strings. No files change hands.

Version 1 · 12 Dec 2026.

## 1. The flow

| From | To | What | How |
| --- | --- | --- | --- |
| Addon | Windows app | **Export**: the guild roster, and every session and event since the last export the app confirmed | `/lbl export`, copy, alt-tab, paste into the app |
| Windows app | Addon | **Import**: links, specs, the +1 baseline, the exclusion list, and the number of the last export taken in | Copy from the app, `/lbl import`, paste |
| Windows app | Viewer | **Viewer data**: the ledger as the viewer shows it | Copy from the app; the loot master pastes it to Claude, who republishes the viewer's `data.json` |

The addon's SavedVariables file is only a safety net: the app can read it to recover a night that was
never exported.

## 2. The string

```
!LBL:1:E:3f2a9c1e!<payload>
```

| Part | Meaning |
| --- | --- |
| `!LBL:` | Marks an LBL string |
| `1` | Format version. A reader refuses a version it doesn't know, with a message naming both |
| `E` | Kind: `E` export (addon to app), `I` import (app to addon), `V` viewer data |
| `3f2a9c1e` | Adler-32 of the JSON text (UTF-8 bytes), 8 lower-case hex digits |
| `!` | End of the header |
| `<payload>` | The JSON text, compressed as raw DEFLATE, then encoded for print |

- **Compression:** raw DEFLATE (RFC 1951, no zlib or gzip wrapper), as `LibDeflate:CompressDeflate`
  makes it. Any standard inflater reads it (Python `zlib.decompress(data, -15)`, JavaScript
  `pako.inflateRaw`).
- **Encoding for print:** `LibDeflate:EncodeForPrint`. 64 characters,
  `abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()`, value 0 to 63 in that order.
  Every 3 bytes become 4 characters: `x = b1 + b2·256 + b3·65536`, written as `x mod 64`, then the
  next 6 bits, and so on (least significant first). The last 1 or 2 bytes are packed the same way
  into as many 6-bit characters as they need (2 or 3).
- **Checksum:** `LibDeflate:Adler32` of the JSON text before compression. A reader inflates, checks
  the Adler-32 and refuses the string if it differs ("the paste was cut short or changed").
- **Whitespace:** readers strip spaces and line breaks anywhere in the string before decoding, so a
  paste that wrapped is still read.
- **Not a secret, not a seal.** Anyone with the codec can read and rewrite a string. The checksum
  catches accidents, not tampering.

The reference codec is `tools/lblstring.py` (encode, decode, check). The addon's codec must give the
same strings for the same JSON; the tests compare them.

## 3. JSON conventions

- UTF-8; keys as written in the schemas; no comments.
- Times are Unix seconds (integers), from the loot master's clock (`time()` in game).
- Character names are as the game gives them, without the realm. Forever has one realm per guild.
- Item IDs are the game's item IDs; names are kept for reading.
- Unknown keys are ignored by readers, so a newer writer can add fields within the same version.

## 4. Export (kind `E`)

Schema: `schema/export.schema.json`. The addon writes it.

- `seq`: this export's number, counting up from 1 on the loot master's account.
- `ackedSeq`: the last export the app confirmed (from the latest import), or `null`. The export holds
  every session and event the addon has kept since then, so a skipped export loses nothing.
- `guild`: the guild's name, rank names (index 0 = Guild Master) and the full roster: name, class,
  level, rank index.
- `sessions`: one per raid night and instance. Each has its attendance `snapshots`, its `encounters`
  (every attempt) and its `events` in order.

### 4.1 Events

Every event has `id` (`<session id>:<n>`, unique on the loot master's account), `t` and `type`.

| `type` | Fields | Written when |
| --- | --- | --- |
| `roll_open` | `rollId`, `item`, `encounter` | `!roll` opens a session |
| `roll` | `rollId`, `character`, `max`, `value`, `flag` | A raider rolls while a session is open (`flag` is `null` when the roll counts) |
| `tie` | `rollId`, `round`, `characters` | A tie is announced |
| `roll_close` | `rollId` | `!close` |
| `award` | `rollId`, `item`, `character`, `player`, `pug`, `tier`, `roll`, `plusBefore`, `plusAfter` | A winner is decided; also an excluded item handed to someone (`tier` `excluded`, `rollId` `null`) |
| `unclaimed` | `rollId`, `item` | A session closed with no rolls |
| `undo` | `awardId` | `!undo` |
| `delivered` | `awardId`, `via`, `to` | The winner receives the item by master loot or trade |
| `excluded` | `item`, `reason` | `!roll` on an excluded item (no session opened) |
| `spec_override` | `character`, `spec`, `role` | `/lbl spec` |

`flag` values: `duplicate` (not the character's first roll), `range` (not 1-100 or 1-99),
`not-in-raid`, `class` (MS on an item the class can't use; the roll still counts), `role` (MS spec
doesn't fit the item; still counts), `tie-only` (a reroll from someone not in the tie).

`player` on an award is the linked player's ID, `char:<name>` for an unlinked guild character, or
`null` for a PUG.

## 5. Import (kind `I`)

Schema: `schema/import.schema.json`. The Windows app writes it; the addon applies it at once (no
`/reload`).

- `ackedSeq`: the newest export the app has taken in. The addon then drops the sessions and events
  that export covered.
- `players`, `characters`: the links and specs.
- `plusBase`: each player's +1 after everything up to `ackedSeq`, after corrections and any reset.
  The addon's current +1 is `plusBase` + main-spec wins in events it still keeps. Unlinked guild
  characters appear as `char:<name>`.
- `excluded`: item IDs on the exclusion list.

## 6. Viewer data (kind `V`, or plain JSON)

Schema: `schema/viewer.schema.json`. The Windows app writes it; it is the viewer's `data.json`. The
viewer's preview box takes it as plain JSON today, and will take a `V` string too (stage 4).

It is the ledger already worked out for reading: players, characters, and each raid with its bosses,
drops, winners and +1 changes and its attendance. The viewer adds up the standings from the raids
itself, so the counts it shows can always be traced to the nights.
