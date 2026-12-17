// LBL Raid Attendance: data model, import parsers and attendance maths.
// Pure functions, no DOM: the app uses them, and tests/core.test.mjs runs them under Node.

export const DB_VERSION = 1;
export const STATUSES = ["attended", "bench", "partial", "absent"];
export const CLASSES = ["WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "SHAMAN", "MAGE", "WARLOCK", "DRUID"];
export const DEFAULT_RANKS = ["Guild Master", "Officer", "Raider", "Member", "Trial"];

export function emptyDb() {
  return {
    v: DB_VERSION,
    players: {},      // id -> { id, discord, rankIndex, note }
    characters: {},   // lower-case name -> { name, class, player (id|null), pug, hidden }
    nights: {},       // "YYYY-MM-DD|Raid" -> { date, raid, importedAt, rows: { Name: row } }
    loot: {},         // key -> { key, date, time, character, itemId, item, quality, os, rollType, source }
    log: [],          // [{ at, kind, summary }], newest last
    settings: {
      guild: "Low Battery Lounge",
      ranks: DEFAULT_RANKS.slice(),
      officerRanks: 2,          // rank index below this = officer (0 GM, 1 Officer)
      weeks: 8,                 // attendance window; 0 = all nights
      benchCounts: true,        // bench counts as attended
      countFrom: "window",      // "window": every night in the window; "first": from the player's first night
      webhook: "",              // Discord webhook URL (optional)
    },
  };
}

// Fills in anything an older or hand-edited database lacks.
export function normalizeDb(db) {
  const base = emptyDb();
  if (!db || typeof db !== "object") return base;
  const out = { ...base, ...db, settings: { ...base.settings, ...(db.settings || {}) } };
  for (const k of ["players", "characters", "nights", "loot"]) if (!out[k] || typeof out[k] !== "object") out[k] = {};
  if (!Array.isArray(out.log)) out.log = [];
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- CSV

export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  const s = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}

// ------------------------------------------------------------------------------------------------------------ helpers

export const stripRealm = (n) => String(n || "").trim().replace(/-.*$/, "");
export const charKey = (n) => stripRealm(n).toLowerCase();
const yes = (v) => /^(yes|true|1)$/i.test(String(v).trim());
const pad = (n) => String(n).padStart(2, "0");
export function localDate(ts) { const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function localTime(ts) { const d = new Date(ts * 1000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function itemNameFromLink(link) { const m = /\[([^\]]+)\]/.exec(String(link || "")); return m ? m[1] : null; }
export function qualityFromLink(link) {
  const m = /\|c(?:ff|FF)([0-9a-fA-F]{6})/.exec(String(link || ""));
  const map = { "9d9d9d": 0, ffffff: 1, "1eff00": 2, "0070dd": 3, a335ee: 4, ff8000: 5, e6cc80: 6 };
  return m ? (map[m[1].toLowerCase()] ?? null) : null;
}
const STATUS_RANK = { attended: 3, bench: 2, partial: 1, absent: 0 };
export const betterStatus = (a, b) => ((STATUS_RANK[a] ?? -1) >= (STATUS_RANK[b] ?? -1) ? a : b);

// ------------------------------------------------------------------------------------------------------------ detect

// Works out what a paste or a dropped file is. Returns { kind, label } or { kind: null, error }.
export function detect(text) {
  const t = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!t) return { kind: null, error: "Nothing to import: the paste is empty." };
  const first = t.split(/\r?\n/, 1)[0].trim().toLowerCase().replace(/\s+/g, "");
  if (first.startsWith("date,raid,player,class,status")) return { kind: "attendwise", label: "Attendwise attendance CSV" };
  if (first.startsWith("datetime,character,itemid,offspec")) return { kind: "gargul-tmb", label: "Gargul loot export (TMB format)" };
  if (t[0] === "[" || t[0] === "{") {
    let j;
    try { j = JSON.parse(t); } catch { return { kind: null, error: "This looks like JSON but doesn't parse. Was the copy cut short?" }; }
    if (j && j.kind === "lbl-attendance-backup") return { kind: "backup", label: "LBL Raid Attendance backup", json: j };
    const arr = Array.isArray(j) ? j : Object.values(j || {});
    if (arr.length && arr.every((e) => e && typeof e === "object" && "awardedTo" in e)) return { kind: "gargul-json", label: "Gargul loot export (JSON)", json: arr };
    if (!arr.length) return { kind: null, error: "The JSON is empty: nothing to import." };
    return { kind: null, error: "This JSON isn't a Gargul loot export or an LBL backup." };
  }
  const lines = t.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length && lines.every((l) => /^\d+;\d{4}-\d{2}-\d{2} \d{2}:\d{2};[^;]+$/.test(l.trim()))) {
    return { kind: "gargul-custom", label: "Gargul loot export (default custom format)" };
  }
  return { kind: null, error: "Not recognised. Paste an Attendwise CSV (/attend export), or a Gargul loot export in JSON, TMB or its default custom format." };
}

// ------------------------------------------------------------------------------------------------------------ parsers

// Attendwise: date,raid,player,class,status,minutes,late,left_early,bosses  (one row per player per night)
export function parseAttendwise(text) {
  const rows = parseCsv(text);
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const need = ["date", "raid", "player", "status"];
  for (const n of need) if (col(n) < 0) throw new Error(`The Attendwise CSV has no "${n}" column.`);
  const nights = {}, problems = [];
  rows.forEach((r, i) => {
    const date = (r[col("date")] || "").trim(), raid = (r[col("raid")] || "").trim(), player = stripRealm(r[col("player")]);
    let status = (r[col("status")] || "").trim().toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !raid || !player) { problems.push(`Line ${i + 2}: missing date, raid or player; skipped.`); return; }
    if (!STATUSES.includes(status)) { problems.push(`Line ${i + 2}: unknown status "${status}" for ${player}; read as absent.`); status = "absent"; }
    const key = `${date}|${raid}`;
    const night = nights[key] || (nights[key] = { date, raid, rows: {} });
    const row = {
      status,
      class: (col("class") >= 0 ? (r[col("class")] || "").trim().toUpperCase() : "") || null,
      minutes: Number(r[col("minutes")]) || 0,
      late: col("late") >= 0 && yes(r[col("late")]),
      early: col("left_early") >= 0 && yes(r[col("left_early")]),
      bosses: Number(r[col("bosses")]) || 0,
    };
    const prev = night.rows[player];
    if (prev) { // the same player twice in one night: keep the better status, add up the rest
      row.status = betterStatus(prev.status, row.status);
      row.minutes = Math.max(prev.minutes, row.minutes);
      row.bosses = Math.max(prev.bosses, row.bosses);
      row.late = prev.late && row.late; row.early = prev.early && row.early;
      row.class = row.class || prev.class;
    }
    night.rows[player] = row;
  });
  return { nights: Object.values(nights), problems };
}

