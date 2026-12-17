# Changelog

## 1.0.0 · 17 Dec 2026 · LBL Raid Attendance

The loot manager is scrapped; the repository is now the attendance tracker.

- Windows app (Tauri): imports Attendwise attendance and Gargul loot (JSON, TMB or default custom
  format) by paste, file or drag and drop, with a preview before anything changes.
- Players: link characters to players by Discord handle (type and Enter), alts and swaps, PUGs, hide.
- Standings, a night-by-night sheet, and each night's roster with Gargul's loot.
- Publish: online-sheet data for the Claude artifact, Discord messages (copy, or post via a webhook),
  backups. Local save with a dated backup each day; undo.
- The online sheet (`viewer/`) shows attendance instead of loot standings.
