// LBL Raid Attendance: the app's screens. Data rules live in core.js.
import * as C from "./core.js";

const T = window.__TAURI__;                         // present in the Windows app; absent in a browser (tests)
const invoke = T ? T.core.invoke : null;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CLS = { WARRIOR: "#C69B6D", PALADIN: "#F48CBA", HUNTER: "#AAD372", ROGUE: "#FFF468", PRIEST: "#FFFFFF", SHAMAN: "#0070DD", MAGE: "#3FC7EB", WARLOCK: "#8788EE", DRUID: "#FF7C0A" };
const dot = (cls) => `<i class="cls" style="background:${CLS[cls] || "#999"}" title="${esc(cls ? cls[0] + cls.slice(1).toLowerCase() : "Class unknown")}"></i>`;
const fmtDay = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); };
const WEEKS = [[4, "Last 4 weeks"], [8, "Last 8 weeks"], [12, "Last 12 weeks"], [26, "Last 26 weeks"], [0, "All nights"]];

let db = C.emptyDb();
let undoStack = [];
let view = "standings", selNight = null, pending = null, sortKey = "pct";

// ------------------------------------------------------------------------------------------------- storage

async function load() {
  try {
    const raw = invoke ? await invoke("load_db") : localStorage.getItem("lbl-attendance");
    if (raw) db = C.normalizeDb(JSON.parse(raw));
  } catch (e) { toast("Couldn't read the saved data: " + (e.message || e)); }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  $("saved").textContent = "Saving…";
  saveTimer = setTimeout(async () => {
    const json = JSON.stringify(db);
    try {
      if (invoke) await invoke("save_db", { json }); else localStorage.setItem("lbl-attendance", json);
      $("saved").textContent = "Saved " + new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { $("saved").textContent = "Not saved: " + (e.message || e); }
  }, 250);
}
// Every change goes through here: one undo step, a save, a redraw.
function change(fn, note) {
  undoStack.push(JSON.stringify(db));
  if (undoStack.length > 30) undoStack.shift();
  fn(db);
  save(); render();
  if (note) toast(note);
}
$("undo").onclick = () => {
  const prev = undoStack.pop();
  if (!prev) return;
  db = C.normalizeDb(JSON.parse(prev));
  save(); render(); toast("Undone.");
};

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 3200);
}
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied.`); }
  catch { toast("Couldn't reach the clipboard. Select the text and press Ctrl+C."); }
}

// ------------------------------------------------------------------------------------------------- navigation

function go(v) {
  view = v;
  for (const b of $("nav").querySelectorAll("button")) {
    if (b.dataset.view === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  for (const s of document.querySelectorAll(".view")) s.classList.toggle("on", s.id === "v-" + v);
  render();
}
$("nav").onclick = (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.view); };
document.addEventListener("click", (e) => { const a = e.target.closest("[data-go]"); if (a) { e.preventDefault(); go(a.dataset.go); } });

function fillWeeks(sel, value) { sel.innerHTML = WEEKS.map(([w, l]) => `<option value="${w}"${w === value ? " selected" : ""}>${l}</option>`).join(""); }
function fillRaids(sel) {
  const raids = [...new Set(Object.values(db.nights).map((n) => n.raid))].sort();
  const cur = sel.value;
  sel.innerHTML = `<option value="">All raids</option>` + raids.map((r) => `<option${r === cur ? " selected" : ""}>${esc(r)}</option>`).join("");
}

function render() {
  $("undo").disabled = !undoStack.length;
  const unlinked = Object.values(db.characters).filter((c) => !c.player && !c.pug && !c.hidden).length;
  $("unlinkedBadge").hidden = !unlinked; $("unlinkedBadge").textContent = unlinked;
  ({ standings: renderStandings, sheet: renderSheet, nights: renderNights, players: renderPlayers, import: renderImport, publish: renderPublish, settings: renderSettings })[view]();
}

// ------------------------------------------------------------------------------------------------- standings

const rankName = (i) => (i == null ? "" : db.settings.ranks[i] || "");
function renderStandings() {
  if (!$("f-weeks").options.length) fillWeeks($("f-weeks"), db.settings.weeks);
  fillRaids($("f-raid"));
  const { list, nights } = C.standings(db, { weeks: +$("f-weeks").value, raid: $("f-raid").value });
  $("standingsEmpty").hidden = !!nights.length;
  const avg = list.length ? Math.round(list.reduce((s, p) => s + p.pct, 0) / list.length) : 0;
  const lastN = nights.at(-1);
  const lastCount = lastN ? Object.entries(lastN.rows).filter(([n, r]) => r.status === "attended" && !(db.characters[C.charKey(n)] || {}).pug).length : 0;
  $("figs").innerHTML = [[nights.length, "nights in the window"], [`${avg}%`, "average attendance"], [list.filter((p) => p.pct >= 90).length, "players at 90% or more"], [lastN ? lastCount : "–", lastN ? `attended ${lastN.raid}, ${fmtDay(lastN.date)}` : "no nights yet"]]
    .map(([b, s]) => `<div class="fig"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("");
  const sorters = { pct: (a, b) => b.pct - a.pct || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name), rank: (a, b) => (a.rankIndex ?? 99) - (b.rankIndex ?? 99) || a.name.localeCompare(b.name), late: (a, b) => b.late - a.late || a.name.localeCompare(b.name) };
  list.sort(sorters[sortKey]);
  const th = (k, l, cls = "") => `<th class="${cls}" data-sort="${k || ""}">${l}${sortKey === k ? " ▾" : ""}</th>`;
  $("standings").innerHTML = `<thead><tr>${th("name", "Player")}${th("rank", "Rank")}<th>Characters</th>${th("pct", "Attendance")}<th class="num">Nights</th><th class="num">Bench</th><th class="num">Partial</th>${th("late", "Late", "num")}<th class="num">Left early</th><th>Last seen</th></tr></thead><tbody>` +
    list.map((p) => {
      const chars = p.characters.map((n) => { const c = db.characters[C.charKey(n)] || {}; return `${dot(c.class)}${esc(n)}`; }).join(", ") || '<span class="rk">none in window</span>';
      return `<tr><td class="who"><b>${esc(p.name)}</b>${p.linked ? "" : '<span class="tag warn" title="Link this character to a player on the Players screen">unlinked</span>'}</td><td>${esc(rankName(p.rankIndex))}</td><td>${chars}</td>
      <td><span class="bar"><i style="width:${p.pct}%"></i></span><span class="pct">${p.pct}%</span></td><td class="num">${p.credited} / ${p.nightsCounted}</td><td class="num">${p.bench || ""}</td><td class="num">${p.partial || ""}</td><td class="num">${p.late || ""}</td><td class="num">${p.early || ""}</td><td>${p.last ? esc(fmtDay(p.last)) : "–"}</td></tr>`;
    }).join("") + "</tbody>";
}
$("standings").onclick = (e) => { const t = e.target.closest("th[data-sort]"); if (t && t.dataset.sort) { sortKey = t.dataset.sort; renderStandings(); } };
$("f-weeks").onchange = $("f-raid").onchange = renderStandings;

