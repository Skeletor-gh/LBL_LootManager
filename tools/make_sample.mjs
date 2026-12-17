// Writes invented sample exports (tests/fixtures/) and the viewer's sample data (viewer/data.json),
// by running them through the app's own import code. Run: node tools/make_sample.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import * as C from "../app/ui/core.js";

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];

// discord, rankIndex, [ [character, CLASS], ... ]  (first = main)
const ROSTER = [
  ["lanternkeeper", 0, [["Brannoc", "PALADIN"]]],
  ["mossbeard", 1, [["Thrumgar", "WARRIOR"]]],
  ["velvetmoth", 1, [["Aelinwe", "PRIEST"]]],
  ["quietember", 1, [["Corvane", "MAGE"]]],
  ["teacupknight", 2, [["Oswin", "WARRIOR"]]],
  ["ironkettle", 2, [["Dorrik", "WARRIOR"]]],
  ["sleepyowl", 2, [["Feyra", "DRUID"]]],
  ["nightjar", 2, [["Kestrel", "ROGUE"]]],
  ["fernshadow", 2, [["Lysandre", "HUNTER"]]],
  ["bramblejack", 2, [["Tobble", "WARLOCK"]]],
  ["hollowpine", 2, [["Maerith", "PRIEST"], ["Morrow", "WARLOCK"]]],
  ["candlewick", 2, [["Seren", "MAGE"]]],
  ["duskvane", 2, [["Vexa", "WARLOCK"]]],
  ["oakenhearth", 2, [["Haldor", "PALADIN"]]],
  ["rustlewind", 2, [["Pip", "ROGUE"]]],
  ["copperfinch", 2, [["Ardyn", "HUNTER"]]],
  ["lowtide", 2, [["Isolde", "MAGE"]]],
  ["grimsby", 3, [["Grimsby", "WARRIOR"]]],
  ["sunpetal", 2, [["Elowen", "DRUID"]]],
  ["wanderingstar", 3, [["Thessaly", "PRIEST"]]],
  ["mapleguard", 3, [["Ronan", "PALADIN"]]],
  ["bluebell", 3, [["Nessa", "HUNTER"]]],
  ["smokestack", 3, [["Bram", "WARLOCK"]]],
  ["kettledrum", 4, [["Ottilie", "ROGUE"]]],
  ["slowfuse", 4, [["Fenwick", "MAGE"]]],
];
const UNLINKED = [["Quillon", "ROGUE"]];               // a new guild member the app hasn't linked yet
const PUGS = [["Zelnar", "HUNTER"], ["Korvash", "WARRIOR"]];

// Forever's raids from 9 Dec 2026 (Attendwise's short names).
const NIGHTS = [
  ["2026-12-09", "Onyxia", 1], ["2026-12-10", "Hyjal", 5], ["2026-12-13", "Barrow Deeps", 4],
  ["2026-12-14", "Onyxia", 1], ["2026-12-16", "Hyjal", 5],
];
const ONY = [[18404, "Onyxia Tooth Pendant"], [17064, "Shard of the Scale"], [17078, "Sapphiron Drape"], [18813, "Ring of Binding"],
  [17068, "Deathbringer"], [17075, "Vis'kag the Bloodletter"], [18205, "Eskhandar's Collar"], [16963, "Helm of Wrath"],
  [16955, "Judgement Crown"], [16914, "Netherwind Crown"], [16921, "Halo of Transcendence"], [16939, "Dragonstalker's Helm"]];

const csv = ["date,raid,player,class,status,minutes,late,left_early,bosses"];
const gargul = [];
for (const [date, raid, bosses] of NIGHTS) {
  const len = raid === "Onyxia" ? 55 : raid === "Hyjal" ? 190 : 150;
  const people = [];
  for (const [d, , chars] of ROSTER) {
    let ch = chars[0];
    if (d === "hollowpine" && date === "2026-12-13") ch = chars[1];      // a swap to the alt
    people.push(ch);
  }
  if (date >= "2026-12-13") people.push(...UNLINKED);
  if (raid !== "Onyxia") people.push(pick(PUGS));
  for (const [name, cls] of people) {
    const r = rnd();
    let status = r < 0.74 ? "attended" : r < 0.82 ? "bench" : r < 0.9 ? "partial" : "absent";
    if (name === "Brannoc") status = "attended";
    const minutes = status === "attended" ? len - Math.floor(rnd() * 15) : status === "partial" ? Math.floor(len * (0.2 + rnd() * 0.3)) : 0;
    const late = status === "attended" && rnd() < 0.08, early = status !== "absent" && status !== "bench" && rnd() < 0.06;
    const b = status === "attended" ? bosses : status === "partial" ? Math.floor(bosses / 2) : 0;
    csv.push([date, raid, name, cls, status, minutes, late ? "yes" : "no", early ? "yes" : "no", b].join(","));
  }
  if (raid === "Onyxia") {
    const [y, m, d] = date.split("-").map(Number);
    let ts = Math.floor(new Date(y, m - 1, d, 20, 41).getTime() / 1000);
    const used = new Set();
    for (let i = 0; i < 4; i++) {
      let it; do it = pick(ONY); while (used.has(it[0])); used.add(it[0]);
      const winner = i === 3 && rnd() < 0.5 ? "_disenchanted" : pick(people.filter((p) => !PUGS.some((q) => q[0] === p[0])))[0] + "-Forever";
      gargul.push({ checksum: `c${date.replace(/-/g, "")}${i}0000000000`.slice(0, 20), timestamp: ts, itemID: it[0],
        itemLink: `|cffa335ee|Hitem:${it[0]}::::::::60:::::|h[${it[1]}]|h|r`, awardedTo: winner, awardedBy: "Brannoc-Forever",
        OS: rnd() < 0.2, SR: false, received: true, winningRollType: pick(["MS", "MS", "OS", "+1"]) });
      ts += 60 + Math.floor(rnd() * 120);
    }
  }
}

mkdirSync("tests/fixtures", { recursive: true });
writeFileSync("tests/fixtures/attendwise.csv", csv.join("\n"));
writeFileSync("tests/fixtures/gargul.json", JSON.stringify(gargul));
writeFileSync("tests/fixtures/gargul_tmb.csv", ["dateTime,character,itemID,offspec,id",
  ...gargul.map((g) => [C.localDate(g.timestamp), g.awardedTo, g.itemID, g.OS ? 1 : 0, g.checksum].join(","))].join("\n"));
writeFileSync("tests/fixtures/gargul_custom.txt", gargul.map((g) => `${g.itemID};${C.localDate(g.timestamp)} ${C.localTime(g.timestamp)};${g.awardedTo}`).join("\n"));

// The viewer's sample: the same exports, imported and linked the way the loot master would.
let db = C.emptyDb();
db = C.applyImport(db, C.parseImport(csv.join("\n")));
db = C.applyImport(db, C.parseImport(JSON.stringify(gargul)));
for (const [discord, rank, chars] of ROSTER) {
  const id = C.addPlayer(db, discord, rank);
  for (const [name] of chars) C.linkCharacter(db, name, id);
}
for (const [name] of PUGS) db.characters[C.charKey(name)].pug = true;
const data = C.viewerData(db, new Date(2026, 11, 17, 19, 30));
data.sample = true;
writeFileSync("viewer/data.json", JSON.stringify(data, null, 1));
writeFileSync("tests/fixtures/sample_db.json", JSON.stringify(db, null, 1));
console.log(`sample: ${NIGHTS.length} nights, ${csv.length - 1} attendance rows, ${gargul.length} awards`);
