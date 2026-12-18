<p align="center"><img src="art/teacup.png" width="128" alt="Low Battery Lounge teacup icon"></p>

# LBL Raid Attendance

*Raid attendance for the Low Battery Lounge, a World of Warcraft: Forever PvE Europe Alliance guild.*

A Windows app that keeps the guild's attendance from the addons you already run, and an online sheet
anyone with the link can check.

- **In game:** [Attendwise](https://github.com/DanielArpadfalvi/forever-workshop/tree/main/Attendwise)
  records who was there each night (roster snapshots, bosses, the bench, late arrivals and early
  leavers). [Gargul](https://github.com/papa-smurf/Gargul) hands out the loot.
- **The Windows app** (`app/`): paste their exports, link characters to players by Discord handle,
  and see standings, a night-by-night sheet and each night's roster and loot. It prepares the data
  for the online sheet and Discord messages, and can post to a Discord channel through a webhook.
- **The online sheet** (`viewer/`): the guild's read-only attendance page, published as a Claude
  artifact and refreshed from the app's "Copy online-sheet data".

## Install

Download the latest build from the repository's **`builds` branch** (every push to `main` replaces
it), or from the latest **Actions › Build** run (artifact `lbl-raid-attendance-windows`):

- `LBL Raid Attendance_<version>_x64-setup.exe`: installer for your Windows user (no admin rights).
- `LBL Raid Attendance_<version>_x64_en-US.msi`: the same as an MSI.
- `LBL Raid Attendance portable.exe`: runs without installing.

The app isn't code-signed, so Windows SmartScreen may say it doesn't recognise it: **More info ›
Run anyway**. It needs Microsoft Edge WebView2, which Windows 10 and 11 already have (the installer
fetches it if not).

## Use

1. **Import** (left menu). In game: `/attend export` (Attendwise), or Gargul's loot export window
   (JSON is best: Settings › Exporting loot › Format: JSON). Copy, alt-tab, paste. The app recognises
   which addon it came from and shows what will change before you import.
2. **Players.** New characters wait here. Type the player's Discord handle and press Enter: a handle
   you've used before links the character to that player (alts and swaps), a new one adds the
   player. Mark PUGs so they stay out of the standings.
3. **Standings, Sheet, Nights** show the attendance; **Publish** copies the online-sheet data, a
   Discord message or a backup; **Settings** holds the window, the bench rule, ranks and the
   Discord webhook.

Data is saved in `%APPDATA%\com.lowbatterylounge.raidattendance\`, with a dated backup each day
(the last 60 days kept).

### Rules the app applies

- A night is keyed by date and raid. Re-importing an Attendwise export replaces the nights it
  covers (the newer export wins) and keeps older nights.
- Gargul awards are added once each, matched by Gargul's checksum (or date, time, item and winner).
- A player's night is the best status among their characters that night (attended, bench,
  partial, absent). Attendance % = attended (+ bench, if the bench counts) ÷ nights in the window,
  or ÷ nights since their first night if you choose that in Settings.

## Develop

```
npm test                    # the import parsers and attendance maths (Node 22)
npm run sample              # regenerate the sample exports and the viewer's sample data
cd app && npx tauri dev     # run the app (needs Rust and the Tauri prerequisites)
```

The interface (`app/ui/`) is plain HTML, CSS and JavaScript; `app/ui/core.js` holds every data rule
and is what the tests run. The Windows shell (`app/src-tauri/`) saves the data and posts to Discord.
GitHub Actions builds the Windows app on every push to `main`.

## Licence

By Skeletor. MIT, see [LICENSE](LICENSE). The crest and icons are the Low Battery Lounge's own, for guild use.
