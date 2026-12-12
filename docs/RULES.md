# LBL Loot Manager: the rules

How the Low Battery Lounge hands out loot, and exactly what the addon does at each step. This is the
reference the addon, the Windows app and the viewer are built and tested against. When the guild
changes a rule, this file changes first.

Version 1 · 12 Dec 2026 · status: agreed, except where marked **open** or **proposed**.

## 1. The system in one paragraph

Main spec beats off spec. Among main-spec rolls, the player who has won the fewest main-spec items
(the lowest **+1**) wins; the higher roll breaks a +1 tie; a tie on both is rerolled. Winning a
main-spec item adds +1 to the player. Winning an off-spec item adds nothing. Excluded items
(legendaries, and anything on the exclusion list) are outside the system and are given by the loot
master. PUGs roll after the guild's main-spec rolls.

## 2. People

| Term | Meaning |
| --- | --- |
| **Player** | A person, known by their Discord handle. The +1 count belongs to the player. |
| **Character** | A character a player raids with. A player can have several (alts, swaps). Each has a class, one main spec and any off specs. |
| **Linked** | A character the Windows app has attached to a player. |
| **Unlinked guild character** | A guild member's character the app hasn't linked yet. It is treated as its own player, under its character name, until linked (section 9). |
| **PUG** | A raid member who is not in the guild. Kept by character name, never linked to a player, never in the standings. |
| **Loot master** | The one person who runs the session. Their character names are set in the addon's settings. No backup: if they disconnect, rolls pause until they are back. |

Guild membership and rank come from the game's guild roster. Guild notes are not used.

## 3. Only the loot master's addon acts

The addon is active only on a character listed as loot master in its settings, while in a raid group.
On anyone else's client it stays passive: it never announces, never records rolls and never exports.

## 4. A roll, step by step

### 4.1 Opening: `!roll`

The loot master types `!roll` in raid chat (or raid warning) and shift-clicks the item into the same
message, for example `!roll [Striker's Mark]`.

- The addon reads its own message (CHAT_MSG_RAID, CHAT_MSG_RAID_LEADER or CHAT_MSG_RAID_WARNING),
  takes the first item link in it, and opens a **roll session** for that item.
- One session at a time. A second `!roll` while one is open is refused with a private message to the
  loot master; the open session is unchanged.
- If the item is excluded (section 6), the addon says so and opens no session.
- On opening, the addon announces: `Rolling for [item]: /roll 100 main spec, /roll 99 off spec.`
  (if Forever lets addons post in raid chat; otherwise the loot master's own `!roll` line is the
  announcement).

### 4.2 Rolling

Raiders use the game's own `/roll`. The addon reads the system message
`<name> rolls <n> (1-<max>)`.

| Roll | Counts as |
| --- | --- |
| `(1-100)` | Main spec (MS) |
| `(1-99)` | Off spec (OS) |
| Any other range | Ignored, and flagged for the loot master |

- Only rolls made while the session is open count.
- Only raid members count. Anyone else is ignored and flagged.
- **A character's first valid roll is the one that counts.** Later rolls by the same character in the
  same session are ignored and flagged. A raider who wants to switch from MS to OS (or back) asks the
  loot master, who can `!undo` and reopen.