// ------------------------------------------------------------------------------------------------- sheet

function renderSheet() {
  if (!$("s-weeks").options.length) fillWeeks($("s-weeks"), db.settings.weeks);
  fillRaids($("s-raid"));
  const opts = { weeks: +$("s-weeks").value, raid: $("s-raid").value };
  const { list, nights } = C.standings(db, opts);
  list.sort((a, b) => (a.rankIndex ?? 99) - (b.rankIndex ?? 99) || a.name.localeCompare(b.name));
  const head = `<thead><tr><th>Player</th>${nights.map((n) => `<th class="d" title="${esc(n.raid)}">${esc(n.date.slice(5))} ${esc(n.raid)}</th>`).join("")}<th>%</th></tr></thead>`;
  const body = list.map((p) => `<tr><td><b>${esc(p.name)}</b></td>${nights.map((n) => {
    const r = C.personNight(db, n, p.id);
    if (!r) return `<td><i class="st absent">·</i></td>`;
    const late = r.chars.some((c) => c.late);
    const tip = `${n.raid} ${n.date}: ${r.status}${late ? ", late" : ""} (${r.chars.map((c) => c.name).join(", ")})`;
    return `<td><i class="st ${r.status}${late ? " late" : ""}" title="${esc(tip)}">${{ attended: "A", bench: "B", partial: "P", absent: "·" }[r.status]}</i></td>`;
  }).join("")}<td class="num"><b>${p.pct}%</b></td></tr>`).join("");
  $("sheet").innerHTML = head + "<tbody>" + body + "</tbody>";
}
$("s-weeks").onchange = $("s-raid").onchange = renderSheet;