function lootKey(e) { return e.checksum || `${e.date}|${e.time || ""}|${e.itemId}|${e.character.toLowerCase()}`; }
const DISENCHANTED = (n) => /^_?disenchant/i.test(n);

// Gargul JSON: the raw AwardHistory entries (Settings > Exporting loot > JSON).
export function parseGargulJson(arr) {
  const loot = [], problems = [];
  arr.forEach((e, i) => {
    const ts = Number(e.timestamp), itemId = Number(e.itemID) || Number((/item:(\d+)/.exec(e.itemLink || "") || [])[1]);
    if (!ts || !itemId || !e.awardedTo) { problems.push(`Entry ${i + 1}: missing time, item or winner; skipped.`); return; }
    const character = DISENCHANTED(e.awardedTo) ? "Disenchanted" : stripRealm(e.awardedTo);
    const x = {
      date: localDate(ts), time: localTime(ts), character, itemId,
      item: itemNameFromLink(e.itemLink), quality: qualityFromLink(e.itemLink),
      os: !!e.OS && e.OS !== 0, sr: !!e.SR && e.SR !== 0, rollType: e.winningRollType && e.winningRollType !== "-" ? String(e.winningRollType) : null,
      checksum: e.checksum ? String(e.checksum) : null, source: "gargul",
    };
    x.key = lootKey(x);
    loot.push(x);
  });
  return { loot, problems };
}