- An MS roll on an item the character's class can't use (armour type, weapon type, class-only item) is
  **flagged, not blocked**. The same for an MS roll whose spec doesn't fit the item's role, when the
  addon can tell (for example a tank trinket rolled by a healer's main spec). The loot master decides.

### 4.3 Closing: `!close`

The loot master types `!close` in raid chat. The addon closes the session and decides the winner by
section 5, then announces it with the reason, for example:

`Thrall wins [Striker's Mark] (MS, +0, rolled 87). Jaina rolled 95 but has +1.`

If no one rolled: `No rolls for [item].` The item is recorded as unclaimed; the loot master does
what they like with it (bank, disenchant), and a hand-off to someone is recorded as delivery only.

### 4.4 Undo: `!undo`

`!undo` reverses the most recent award: the winner's +1 (if any) is taken back and the award is
recorded as undone, with both events kept. The loot master can then `!roll` the item again. Only the
latest award can be undone in game; older ones are corrected in the Windows app.

## 5. Who wins

Rolls are sorted into tiers. The first tier with any roll decides the item; later tiers are not looked
at.

| Order | Tier | Within the tier, the winner is |
| --- | --- | --- |
| 1 | Guild main spec: linked and unlinked guild characters, `(1-100)` | The lowest player +1; then the highest roll |
| 2 | PUG main spec, `(1-100)` | The lowest PUG +1 for tonight; then the highest roll |
| 3 | Off spec, everyone, `(1-99)` | The highest roll |

- **PUG priority is a setting** with three values: `after-guild-ms` (the table above; **proposed
  default**), `equal` (PUGs join tier 1, compared by their night +1), `os-only` (a PUG's `(1-100)`
  counts as OS).
- **Off spec ignores +1** (**proposed**): the highest OS roll wins, whoever has won before.

### 5.1 Ties

A tie is two or more characters in the deciding tier with the same +1 (tier 1 and 2) and the same
roll.

1. The addon names the tied players and asks them to roll again, in raid chat or raid warning (the
   `tieChannel` setting): `Tie on [item]: Thrall and Jaina, /roll 100 again.`
2. Only the tied characters' rolls count, in the same range they first rolled. The first reroll of
   each counts.
3. When every tied character has rerolled, the addon decides at once and announces. If the loot master
   types `!close` before then, the tie is decided among those who rerolled; if none did, the tie is
   announced again.
4. A tie on the reroll starts another round, the same way.

## 6. Excluded items

Excluded items are outside MS>OS+1: no roll session, no +1. The loot master gives them as the guild
decides (officers, a council, a list).

- **Always excluded:** legendary quality (quality 5) and above.
- **The exclusion list:** item IDs kept in the Windows app and sent to the addon with the import
  string. Use it for items that serve no one, recipes, quest items, or anything else.
- **BoE items:** excluded automatically when the `excludeBoE` setting is on (**open**: default off,
  pending the guild's call).

When an excluded item goes to someone (master loot or trade), the addon records it as an excluded
award, with no +1 change.

## 7. The +1 count

- **A main-spec win adds +1 to the player**: to the linked player, or, for an unlinked guild character,
  to that character under its own name.
- **An off-spec win adds nothing. An excluded item adds nothing.**
- **PUGs** carry a +1 for tonight only, used only to order PUG main-spec rolls; it is dropped at the
  end of the session.
- **Reset: open (parked).** Every raid night, every lockout or every content phase. Until it is set,
  counts run from the first logged raid. When it is set, the Windows app applies it: it sends the
  addon a new baseline (section 10).

## 8. Delivery

Forever has master loot and need-before-greed, and drops can be traded until equipped. The addon marks
an award **delivered** when the winner receives the item:

- by master loot (the game's "X receives loot: [item]" message for the winner), or
- by trade (a completed trade from the loot master, or the holder, to the winner containing the item).

At the end of the session the addon lists undelivered awards for the loot master. The export carries
each award's delivery state; the app shows undelivered ones in its review.

## 9. Unlinked guild characters

A guild character that the app hasn't linked yet can still roll and win. It counts as its own player
under its character name, starting at +0, and the announcement marks it as unlinked. When the app
links it to a player, its wins and +1 move to that player from then on. **An award is never reversed
because of a later link.**

## 10. What the addon keeps, and the app's baseline

- The addon records every event (section 11) in its saved data, and works out each player's current
  +1 as **the baseline from the last import + the main-spec wins since**.
- The Windows app sends the baseline in its import string: the +1 per player as of the last export it
  took in, after any corrections or a reset. On import, the addon drops the events that export covered.
- So the app is never needed during a raid, and a correction made in the app reaches the addon with
  the next import.

## 11. What the addon records by itself

| Record | Source |
| --- | --- |
| Session start and end | First boss pull (or first `!roll`) to leaving the instance or disbanding |
| Encounters | The game's encounter start and end events: every attempt, with success or wipe and times (to confirm in Forever, probe) |
| Attendance | A raid roster snapshot at session start, at each successful kill and at session end: name, class, level, guild rank (none = PUG) |
| Rolls | Every roll in an open session, valid or flagged |
| Awards | Winner, tier, roll, +1 before and after, reason |
| Ties and rerolls | Each round |
| Exclusions | Item, reason (quality, list, BoE) and who received it |
| Delivery | Master-loot or trade hand-off to the winner |
| Undo | The award reversed |
| Spec overrides | The loot master's per-night spec changes |

Every event has an ID unique to the loot master's account (`<session id>:<n>`), so importing the same
export twice, or an export that overlaps an earlier one, adds nothing twice.

## 12. Settings

| Setting | Values | Default |
| --- | --- | --- |
| `lootMasters` | Character names | The character that installs it |
| `announceChannel` | `RAID`, `RAID_WARNING` | `RAID_WARNING` |
| `tieChannel` | `RAID`, `RAID_WARNING` | `RAID_WARNING` |
| `pugPriority` | `after-guild-ms`, `equal`, `os-only` | `after-guild-ms` (proposed) |
| `excludeBoE` | on, off | off (open) |
| `saveReminder` | on, off | on: offer the Save button (a `/reload`) out of combat after each kill |

## 13. Commands

| Command | Where | Who | What it does |
| --- | --- | --- | --- |
| `!roll [item]` | Raid chat or raid warning | Loot master | Opens a roll session for the linked item |
| `!close` | Raid chat or raid warning | Loot master | Closes it and announces the winner |
| `!undo` | Raid chat or raid warning | Loot master | Reverses the latest award |
| `/lbl` | Slash command | Anyone | Opens the addon's window (passive copies show the window only) |
| `/lbl export` | Slash command | Loot master | Opens the export box |
| `/lbl import` | Slash command | Loot master | Opens the import box |
| `/lbl spec <character> <spec>` | Slash command | Loot master | Overrides a character's spec for tonight |