// ------------------------------------------------------------------------------------------------- nights

function nightKeys() { return Object.keys(db.nights).sort((a, b) => b.localeCompare(a)); }
function renderNights() {
  const keys = nightKeys();
  if (!selNight || !db.nights[selNight]) selNight = keys[0] || null;
  $("nightList").innerHTML = keys.map((k) => {
    const n = db.nights[k], att = Object.values(n.rows).filter((r) => r.status === "attended").length;
    return `<li class="click${k === selNight ? " sel" : ""}" data-k="${esc(k)}"><div class="t"><b>${esc(n.raid)}</b><small>${att} attended</small></div><small>${esc(fmtDay(n.date))}</small></li>`;
  }).join("") || `<li>No nights yet.</li>`;
  const n = db.nights[selNight];
  if (!n) { $("nightDetail").innerHTML = `<p class="empty">Import an Attendwise export to see nights here.</p>`; return; }
  const groups = { attended: [], bench: [], partial: [], absent: [] };
  let late = 0, early = 0, bosses = 0, mins = 0;
  for (const [name, r] of Object.entries(n.rows)) {
    const c = db.characters[C.charKey(name)] || {};
    if (c.hidden) continue;
    const o = C.ownerOf(db, name);
    groups[r.status].push({ name, r, c, who: o.linked ? db.players[o.id].discord : null });
    if (r.late) late++; if (r.early) early++; bosses = Math.max(bosses, r.bosses || 0); mins = Math.max(mins, r.minutes || 0);
  }
  const li = ({ name, r, c, who }) => `<li><span>${dot(c.class)}${who ? `<b>${esc(who)}</b> › ` : ""}${esc(name)}${c.pug ? '<span class="tag">PUG</span>' : ""}${!who && !c.pug ? '<span class="tag warn">unlinked</span>' : ""}</span><small>${r.minutes ? r.minutes + " min" : ""}${r.late ? " · late" : ""}${r.early ? " · left early" : ""}</small></li>`;
  const col = (k, t) => groups[k].length ? `<div><h3>${t} (${groups[k].length})</h3><ul>${groups[k].sort((a, b) => (a.who || a.name).localeCompare(b.who || b.name)).map(li).join("")}</ul></div>` : "";
  const loot = Object.values(db.loot).filter((l) => l.date === n.date).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const sameDay = Object.values(db.nights).filter((x) => x.date === n.date).length > 1;
  $("nightDetail").innerHTML = `<h2>${esc(n.raid)}, ${esc(fmtDay(n.date))}</h2>
    <div class="stats"><span><b>${groups.attended.length}</b> attended</span><span><b>${groups.bench.length}</b> bench</span><span><b>${groups.partial.length}</b> partial</span><span><b>${late}</b> late</span><span><b>${early}</b> left early</span><span><b>${bosses}</b> boss${bosses === 1 ? "" : "es"}</span><span>about <b>${Math.round(mins / 6) / 10}</b> h</span></div>
    <div class="cols">${col("attended", "Attended")}${col("bench", "Bench")}${col("partial", "Partial")}${col("absent", "Absent")}</div>
    <h3 style="margin-top:14px">Loot (Gargul)${sameDay ? " · every award on this date" : ""}</h3>
    ${loot.length ? `<ul class="loot">${loot.map((l) => `<li><span class="it">${esc(l.item || "Item " + l.itemId)}</span><span>${l.character === "Disenchanted" ? "disenchanted" : esc(l.character)}${l.os ? " · OS" : ""}${l.sr ? " · SR" : ""} <small>${esc(l.time || "")}</small></span></li>`).join("")}</ul>` : '<p class="hint">No Gargul awards imported for this date.</p>'}
    <div class="row"><button id="nCopy">Copy Discord message</button><button id="nPost" class="primary"${C.validWebhook(db.settings.webhook) ? "" : ' disabled title="Add a Discord webhook in Settings"'}>Post to Discord</button><button id="nDel">Delete this night</button></div>`;
  $("nCopy").onclick = () => copy(C.discordNight(db, selNight).join("\n\n"), "Discord message");
  $("nPost").onclick = () => postDiscord(C.discordNight(db, selNight));
  $("nDel").onclick = () => { const k = selNight; change((d) => delete d.nights[k], `Deleted ${n.raid}, ${fmtDay(n.date)}. Undo brings it back.`); };
}
$("nightList").onclick = (e) => { const li = e.target.closest("li[data-k]"); if (li) { selNight = li.dataset.k; renderNights(); } };

