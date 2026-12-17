// Tests for app/ui/core.js. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../app/ui/core.js";

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

test("detect: every supported export, and helpful refusals", () => {
  assert.equal(C.detect(fx("attendwise.csv")).kind, "attendwise");
  assert.equal(C.detect(fx("gargul.json")).kind, "gargul-json");
  assert.equal(C.detect(fx("gargul_tmb.csv")).kind, "gargul-tmb");
  assert.equal(C.detect(fx("gargul_custom.txt")).kind, "gargul-custom");
  assert.equal(C.detect("\uFEFF" + fx("attendwise.csv")).kind, "attendwise", "a byte-order mark is fine");
  assert.match(C.detect("").error, /empty/);
  assert.match(C.detect("[{").error, /cut short/);
  assert.match(C.detect("hello").error, /Not recognised/);
  assert.match(C.detect('[{"a":1}]').error, /isn't a Gargul/);
});

test("CSV: quotes, commas and line endings", () => {
  assert.deepEqual(C.parseCsv('a,"b,c","d ""e"""\r\n1,2,3\n'), [["a", "b,c", 'd "e"'], ["1", "2", "3"]]);
});

test("Attendwise: nights, statuses and odd rows", () => {
  const { nights, problems } = C.parseAttendwise(fx("attendwise.csv"));
  assert.equal(nights.length, 5);
  const ony = nights.find((n) => n.date === "2026-12-09");
  assert.equal(ony.raid, "Onyxia");
  assert.equal(ony.rows.Brannoc.status, "attended");
  assert.equal(ony.rows.Brannoc.class, "PALADIN");
  assert.equal(problems.length, 0);
  const odd = C.parseAttendwise('date,raid,player,class,status,minutes,late,left_early,bosses\n2026-12-01,"Hyjal, wing 1",Ann-Forever,MAGE,ATTENDED,10,yes,no,2\n2026-12-01,"Hyjal, wing 1",Ann,MAGE,bench,0,no,no,0\nbad,,,,\n2026-12-01,X,Bob,MAGE,sleeping,0,no,no,0');
  const n = odd.nights.find((x) => x.raid === "Hyjal, wing 1");
  assert.equal(n.rows.Ann.status, "attended", "realm stripped; the better of two statuses kept");
  assert.equal(n.rows.Ann.late, false, "late only if late on every row");
  assert.equal(odd.problems.length, 2, "a broken line and an unknown status are reported");
  assert.equal(odd.nights.find((x) => x.raid === "X").rows.Bob.status, "absent");
});

test("Gargul: JSON, TMB and custom give the same awards", () => {
  const j = C.parseGargulJson(JSON.parse(fx("gargul.json"))).loot;
  const t = C.parseGargulTmb(fx("gargul_tmb.csv")).loot;
  const c = C.parseGargulCustom(fx("gargul_custom.txt")).loot;
  assert.equal(j.length, 8); assert.equal(t.length, 8); assert.equal(c.length, 8);
  assert.ok(j[0].item, "JSON carries the item name");
  assert.equal(j[0].quality, 4);
  assert.equal(j[0].character, t[0].character);
  assert.equal(j[0].itemId, c[0].itemId);
  assert.ok(!j.some((x) => /-/.test(x.character)), "realms stripped");
  assert.ok(j.some((x) => x.character === "Disenchanted") === t.some((x) => x.character === "Disenchanted"));
});

test("import: preview, apply, and re-import adds nothing twice", () => {
  let db = C.emptyDb();
  const aw = C.parseImport(fx("attendwise.csv"));
  const pv = C.previewImport(db, aw);
  assert.equal(pv.newNights, 5);
  assert.ok(pv.newCharacters.length >= 26);
  db = C.applyImport(db, aw, 1);
  db = C.applyImport(db, C.parseImport(fx("gargul.json")), 2);
  const again = C.previewImport(db, C.parseImport(fx("gargul.json")));
  assert.equal(again.newLoot, 0); assert.equal(again.knownLoot, 8);
  db = C.applyImport(db, C.parseImport(fx("gargul_tmb.csv")), 3);
  assert.equal(Object.keys(db.loot).length, 8, "TMB rows carry Gargul's checksum, so they match the JSON");
  const re = C.previewImport(db, aw);
  assert.equal(re.newNights, 0); assert.equal(re.replacedNights, 5);
  assert.equal(db.log.length, 3);
});

test("people: linking, alts and suggestions", () => {
  let db = C.applyImport(C.emptyDb(), C.parseImport(fx("attendwise.csv")));
  const id = C.addPlayer(db, "hollowpine", 2);
  assert.equal(C.addPlayer(db, "HollowPine"), id, "the same handle is one player");
  C.linkCharacter(db, "Maerith", id);
  assert.equal(C.suggestPlayer(db, "Maerithh"), id);
  assert.equal(C.suggestPlayer(db, "Zzz"), null);
  C.linkCharacter(db, "Morrow", id);
  const swap = db.nights["2026-12-13|Barrow Deeps"];
  assert.ok(swap.rows.Morrow && !swap.rows.Maerith, "the sample swaps to the alt that night");
  const s = C.standings(db, { weeks: 0 }).list.find((p) => p.id === id);
  assert.deepEqual(s.characters.sort(), ["Maerith", "Morrow"]);
  assert.throws(() => C.addPlayer(db, "  "), /Discord handle/);
  C.removePlayer(db, id);
  assert.equal(db.characters.maerith.player, null);
});

test("standings: percentages, bench, window, PUGs", () => {
  const db = JSON.parse(fx("sample_db.json"));
  const { list, nights } = C.standings(db, { weeks: 0, today: new Date(2026, 11, 17) });
  assert.equal(nights.length, 5);
  const gm = list.find((p) => p.name === "lanternkeeper");
  assert.equal(gm.pct, 100);
  assert.ok(!list.some((p) => p.name === "Zelnar"), "PUGs are left out");
  assert.ok(list.some((p) => p.name === "Quillon" && !p.linked), "unlinked characters are listed under their own name");
  for (const p of list) assert.equal(p.credited, p.attended + p.bench, "bench counts by default");
  db.settings.benchCounts = false;
  for (const p of C.standings(db, { weeks: 0 }).list) assert.equal(p.credited, p.attended);
  db.settings.countFrom = "first";
  const q = C.standings(db, { weeks: 0 }).list.find((p) => p.name === "Quillon");
  assert.equal(q.nightsCounted, 3, "counted from the first night they appear");
  assert.equal(C.standings(db, { weeks: 1, today: new Date(2026, 11, 17) }).nights.length, 4, "window: on or after 10 Dec");
  assert.equal(C.standings(db, { weeks: 0, raid: "Onyxia" }).nights.length, 2);
});

test("exports: viewer data, backup round trip, Discord", () => {
  const db = JSON.parse(fx("sample_db.json"));
  const v = C.viewerData(db, new Date(2026, 11, 17, 19, 30));
  assert.equal(v.schema, 2); assert.equal(v.nights.length, 5); assert.equal(v.loot.length, 8);
  assert.equal(v.generatedAt, "2026-12-17T19:30");
  const restored = C.applyImport(C.emptyDb(), C.parseImport(JSON.stringify(C.backupData(db))));
  assert.equal(Object.keys(restored.nights).length, 5);
  assert.equal(Object.keys(restored.players).length, 25);
  const msg = C.discordNight(db, "2026-12-09|Onyxia");
  assert.match(msg[0], /^\*\*Onyxia, Wed 9 Dec\*\*/);
  assert.match(msg.join("\n"), /Loot:/);
  for (const m of C.discordStandings(db, { weeks: 0 })) assert.ok(m.length <= 1900);
  assert.equal(C.splitMessage(Array(100).fill("x".repeat(100))).length, 6);
  assert.ok(C.validWebhook("https://discord.com/api/webhooks/123/abc-DEF_9"));
  assert.ok(!C.validWebhook("https://evil.example/api/webhooks/1/x"));
});