// Gargul TMB CSV: dateTime,character,itemID,offspec,id
export function parseGargulTmb(text) {
  const rows = parseCsv(text);
  rows.shift();
  const loot = [], problems = [];
  rows.forEach((r, i) => {
    const date = (r[0] || "").trim().slice(0, 10), name = (r[1] || "").trim(), itemId = Number(r[2]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !name || !itemId) { problems.push(`Line ${i + 2}: missing date, character or item; skipped.`); return; }
    const x = { date, time: null, character: DISENCHANTED(name) ? "Disenchanted" : stripRealm(name), itemId, item: null, quality: null,
      os: yes(r[3]), sr: false, rollType: null, checksum: (r[4] || "").trim() || null, source: "gargul" };
    x.key = lootKey(x);
    loot.push(x);
  });
  return { loot, problems };
}

// Gargul's default custom format: @ID;@DATE @TIME;@WINNER
export function parseGargulCustom(text) {
  const loot = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^(\d+);(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2});(.+)$/.exec(line.trim());
    if (!m) continue;
    const name = m[4].trim();
    const x = { date: m[2], time: m[3], character: DISENCHANTED(name) ? "Disenchanted" : stripRealm(name), itemId: Number(m[1]),
      item: null, quality: null, os: null, sr: false, rollType: null, checksum: null, source: "gargul" };
    x.key = lootKey(x);
    loot.push(x);
  }
  return { loot, problems: [] };
}

// Parses any supported paste. Returns { kind, label, nights?, loot?, backup?, problems }.
export function parseImport(text) {
  const d = detect(text);
  if (!d.kind) throw new Error(d.error);
  if (d.kind === "attendwise") return { ...d, ...parseAttendwise(text) };
  if (d.kind === "gargul-json") return { ...d, ...parseGargulJson(d.json) };
  if (d.kind === "gargul-tmb") return { ...d, ...parseGargulTmb(text) };
  if (d.kind === "gargul-custom") return { ...d, ...parseGargulCustom(text) };
  if (d.kind === "backup") return { ...d, backup: d.json.db, problems: [] };
  throw new Error("Unknown import.");
}

// ------------------------------------------------------------------------------------------------------------ merge

// What an import would change, without changing anything. Used for the preview.
export function previewImport(db, parsed) {
  const p = { newNights: 0, replacedNights: 0, rows: 0, newCharacters: [], newLoot: 0, knownLoot: 0, lootDates: new Set() };
  const seen = new Set();
  const noteChar = (name) => {
    const k = charKey(name);
    if (!k || k === "disenchanted" || db.characters[k] || seen.has(k)) return;
    seen.add(k); p.newCharacters.push(stripRealm(name));
  };
  for (const n of parsed.nights || []) {
    if (db.nights[`${n.date}|${n.raid}`]) p.replacedNights++; else p.newNights++;
    for (const name of Object.keys(n.rows)) { p.rows++; noteChar(name); }
  }
  for (const l of parsed.loot || []) {
    if (db.loot[l.key]) p.knownLoot++; else p.newLoot++;
    p.lootDates.add(l.date); noteChar(l.character);
  }
  p.lootDates = [...p.lootDates].sort();
  return p;
}