// ------------------------------------------------------------------------------------------------- players

function rankOptions(sel) { return db.settings.ranks.map((r, i) => `<option value="${i}"${i === sel ? " selected" : ""}>${esc(r)}</option>`).join(""); }
function nightsSeen(name) { let n = 0; for (const x of Object.values(db.nights)) if (x.rows[name]) n++; return n; }
function renderPlayers() {
  $("np-rank").innerHTML = rankOptions(2);
  const chars = Object.values(db.characters);
  const unl = chars.filter((c) => !c.player && !c.pug && !c.hidden).sort((a, b) => nightsSeen(b.name) - nightsSeen(a.name) || a.name.localeCompare(b.name));
  $("unlinkedCount").textContent = unl.length ? `(${unl.length})` : "";
  $("unlinked").innerHTML = unl.map((c) => {
    const sug = C.suggestPlayer(db, c.name);
    return `<li data-c="${esc(c.name)}"><div class="t"><span>${dot(c.class)}<b>${esc(c.name)}</b></span><small>seen ${nightsSeen(c.name)} night${nightsSeen(c.name) === 1 ? "" : "s"}</small></div>
      <form class="acts" data-act="handle"><input list="handles" aria-label="Discord handle for ${esc(c.name)}" placeholder="Discord handle, then Enter" autocomplete="off"><button class="small primary">Link</button>${sug ? `<button type="button" class="small" data-act="linksug" data-p="${esc(sug)}" title="The name looks like one of this player's characters">${esc(db.players[sug].discord)}?</button>` : ""}
      <button type="button" class="small" data-act="pug">PUG</button><button type="button" class="small" data-act="hide">Hide</button></form></li>`;
  }).join("") || `<li class="hint">Every character is linked. New ones appear here after an import.</li>`;
  $("handles").innerHTML = Object.values(db.players).map((p) => `<option value="${esc(p.discord)}">`).join("");
  const q = $("p-search").value.trim().toLowerCase();
  const players = Object.values(db.players).filter((p) => !q || p.discord.toLowerCase().includes(q) || chars.some((c) => c.player === p.id && c.name.toLowerCase().includes(q)))
    .sort((a, b) => a.rankIndex - b.rankIndex || a.discord.localeCompare(b.discord));
  $("playerCount").textContent = `(${Object.keys(db.players).length})`;
  $("playerList").innerHTML = players.map((p) => {
    const mine = chars.filter((c) => c.player === p.id);
    return `<li data-p="${esc(p.id)}"><div class="t"><b>${esc(p.discord)}</b><span><select data-act="rank" aria-label="Rank of ${esc(p.discord)}">${rankOptions(p.rankIndex)}</select> <button class="small" data-act="rename">Rename</button> <button class="small" data-act="delp">Remove</button></span></div>
      <div>${mine.map((c) => `<span class="chip">${dot(c.class)}${esc(c.name)}<button data-act="unlink" data-c="${esc(c.name)}" title="Unlink ${esc(c.name)}" aria-label="Unlink ${esc(c.name)}">×</button></span>`).join("") || '<small class="hint">No characters linked yet.</small>'}</div></li>`;
  }).join("") || `<li class="hint">${q ? "No one matches." : "No players yet. Add one above, or with “New player…” next to a character."}</li>`;
  const pugs = chars.filter((c) => c.pug || c.hidden).sort((a, b) => a.name.localeCompare(b.name));
  $("pugList").innerHTML = pugs.map((c) => `<li data-c="${esc(c.name)}"><div class="t"><span>${dot(c.class)}${esc(c.name)} <span class="tag">${c.hidden ? "hidden" : "PUG"}</span></span><button class="small" data-act="restore">Back to the link list</button></div></li>`).join("") || `<li class="hint">None.</li>`;
}
// A small inline field in place of window.prompt, which desktop webviews don't always allow.
function askInline(li, label, value, onOk) {
  const box = document.createElement("form");
  box.className = "acts";
  box.innerHTML = `<input aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(value)}" autocomplete="off"><button class="small primary">OK</button><button type="button" class="small">Cancel</button>`;
  li.appendChild(box);
  const input = box.querySelector("input");
  input.focus(); input.select();
  box.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (v) onOk(v); };
  box.querySelector("button[type=button]").onclick = () => box.remove();
}
$("unlinked").onclick = (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const name = b.closest("li").dataset.c;
  if (b.dataset.act === "linksug") change((d) => C.linkCharacter(d, name, b.dataset.p), `${name} linked to ${db.players[b.dataset.p].discord}.`);
  if (b.dataset.act === "pug") change((d) => { d.characters[C.charKey(name)].pug = true; }, `${name} marked as a PUG.`);
  if (b.dataset.act === "hide") change((d) => { d.characters[C.charKey(name)].hidden = true; }, `${name} hidden.`);
};
// Type a handle and press Enter: an existing player's handle links to them, a new one creates the player.
$("unlinked").onsubmit = (e) => {
  e.preventDefault();
  const form = e.target.closest("form[data-act=handle]"); if (!form) return;
  const handle = form.querySelector("input").value.trim();
  if (!handle) return toast("Type the player's Discord handle.");
  const li = form.closest("li"), name = li.dataset.c, next = li.nextElementSibling;
  const nextName = next && next.dataset.c;
  const existed = Object.values(db.players).some((p) => p.discord.toLowerCase() === handle.toLowerCase());
  change((d) => { const id = C.addPlayer(d, handle, 2); C.linkCharacter(d, name, id); }, `${name} linked to ${handle}${existed ? "" : " (new player)"}.`);
  const again = nextName && [...$("unlinked").querySelectorAll("li")].find((x) => x.dataset.c === nextName);
  if (again) again.querySelector("input").focus();   // straight on to the next character
};
$("playerList").onclick = (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const id = b.closest("li").dataset.p, p = db.players[id];
  if (b.dataset.act === "unlink") change((d) => C.linkCharacter(d, b.dataset.c, null), `${b.dataset.c} unlinked.`);
  if (b.dataset.act === "delp") change((d) => C.removePlayer(d, id), `${p.discord} removed; their characters are back in the link list.`);
  if (b.dataset.act === "rename") askInline(b.closest("li"), "New Discord handle", p.discord, (h) => { if (h !== p.discord) change((d) => { d.players[id].discord = h; }, `Renamed to ${h}.`); });
};
$("playerList").onchange = (e) => {
  const s = e.target.closest("select[data-act=rank]"); if (!s) return;
  const id = s.closest("li").dataset.p;
  change((d) => { d.players[id].rankIndex = +s.value; });
};
$("pugList").onclick = (e) => {
  const b = e.target.closest("button[data-act=restore]"); if (!b) return;
  const name = b.closest("li").dataset.c;
  change((d) => { const c = d.characters[C.charKey(name)]; c.pug = false; c.hidden = false; }, `${name} is back in the link list.`);
};
$("p-search").oninput = renderPlayers;
$("newPlayer").onsubmit = (e) => {
  e.preventDefault();
  const h = $("np-discord").value.trim();
  if (!h) return toast("Type the player's Discord handle first.");
  change((d) => C.addPlayer(d, h, +$("np-rank").value), `${h} added.`);
  $("np-discord").value = "";
};

