# Changelog

## 1.0.1 · 18 Dec 2026

- Identity: the Low Battery Lounge, a WoW: Forever PvE Europe Alliance guild, named in the app's
  sidebar, its new About card (Settings), the installer and the online sheet.
- Authorship made consistent with the licence: by Skeletor, Copyright © 2026 Skeletor, MIT (the
  installer had named the guild as publisher and "MIT" as the copyright).
- Sample data: Gargul roll types MS and OS only.

## 1.0.0 · 17 Dec 2026 · LBL Raid Attendance

The loot manager is scrapped; the repository is now the attendance tracker.

- Windows app (Tauri): imports Attendwise attendance and Gargul loot (JSON, TMB or default custom
  format) by paste, file or drag and drop, with a preview before anything changes.
- Players: link characters to players by Discord handle (type and Enter), alts and swaps, PUGs, hide.
- Standings, a night-by-night sheet, and each night's roster with Gargul's loot.
- Publish: online-sheet data for the Claude artifact, Discord messages (copy, or post via a webhook),
  backups. Local save with a dated backup each day; undo.
- The online sheet (`viewer/`) shows attendance instead of loot standings.