// Applies an import. Attendwise nights replace the stored night of the same date and raid (a re-export is newer);
// Gargul loot is added once per award (by Gargul's checksum, or date, time, item and winner).
export function applyImport(db, parsed, now = Date.now()) {
  if (parsed.kind === "backup") {
    const restored = normalizeDb(parsed.backup);
    restored.log.push({ at: now, kind: "backup", summary: "Restored from a backup" });
    return restored;
  }
  const out = structuredClone(db);
  const addChar = (name, cls) => {
    const k = charKey(name);
    if (!k || k === "disenchanted") return;
    const c = out.characters[k] || (out.characters[k] = { name: stripRealm(name), class: null, player: null, pug: false, hidden: false });
    if (cls && CLASSES.includes(cls)) c.class = cls;
  };
  const pv = previewImport(db, parsed);
  for (const n of parsed.nights || []) {
    out.nights[`${n.date}|${n.raid}`] = { date: n.date, raid: n.raid, importedAt: now, rows: n.rows };
    for (const [name, row] of Object.entries(n.rows)) addChar(name, row.class);
  }
  for (const l of parsed.loot || []) {
    if (!out.loot[l.key]) out.loot[l.key] = l;
    addChar(l.character, null);
  }
  const bits = [];
  if (parsed.nights) bits.push(`${pv.newNights} new night${pv.newNights === 1 ? "" : "s"}, ${pv.replacedNights} updated`);
  if (parsed.loot) bits.push(`${pv.newLoot} new award${pv.newLoot === 1 ? "" : "s"}, ${pv.knownLoot} already known`);
  if (pv.newCharacters.length) bits.push(`${pv.newCharacters.length} new character${pv.newCharacters.length === 1 ? "" : "s"}`);
  out.log.push({ at: now, kind: parsed.kind, summary: `${parsed.label}: ${bits.join("; ")}` });
  if (out.log.length > 200) out.log = out.log.slice(-200);
  return out;
}

// ------------------------------------------------------------------------------------------------------------ people

let idSeq = 0;
export function newPlayerId(db) {
  let id;
  do { id = "p" + Date.now().toString(36) + (idSeq++).toString(36); } while (db.players[id]);
  return id;
}

export function addPlayer(db, discord, rankIndex = 2) {
  const handle = String(discord || "").trim();
  if (!handle) throw new Error("A player needs a Discord handle.");
  const taken = Object.values(db.players).find((p) => p.discord.toLowerCase() === handle.toLowerCase());
  if (taken) return taken.id;
  const id = newPlayerId(db);
  db.players[id] = { id, discord: handle, rankIndex, note: "" };
  return id;
}

export function linkCharacter(db, name, playerId) {
  const c = db.characters[charKey(name)];
  if (!c) throw new Error(`Unknown character ${name}.`);
  if (playerId && !db.players[playerId]) throw new Error("Unknown player.");
  c.player = playerId || null;
  if (playerId) c.pug = false;
}

export function removePlayer(db, id) {
  for (const c of Object.values(db.characters)) if (c.player === id) c.player = null;
  delete db.players[id];
}

// Characters whose names look alike (an alt named after a main): a suggestion, never applied by itself.
export function suggestPlayer(db, name) {
  const k = charKey(name);
  let best = null, bestScore = 0;
  for (const c of Object.values(db.characters)) {
    if (!c.player || charKey(c.name) === k) continue;
    const o = c.name.toLowerCase();
    let n = 0; while (n < Math.min(o.length, k.length) && o[n] === k[n]) n++;
    if (n >= 4 && n > bestScore) { bestScore = n; best = c.player; }
  }
  return best;
}

// The person behind a character: the linked player, or the character itself when unlinked.
export function ownerOf(db, name) {
  const c = db.characters[charKey(name)];
  if (c && c.player && db.players[c.player]) return { id: c.player, linked: true };
  return { id: "c:" + stripRealm(name), linked: false };
}

// ------------------------------------------------------------------------------------------------------------ maths

export function nightsInWindow(db, { weeks = db.settings.weeks, raid = "", today = new Date() } = {}) {
  const all = Object.values(db.nights).sort((a, b) => a.date.localeCompare(b.date) || a.raid.localeCompare(b.raid));
  let since = "";
  if (weeks > 0) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weeks * 7);
    since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return all.filter((n) => n.date >= since && (!raid || n.raid === raid));
}