// ------------------------------------------------------------------------------------------------- import

function renderImport() {
  $("log").innerHTML = db.log.slice().reverse().slice(0, 12).map((l) => `<li>${esc(new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))} · ${esc(l.summary)}</li>`).join("") || "<li>None yet.</li>";
}
function readPaste() {
  const text = $("paste").value;
  pending = null;
  const pv = $("preview");
  if (!text.trim()) { $("detected").textContent = ""; pv.hidden = true; return; }
  let parsed;
  try { parsed = C.parseImport(text); }
  catch (e) { $("detected").textContent = ""; pv.hidden = false; pv.innerHTML = `<h2>Can't import this</h2><p>${esc(e.message)}</p>`; return; }
  pending = parsed;
  $("detected").textContent = "Found: " + parsed.label;
  if (parsed.kind === "backup") {
    const b = C.normalizeDb(parsed.backup);
    pv.hidden = false;
    pv.innerHTML = `<h2>Restore a backup</h2><p>${Object.keys(b.nights).length} nights, ${Object.keys(b.players).length} players, ${Object.keys(b.loot).length} awards. This replaces everything here (Undo brings it back).</p><div class="row"><button class="primary" id="doImport">Restore</button><button id="cancelImport">Cancel</button></div>`;
  } else {
    const p = C.previewImport(db, parsed);
    const items = [];
    if (parsed.nights) items.push(`${p.newNights} new night${p.newNights === 1 ? "" : "s"}${p.replacedNights ? `, ${p.replacedNights} already here (replaced by this newer export)` : ""}; ${p.rows} attendance rows`);
    if (parsed.loot) items.push(`${p.newLoot} new award${p.newLoot === 1 ? "" : "s"}${p.knownLoot ? `, ${p.knownLoot} already imported (skipped)` : ""}${p.lootDates.length ? `, from ${esc(fmtDay(p.lootDates[0]))}${p.lootDates.length > 1 ? " to " + esc(fmtDay(p.lootDates.at(-1))) : ""}` : ""}`);
    if (p.newCharacters.length) items.push(`${p.newCharacters.length} new character${p.newCharacters.length === 1 ? "" : "s"} to link: ${p.newCharacters.slice(0, 12).map(esc).join(", ")}${p.newCharacters.length > 12 ? "…" : ""}`);
    if (parsed.kind !== "gargul-json" && parsed.loot) items.push("No item names in this format: items show as numbers. Gargul's JSON format carries the names.");
    const probs = parsed.problems || [];
    pv.hidden = false;
    pv.innerHTML = `<h2>${esc(parsed.label)}</h2><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>${probs.length ? `<details><summary>${probs.length} line${probs.length === 1 ? "" : "s"} to check</summary><ul>${probs.slice(0, 30).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}<div class="row"><button class="primary" id="doImport">Import</button><button id="cancelImport">Cancel</button></div>`;
  }
  $("doImport").onclick = doImport;
  $("cancelImport").onclick = () => { $("paste").value = ""; readPaste(); };
}
function doImport() {
  if (!pending) return;
  const parsed = pending;
  const before = JSON.stringify(db);
  undoStack.push(before);
  db = C.applyImport(db, parsed);
  save();
  $("paste").value = ""; readPaste();
  const newChars = Object.values(db.characters).filter((c) => !c.player && !c.pug && !c.hidden).length;
  toast(parsed.kind === "backup" ? "Backup restored." : `Imported.${newChars ? ` ${newChars} character${newChars === 1 ? "" : "s"} to link on the Players screen.` : ""}`);
  render();
}
$("paste").oninput = readPaste;
$("file").onchange = async (e) => { const f = e.target.files[0]; if (f) { $("paste").value = await f.text(); readPaste(); } e.target.value = ""; };
const drop = $("drop");
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = async (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) { $("paste").value = await f.text(); readPaste(); } };

// ------------------------------------------------------------------------------------------------- publish

function discordChoice() {
  const v = $("discordWhat").value;
  return v === "standings" ? C.discordStandings(db, { weeks: db.settings.weeks }) : C.discordNight(db, v);
}
async function renderPublish() {
  const data = JSON.stringify(C.viewerData(db));
  $("viewerSize").textContent = `${Object.keys(db.nights).length} nights, ${Object.keys(db.players).length} players, ${Object.keys(db.loot).length} awards · ${(data.length / 1024).toFixed(1)} KB`;
  const cur = $("discordWhat").value;
  $("discordWhat").innerHTML = `<option value="standings">Standings</option>` + nightKeys().map((k) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(db.nights[k].raid)}, ${esc(fmtDay(db.nights[k].date))}</option>`).join("");
  $("discordPreview").textContent = discordChoice().join("\n\n— next message —\n\n");
  $("postDiscord").disabled = !C.validWebhook(db.settings.webhook);
  $("postDiscord").title = $("postDiscord").disabled ? "Add a Discord webhook in Settings" : "";
  $("openDir").hidden = !invoke;
  if (invoke) { try { $("dataDir").textContent = "Saved in " + (await invoke("data_dir")); } catch { /* shown when available */ } }
  else $("dataDir").textContent = "Running in a browser: data is kept in this browser only.";
}
$("discordWhat").onchange = () => { $("discordPreview").textContent = discordChoice().join("\n\n— next message —\n\n"); };
$("copyViewer").onclick = () => copy(JSON.stringify(C.viewerData(db)), "Online-sheet data");
$("copyDiscord").onclick = () => copy(discordChoice().join("\n\n"), "Discord message");
$("postDiscord").onclick = () => postDiscord(discordChoice());
$("copyBackup").onclick = () => copy(JSON.stringify(C.backupData(db)), "Backup");
$("openDir").onclick = () => invoke && invoke("open_data_dir").catch((e) => toast(String(e)));

