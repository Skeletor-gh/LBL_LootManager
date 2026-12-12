# Changelog

## 0.0.1 · 12 Dec 2026 · stage 1: rules and format

Nothing to install in game yet: this release is the agreed design the addon and app are built on.

- `docs/RULES.md`: the loot rules and what the addon does at each step.
- `docs/FORMAT.md` and `schema/`: the `!LBL:` copy-and-paste string, and the export, import and viewer
  payloads, with examples.
- `tools/lblstring.py`: reference codec, cross-checked against LibDeflate 1.0.2 (vendored in the addon).
- `viewer/`: the ledger prototype on sample data.
- `art/`: the guild crest cleaned to transparency, the teacup icon, TGA icons and `lbl.ico`.
- CI: codec and schema tests on every push.