// One person's status for a night: the best status among their characters there (a swap mid-night counts once).
export function personNight(db, night, ownerId) {
  let best = null, chars = [];
  for (const [name, row] of Object.entries(night.rows)) {
    if (ownerOf(db, name).id !== ownerId) continue;
    chars.push({ name, ...row });
    best = best ? betterStatus(best, row.status) : row.status;
  }
  return best ? { status: best, chars } : null;
}

// Standings: one entry per person (players, and unlinked characters), PUGs and hidden characters left out.
export function standings(db, opts = {}) {
  const nights = nightsInWindow(db, opts);
  const people = new Map();
  const ensure = (id) => {
    if (!people.has(id)) people.set(id, { id, nights: 0, attended: 0, bench: 0, partial: 0, absent: 0, late: 0, early: 0, bosses: 0, first: null, last: null, characters: new Set() });
    return people.get(id);
  };
  for (const n of nights) {
    const here = new Map();
    for (const [name, row] of Object.entries(n.rows)) {
      const c = db.characters[charKey(name)];
      if (c && (c.pug || c.hidden)) continue;
      const id = ownerOf(db, name).id;
      const cur = here.get(id);
      here.set(id, cur ? { ...row, status: betterStatus(cur.status, row.status), late: cur.late && row.late, early: cur.early && row.early, bosses: Math.max(cur.bosses, row.bosses), names: [...cur.names, name] } : { ...row, names: [name] });
    }
    for (const [id, r] of here) {
      const p = ensure(id);
      p[r.status]++;
      if (r.late && r.status !== "bench") p.late++;
      if (r.early) p.early++;
      p.bosses += r.bosses || 0;
      p.first = p.first || n.date; p.last = n.date;
      r.names.forEach((x) => p.characters.add(stripRealm(x)));
    }
  }
  // Linked players who missed every night in the window still appear, at 0%.
  for (const pl of Object.values(db.players)) ensure(pl.id);
  const list = [];
  for (const p of people.values()) {
    const denom = db.settings.countFrom === "first" && p.first ? nights.filter((n) => n.date >= p.first).length : nights.length;
    const credited = p.attended + (db.settings.benchCounts ? p.bench : 0);
    const player = db.players[p.id];
    list.push({
      ...p, characters: [...p.characters], nightsCounted: denom, credited,
      pct: denom ? Math.round((credited * 100) / denom) : 0,
      linked: !!player, discord: player ? player.discord : null,
      name: player ? player.discord : p.id.slice(2), rankIndex: player ? player.rankIndex : null,
    });
  }
  list.sort((a, b) => b.pct - a.pct || b.credited - a.credited || a.name.localeCompare(b.name));
  return { list, nights };
}

// ------------------------------------------------------------------------------------------------------------ exports