async function postDiscord(messages, url = db.settings.webhook) {
  if (!C.validWebhook(url)) return toast("Add a Discord webhook URL in Settings first.");
  if (!invoke) return toast("Posting to Discord works in the Windows app. Copy the message instead.");
  const status = $("discordStatus");
  try {
    for (let i = 0; i < messages.length; i++) {
      status.textContent = `Posting ${i + 1} of ${messages.length}…`;
      await invoke("post_webhook", { url, content: messages[i] });
    }
    status.textContent = ""; toast(`Posted to Discord${messages.length > 1 ? ` (${messages.length} messages)` : ""}.`);
  } catch (e) { status.textContent = ""; toast("Discord refused it: " + e); }
}

// ------------------------------------------------------------------------------------------------- settings

function renderSettings() {
  const f = $("settings"), s = db.settings;
  if (!f.weeks.options.length) fillWeeks(f.weeks, s.weeks);
  f.guild.value = s.guild; f.ranks.value = s.ranks.join(", "); f.officerRanks.value = s.officerRanks;
  f.weeks.value = String(s.weeks); f.benchCounts.checked = s.benchCounts; f.countFrom.value = s.countFrom; f.webhook.value = s.webhook;
}
$("settings").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  const ranks = f.ranks.value.split(",").map((x) => x.trim()).filter(Boolean);
  const hook = f.webhook.value.trim();
  if (hook && !C.validWebhook(hook)) { $("settingsStatus").textContent = "That isn't a Discord webhook URL (https://discord.com/api/webhooks/…)."; return; }
  if (!ranks.length) { $("settingsStatus").textContent = "List at least one rank."; return; }
  change((d) => Object.assign(d.settings, { guild: f.guild.value.trim() || "Low Battery Lounge", ranks, officerRanks: Math.max(0, +f.officerRanks.value || 0),
    weeks: +f.weeks.value, benchCounts: f.benchCounts.checked, countFrom: f.countFrom.value, webhook: hook }), "Settings saved.");
  $("settingsStatus").textContent = "";
  $("f-weeks").innerHTML = ""; $("s-weeks").innerHTML = "";
};
$("testHook").onclick = () => {
  const url = $("settings").webhook.value.trim();
  if (!C.validWebhook(url)) { $("settingsStatus").textContent = "Paste a Discord webhook URL first."; return; }
  postDiscord([`Test from LBL Raid Attendance: this channel will get attendance posts.`], url);
};

// ------------------------------------------------------------------------------------------------- start

await load();
if (T && T.app && T.app.getVersion) T.app.getVersion().then((v) => { $("version").textContent = v; }).catch(() => {});
go("standings");