// The viewer's data.json (schema/viewer.schema.json).
export function viewerData(db, now = new Date()) {
  const players = [], chars = [];
  for (const p of Object.values(db.players)) players.push({ id: p.id, discord: p.discord, rank: db.settings.ranks[p.rankIndex] ?? "", rankIndex: p.rankIndex ?? 9 });
  for (const c of Object.values(db.characters)) {
    if (c.hidden) continue;
    chars.push({ name: c.name, class: c.class, player: c.player && db.players[c.player] ? c.player : null, pug: !!c.pug });
  }
  const nights = Object.values(db.nights).sort((a, b) => a.date.localeCompare(b.date) || a.raid.localeCompare(b.raid)).map((n) => ({
    date: n.date, raid: n.raid,
    rows: Object.entries(n.rows).filter(([name]) => !(db.characters[charKey(name)] || {}).hidden)
      .map(([name, r]) => ({ character: stripRealm(name), status: r.status, minutes: r.minutes, late: !!r.late, early: !!r.early, bosses: r.bosses || 0 })),
  }));
  const loot = Object.values(db.loot).filter((l) => !(db.characters[charKey(l.character)] || {}).hidden)
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
    .map((l) => ({ date: l.date, time: l.time, character: l.character, itemId: l.itemId, item: l.item, quality: l.quality, os: l.os, sr: l.sr || false }));
  return {
    schema: 2, kind: "lbl-attendance", guild: db.settings.guild,
    generatedAt: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`,
    settings: { weeks: db.settings.weeks, benchCounts: db.settings.benchCounts, countFrom: db.settings.countFrom, officerRanks: db.settings.officerRanks },
    players, characters: chars, nights, loot,
  };
}

export function backupData(db, now = Date.now()) {
  return { kind: "lbl-attendance-backup", savedAt: new Date(now).toISOString(), db };
}

// ------------------------------------------------------------------------------------------------------------ Discord

const fmtDay = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); };
const displayName = (db, name) => { const o = ownerOf(db, name); return o.linked ? db.players[o.id].discord : stripRealm(name); };
const itemLabel = (l) => l.item || `item ${l.itemId}`;

// One night, as a Discord message (markdown). Kept under Discord's 2000-character limit by splitting.
export function discordNight(db, key) {
  const n = db.nights[key];
  if (!n) return [];
  const by = { attended: [], bench: [], partial: [], absent: [] };
  let late = 0, early = 0, bosses = 0;
  for (const [name, r] of Object.entries(n.rows)) {
    const c = db.characters[charKey(name)] || {};
    if (c.hidden) continue;
    by[r.status].push(displayName(db, name) + (c.pug ? " (PUG)" : ""));
    if (r.late) late++; if (r.early) early++; bosses = Math.max(bosses, r.bosses || 0);
  }
  Object.values(by).forEach((l) => l.sort((a, b) => a.localeCompare(b)));
  const lines = [`**${n.raid}, ${fmtDay(n.date)}**`,
    `${by.attended.length} attended · ${by.bench.length} bench · ${by.partial.length} partial · ${late} late · ${early} left early · ${bosses} boss${bosses === 1 ? "" : "es"}`];
  if (by.attended.length) lines.push(`**Attended:** ${by.attended.join(", ")}`);
  if (by.bench.length) lines.push(`**Bench:** ${by.bench.join(", ")}`);
  if (by.partial.length) lines.push(`**Partial:** ${by.partial.join(", ")}`);
  const loot = Object.values(db.loot).filter((l) => l.date === n.date).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  if (loot.length) {
    lines.push("**Loot:**");
    for (const l of loot) lines.push(`• ${itemLabel(l)} → ${l.character === "Disenchanted" ? "disenchanted" : displayName(db, l.character)}${l.os ? " (OS)" : ""}${l.sr ? " (SR)" : ""}`);
  }
  return splitMessage(lines);
}

// Standings, as a Discord message.
export function discordStandings(db, opts = {}) {
  const { list, nights } = standings(db, opts);
  const w = db.settings.weeks;
  const lines = [`**${db.settings.guild}: raid attendance**`, `${nights.length} night${nights.length === 1 ? "" : "s"}${w ? `, last ${w} weeks` : ""}${db.settings.benchCounts ? ", bench counts" : ""}`];
  list.forEach((p, i) => lines.push(`${i + 1}. ${p.name}: ${p.pct}% (${p.credited}/${p.nightsCounted})${p.late ? ` · ${p.late} late` : ""}`));
  return splitMessage(lines);
}

export function splitMessage(lines, limit = 1900) {
  const out = []; let cur = "";
  for (const l of lines) {
    const line = l.length > limit ? l.slice(0, limit - 1) + "…" : l;
    if (cur && cur.length + 1 + line.length > limit) { out.push(cur); cur = line; } else cur = cur ? cur + "\n" + line : line;
  }
  if (cur) out.push(cur);
  return out;
}

export function validWebhook(url) {
  return /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(String(url || "").trim());
}
