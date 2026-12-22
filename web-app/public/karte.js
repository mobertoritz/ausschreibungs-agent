// =====================================================================
//  Auftragsmanager – Reiter „Karte“ (Akquise)
//  Deutschland in die 95 zweistelligen PLZ-Gebiete (Leitregionen) geteilt, damit Mo das Land
//  Woche für Woche abarbeiten kann: Wochenplan ab dem eigenen Standort nach außen,
//  Status je Gebiet (Offen → Geplant → In Arbeit → Erledigt / Später), Notiz,
//  und als Punkte alle Büros, SHK-Betriebe und Aufträge mit ihrem Stand.
//  - Gebietsgrenzen werden im Browser aus public/plz.json berechnet (jeder Bildpunkt gehört zur
//    nächstgelegenen Postleitzahl). Das ist eine Näherung, für die Übersicht genau genug.
//  - Landesumriss: public/karte-umriss.json aus Natural Earth (gemeinfrei, über world-atlas, ISC).
//  - Keine Kacheln, kein fremder Kartendienst: läuft offline und ohne Datenweitergabe.
//  - Gespeichert wird in den Einstellungen unter „karte_gebiete“ (kein neuer Server-Code).
//  Hängt sich wie shk.js selbst in REITER, inhalt() und render() von app.js ein.
// =====================================================================
"use strict";

const KA = {
  gebiete: null,        // { "42": { status, kw, notiz, erledigt } }
  info: null,           // aus plz.json: { "42": { lat, lon, orte:[…], laender:[…], km } }
  umriss: null, idx: null,
  ansicht: null,        // { lon, lat, z } Mitte und Pixel je Breitengrad
  raster: null,         // { w, h, id: Int16Array, schluessel: […], mitte: {k:[x,y,n]} }
  auswahl: null, ebenen: { bueros: true, shk: true, auftraege: true }, proWoche: 2,
};
const KA_STATUS = ["Offen", "Geplant", "In Arbeit", "Erledigt", "Später"];
const KA_FARBE = { Offen: null, Geplant: [245, 158, 11], "In Arbeit": [37, 99, 235], Erledigt: [5, 150, 105], Später: [100, 116, 139] };
const KA_KOS = Math.cos(51.2 * Math.PI / 180); // Längengrade in Mitteleuropa kürzer als Breitengrade
const KA_START = { lon: 10.45, lat: 51.15 };

// --- Kalenderwoche (ISO 8601) ---
function kaKw(d = heute()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const tag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - tag);
  const j = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(j, 0, 1)) / 864e5 + 1) / 7);
  return `${j}-W${String(w).padStart(2, "0")}`;
}
function kaKwPlus(kw, n) {
  const [j, w] = kw.split("-W").map(Number);
  const d = new Date(j, 0, 4 + (w - 1) * 7 + n * 7); // 4. Januar liegt immer in KW 1
  return kaKw(d);
}
const kaKwText = (kw) => kw ? `KW ${+kw.split("-W")[1]}` + (kw.slice(0, 4) !== String(heute().getFullYear()) ? " " + kw.slice(0, 4) : "") : "";
function kaKwMontag(kw) {
  const [j, w] = kw.split("-W").map(Number);
  const d = new Date(j, 0, 4); const tag = d.getDay() || 7;
  d.setDate(d.getDate() - tag + 1 + (w - 1) * 7);
  return d;
}

// --- Daten ---
function kaGebieteLaden() {
  const roh = S.einst.karte_gebiete || "{}";
  if (KA.gebiete && KA.roh === roh) return; // neu lesen, wenn sich die Einstellungen geändert haben (z. B. vom Handy)
  KA.roh = roh;
  try { KA.gebiete = JSON.parse(roh); } catch { KA.gebiete = {}; }
  KA.proWoche = +S.einst.karte_pro_woche || 2;
}
const kaG = (k) => KA.gebiete[k] || { status: "Offen" };
async function kaSpeichern() {
  const wert = JSON.stringify(KA.gebiete);
  S.einst.karte_gebiete = KA.roh = wert;
  await speichere("/einstellungen", "PUT", { karte_gebiete: wert });
}
function kaSetze(k, felder) {
  const g = { ...kaG(k), ...felder };
  if (felder.status === "Erledigt" && !g.erledigt) g.erledigt = iso(heute());
  if (felder.status && felder.status !== "Erledigt") delete g.erledigt;
  if (g.status === "Offen" && !g.kw && !g.notiz) delete KA.gebiete[k]; else KA.gebiete[k] = g;
  return kaSpeichern();
}

// Gebietsdaten aus den Postleitzahlen: Mitte, größte Orte, Bundesländer
function kaInfo() {
  if (KA.info) return KA.info;
  const roh = {};
  for (const [p, v] of Object.entries(S.plz || {})) {
    if (!/^\d{5}$/.test(p) || v[0] == null) continue;
    const k = p.slice(0, 2);
    const r = roh[k] || (roh[k] = { la: 0, lo: 0, n: 0, orte: {}, laender: {} });
    r.la += v[0]; r.lo += v[1]; r.n++;
    if (v[2]) r.orte[v[2]] = (r.orte[v[2]] || 0) + 1;
    if (v[3]) r.laender[v[3]] = (r.laender[v[3]] || 0) + 1;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map((x) => x[0]);
  KA.info = {};
  for (const [k, r] of Object.entries(roh)) {
    const lat = r.la / r.n, lon = r.lo / r.n;
    KA.info[k] = { lat, lon, orte: top(r.orte, 4), laender: top(r.laender, 3), plzAnzahl: r.n, km: S.heimat ? km(S.heimat, [lat, lon]) : null };
  }
  return KA.info;
}
const kaName = (k) => { const i = KA.info && KA.info[k]; return i ? i.orte.slice(0, 3).join(", ") : ""; };

// Kontakte (Büros, SHK-Betriebe, Aufträge) mit Position und Stand
function kaKontakte() {
  const l = [];
  const pos = (plz) => { const p = S.plz && S.plz[plz]; return p && p[0] != null ? p : null; };
  const stufe = (s, aktiv, sperre, neu) => sperre.has(s) ? "sperre" : aktiv.has(s) ? "aktiv" : neu.has(s || "Neu") ? "neu" : "kontakt";
  const neuB = new Set(["Neu", "Brief geplant"]);
  for (const b of S.bueros || []) {
    if (!b.plz) continue;
    l.push({ art: "bueros", id: b.id, name: b.name, plz: b.plz, ort: b.ortname, status: b.status || "Neu", p: pos(b.plz),
      stufe: stufe(b.status, BUERO_AKTIV, new Set(["Kein Interesse / Sperre"]), neuB) });
  }
  if (typeof SHK !== "undefined" && SHK.liste) for (const b of SHK.liste) {
    if (!b.plz) continue;
    l.push({ art: "shk", id: b.id, name: b.name, plz: b.plz, ort: b.ortname, status: b.status || "Neu", p: pos(b.plz),
      stufe: stufe(b.status, typeof SHK_AKTIV !== "undefined" ? SHK_AKTIV : new Set(), new Set(["Kein Interesse / Sperre"]), neuB) });
  }
  for (const d of S.treffer || []) {
    if (!d.plz || ausgeblendet(d) || d.status === "Passt nicht") continue;
    l.push({ art: "auftraege", id: d.id, name: d.titel, plz: d.plz, ort: d.ortname, status: d.status || "Neu", p: pos(d.plz),
      stufe: PROJEKT.has(d.status) || d.status === "Abgeschlossen" ? "aktiv" : d.status === "Verloren" ? "sperre" : ["Neu", "Interessant"].includes(d.status || "Neu") ? "neu" : "kontakt" });
  }
  return l;
}
function kaZaehlen(kontakte) {
  const z = {};
  for (const c of kontakte) {
    const k = c.plz.slice(0, 2);
    const r = z[k] || (z[k] = { alle: 0, kontakt: 0, aktiv: 0, bueros: 0, shk: 0, auftraege: 0 });
    r.alle++; r[c.art]++;
    if (c.stufe !== "neu") r.kontakt++;
    if (c.stufe === "aktiv") r.aktiv++;
  }
  return z;
}

// Wochenplan: die nächsten offenen Gebiete, vom Standort aus nach außen
function kaVorschlag(n, ohne = new Set()) {
  const info = kaInfo();
  return Object.keys(info).filter((k) => kaG(k).status === "Offen" && !ohne.has(k))
    .sort((a, b) => (info[a].km ?? 9999) - (info[b].km ?? 9999) || a.localeCompare(b)).slice(0, n);
}
function kaFreieWoche() {
  let kw = kaKw();
  for (let i = 0; i < 104; i++, kw = kaKwPlus(kw, 1))
    if (!Object.values(KA.gebiete).some((g) => g.kw === kw && g.status !== "Erledigt")) return kw;
  return kw;
}
async function kaWochePlanen() {
  const kw = kaFreieWoche();
  const neu = kaVorschlag(KA.proWoche);
  if (!neu.length) { toast("Alle Gebiete sind schon geplant oder erledigt."); return; }
  for (const k of neu) KA.gebiete[k] = { ...kaG(k), status: "Geplant", kw };
  await kaSpeichern();
  toast(`${kaKwText(kw)}: PLZ ${neu.join(", ")} eingeplant.`, 3500);
  kaZeichnen(); kaPanel();
}

// --- Projektion und Raster ---
function kaXY(lat, lon) {
  const v = KA.ansicht, c = KA.canvas;
  return [c.width / 2 + (lon - v.lon) * KA_KOS * v.z, c.height / 2 - (lat - v.lat) * v.z];
}
function kaLL(x, y) {
  const v = KA.ansicht, c = KA.canvas;
  return [v.lat - (y - c.height / 2) / v.z, v.lon + (x - c.width / 2) / (KA_KOS * v.z)];
}
function kaIndex() {
  if (KA.idx) return KA.idx;
  const zelle = 0.1, b = new Map();
  for (const [p, v] of Object.entries(S.plz || {})) {
    if (!/^\d{5}$/.test(p) || v[0] == null) continue;
    const key = Math.floor(v[0] / zelle) * 1000 + Math.floor(v[1] / zelle);
    let l = b.get(key); if (!l) b.set(key, (l = []));
    l.push(v[0], v[1] * KA_KOS, +p.slice(0, 2));
  }
  KA.idx = { zelle, b };
  return KA.idx;
}
// nächstgelegene Postleitzahl → zweistelliges Gebiet (oder -1)
function kaGebietBei(lat, lon) {
  const { zelle, b } = kaIndex();
  const zi = Math.floor(lat / zelle), zj = Math.floor(lon / zelle), x = lon * KA_KOS;
  let best = 1e9, k = -1;
  for (let r = 0; r <= 6; r++) {
    for (let i = zi - r; i <= zi + r; i++) for (let j = zj - r; j <= zj + r; j++) {
      if (r && i > zi - r && i < zi + r && j > zj - r && j < zj + r) continue; // nur der Ring
      const l = b.get(i * 1000 + j); if (!l) continue;
      for (let n = 0; n < l.length; n += 3) {
        const d = (l[n] - lat) ** 2 + (l[n + 1] - x) ** 2;
        if (d < best) { best = d; k = l[n + 2]; }
      }
    }
    if (k >= 0 && Math.sqrt(best) < r * zelle * KA_KOS) break;
  }
  return k;
}
function kaRaster() {
  const c = KA.canvas, w = c.width, h = c.height;
  // Maske: was liegt innerhalb Deutschlands?
  const m = document.createElement("canvas"); m.width = w; m.height = h;
  const mx = m.getContext("2d");
  mx.fillStyle = "#000"; mx.beginPath();
  for (const ring of KA.umriss) ring.forEach(([la, lo], i) => { const [x, y] = kaXY(la, lo); i ? mx.lineTo(x, y) : mx.moveTo(x, y); });
  mx.fill("evenodd");
  const maske = mx.getImageData(0, 0, w, h).data;
  const id = new Int16Array(w * h).fill(-1), mitte = {};
  const schritt = w * h > 700000 ? 2 : 1;
  for (let y = 0; y < h; y += schritt) for (let x = 0; x < w; x += schritt) {
    if (!maske[(y * w + x) * 4 + 3]) continue;
    const [la, lo] = kaLL(x + 0.5, y + 0.5);
    const k = kaGebietBei(la, lo);
    for (let dy = 0; dy < schritt && y + dy < h; dy++) for (let dx = 0; dx < schritt && x + dx < w; dx++) id[(y + dy) * w + x + dx] = k;
    if (k >= 0) { const s = mitte[k] || (mitte[k] = [0, 0, 0]); s[0] += x; s[1] += y; s[2]++; }
  }
  KA.raster = { w, h, id, mitte };
}

// --- Zeichnen ---
function kaFarben() {
  const st = getComputedStyle(document.documentElement);
  const v = (n) => st.getPropertyValue(n).trim();
  const dunkel = document.documentElement.dataset.thema === "dunkel";
  return { dunkel, rand: v("--text2") || "#64748b", text: v("--text") || "#0f172a", akzent: v("--akzent") || "#2563eb",
    flaeche: dunkel ? [28, 39, 60] : [241, 244, 249], kontakt: dunkel ? [36, 56, 92] : [219, 230, 250] };
}
function kaZeichnen() {
  const c = KA.canvas; if (!c || !KA.raster) return;
  const ctx = c.getContext("2d"), { w, h, id, mitte } = KA.raster, f = kaFarben();
  const zahl = KA.zahlen || {};
  const fuell = new Map();
  for (let k = 0; k < 100; k++) {
    const s = kaG(String(k).padStart(2, "0")).status, fb = KA_FARBE[s];
    const z = zahl[String(k).padStart(2, "0")];
    fuell.set(k, fb ? fb.map((x, i) => Math.round(x * 0.42 + f.flaeche[i] * 0.58)) : z && z.kontakt ? f.kontakt : f.flaeche);
  }
  const bild = ctx.createImageData(w, h), d = bild.data;
  const rand = f.dunkel ? [120, 135, 160] : [148, 163, 184];
  const aus = KA.auswahl != null ? +KA.auswahl : -2;
  const akz = f.dunkel ? [91, 156, 255] : [37, 99, 235];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = id[i];
    if (k < 0) continue;
    const r = x + 1 < w ? id[i + 1] : k, u = y + 1 < h ? id[i + w] : k, l = x > 0 ? id[i - 1] : k, o = y > 0 ? id[i - w] : k;
    const grenze = (r !== k && r >= 0) || (u !== k && u >= 0);
    const ausRand = k === aus && (r !== k || u !== k || l !== k || o !== k);
    const fb = ausRand ? akz : grenze ? rand : fuell.get(k);
    d[i * 4] = fb[0]; d[i * 4 + 1] = fb[1]; d[i * 4 + 2] = fb[2]; d[i * 4 + 3] = 255;
  }
  ctx.clearRect(0, 0, w, h);
  ctx.putImageData(bild, 0, 0);
  // Landesgrenze
  ctx.lineWidth = 1.2; ctx.strokeStyle = f.rand; ctx.beginPath();
  for (const ring of KA.umriss) ring.forEach(([la, lo], i) => { const [x, y] = kaXY(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.stroke();
  // Kontakte als Punkte
  const farbe = { neu: f.dunkel ? "#94a3b8" : "#64748b", kontakt: f.akzent, aktiv: f.dunkel ? "#34d399" : "#059669", sperre: f.dunkel ? "#f87171" : "#dc2626" };
  const r0 = Math.max(2.2, Math.min(5, KA.ansicht.z / 40));
  for (const p of KA.kontakte || []) {
    if (!KA.ebenen[p.art] || !p.p) continue;
    const h0 = kaHash(p.art + p.id), [x, y] = kaXY(p.p[0], p.p[1]);
    const jx = ((h0 & 255) / 255 - 0.5) * 2 * r0 * 1.6, jy = (((h0 >> 8) & 255) / 255 - 0.5) * 2 * r0 * 1.6;
    ctx.beginPath();
    if (p.art === "auftraege") { ctx.rect(x + jx - r0, y + jy - r0, r0 * 2, r0 * 2); }
    else if (p.art === "shk") { ctx.moveTo(x + jx, y + jy - r0 * 1.2); ctx.lineTo(x + jx + r0 * 1.1, y + jy + r0 * 0.8); ctx.lineTo(x + jx - r0 * 1.1, y + jy + r0 * 0.8); ctx.closePath(); }
    else ctx.arc(x + jx, y + jy, r0, 0, 7);
    ctx.fillStyle = farbe[p.stufe]; ctx.fill();
    ctx.lineWidth = 0.8; ctx.strokeStyle = f.dunkel ? "#0b1220" : "#fff"; ctx.stroke();
  }
  // Gebietsnummern
  ctx.font = `600 ${Math.max(10, Math.min(15, KA.ansicht.z / 7))}px system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const [k, s] of Object.entries(mitte)) {
    if (s[2] < 260) continue; // zu klein für eine Beschriftung
    const x = s[0] / s[2], y = s[1] / s[2], t = String(k).padStart(2, "0");
    ctx.lineWidth = 3; ctx.strokeStyle = f.dunkel ? "rgba(11,18,32,.85)" : "rgba(255,255,255,.85)"; ctx.strokeText(t, x, y);
    ctx.fillStyle = f.text; ctx.fillText(t, x, y);
  }
  // Heimat
  if (S.heimat) {
    const [x, y] = kaXY(S.heimat[0], S.heimat[1]);
    ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = f.dunkel ? "#fbbf24" : "#b45309"; ctx.stroke();
  }
}
function kaHash(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function kaNeuBerechnen() {
  const c = KA.canvas; if (!c) return;
  kaRaster(); kaZeichnen();
}
function kaPasse(alle) {
  const c = KA.canvas, box = c.parentElement.getBoundingClientRect();
  const w = Math.max(280, Math.floor(box.width)), h = Math.min(Math.floor(w * 1.22), Math.max(380, innerHeight - 190));
  if (c.width !== w || c.height !== h || alle) {
    c.width = w; c.height = h;
    if (!KA.ansicht || alle) KA.ansicht = { ...KA_START, z: Math.min(h / 8.3, w / (9.6 * KA_KOS)) };
    kaNeuBerechnen();
  }
}
function kaZoom(faktor, x, y, x2 = x, y2 = y) {
  const c = KA.canvas;
  if (x == null) { x = x2 = c.width / 2; y = y2 = c.height / 2; }
  const [la, lo] = kaLL(x, y), v = KA.ansicht;
  const z0 = Math.min(c.height / 8.3, c.width / (9.6 * KA_KOS));
  v.z = Math.max(z0 * 0.8, Math.min(z0 * 25, v.z * faktor));
  // Punkt unter dem Zeiger bleibt stehen (bzw. wandert beim Zwei-Finger-Zoom mit den Fingern nach x2/y2)
  v.lat = la + (y2 - c.height / 2) / v.z; v.lon = lo - (x2 - c.width / 2) / (KA_KOS * v.z);
  kaNeuBerechnen();
}

// --- Oberfläche ---
function karte(el) {
  kaGebieteLaden();
  if (!S.plz || Object.keys(S.plz).length < 1000) {
    el.innerHTML = `<div class="karte"><p>Für die Karte fehlen die Postleitzahl-Daten (plz.json). Sie werden beim Hochladen der App automatisch geladen.</p></div>`;
    return;
  }
  KA.info = null; kaInfo(); // Entfernungen neu, falls der Standort geändert wurde
  el.innerHTML = `
    <div class="ka-leiste">
      <div class="segment" id="ka-ebenen">
        ${[["bueros", "● Büros"], ["shk", "▲ SHK-Betriebe"], ["auftraege", "■ Aufträge"]].map(([k, t]) => `<button data-e="${k}" class="${KA.ebenen[k] ? "an" : ""}">${t}</button>`).join("")}
      </div>
      <span class="ka-zoom"><button class="btn klein" id="ka-plus" title="Hineinzoomen">＋</button><button class="btn klein" id="ka-minus" title="Herauszoomen">－</button>
        <button class="btn klein" id="ka-de">Ganz Deutschland</button>${S.heimat ? `<button class="btn klein" id="ka-heim">Mein Umkreis</button>` : ""}</span>
    </div>
    <div class="zwei ka-zwei">
      <div class="ka-karte karte"><div class="ka-flaeche"><canvas id="ka-canvas" aria-label="Karte der PLZ-Gebiete"></canvas>
          <div class="ka-knoepfe"><button id="ka-plus2" title="Hineinzoomen" aria-label="Hineinzoomen">+</button><button id="ka-minus2" title="Herauszoomen" aria-label="Herauszoomen">−</button></div></div>
        <div class="meta ka-hilfe">Zoomen: Mausrad, Doppelklick oder zwei Finger · Verschieben: ziehen · Gebiet öffnen: antippen</div>
        <div class="ka-legende">
          ${KA_STATUS.map((s) => `<span><i style="background:${KA_FARBE[s] ? `rgb(${KA_FARBE[s]})` : "var(--flaeche2)"}"></i>${s}</span>`).join("")}
          <span><i style="background:var(--akzent-hell);border-color:var(--akzent-rand)"></i>schon Kontakte</span>
          <span class="ka-punkte">Punkte: <b style="color:var(--text2)">grau</b> neu · <b style="color:var(--akzent)">blau</b> angeschrieben · <b style="color:var(--gruen)">grün</b> Gespräch/Kunde · <b style="color:var(--rot)">rot</b> kein Interesse</span>
        </div>
        <div class="ka-tipp" id="ka-tipp" hidden></div>
      </div>
      <div class="detail karte" id="ka-panel"></div>
    </div>`;
  KA.canvas = $("#ka-canvas");
  const laden = typeof SHK !== "undefined" && !SHK.liste && typeof shkLaden === "function" ? shkLaden().catch(() => {}) : Promise.resolve();
  KA.kontakte = kaKontakte(); KA.zahlen = kaZaehlen(KA.kontakte);
  Promise.all([kaUmriss(), laden]).then(() => {
    if (!KA.canvas || !KA.canvas.isConnected) return;
    KA.kontakte = kaKontakte(); KA.zahlen = kaZaehlen(KA.kontakte);
    kaPasse(!KA.ansicht); kaBinden(); kaPanel();
  });
  kaPanel();
  $("#ka-ebenen").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; KA.ebenen[b.dataset.e] = !KA.ebenen[b.dataset.e]; b.classList.toggle("an"); kaZeichnen(); kaPanel(); };
  $("#ka-plus").onclick = $("#ka-plus2").onclick = () => kaZoom(1.6);
  $("#ka-minus2").onclick = () => kaZoom(1 / 1.6);
  $("#ka-minus").onclick = () => kaZoom(1 / 1.6);
  $("#ka-de").onclick = () => kaPasse(true);
  if ($("#ka-heim")) $("#ka-heim").onclick = () => { KA.ansicht.lat = S.heimat[0]; KA.ansicht.lon = S.heimat[1]; KA.ansicht.z = Math.min(KA.canvas.height / 8.3, KA.canvas.width / (9.6 * KA_KOS)) * 3.2; kaNeuBerechnen(); };
}
async function kaUmriss() {
  if (KA.umriss) return;
  try { KA.umriss = await (await fetch("/karte-umriss.json")).json(); } catch { KA.umriss = []; }
}

function kaBinden() {
  const c = KA.canvas, tipp = $("#ka-tipp");
  let zug = null;
  c.ondblclick = (e) => e.preventDefault();
  // Maße vom Rahmen, nicht vom Canvas: der wird während einer Geste per CSS verschoben/skaliert
  const punkt = (e) => { const r = c.parentElement.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  const gebiet = (x, y) => { const i = Math.floor(y) * KA.raster.w + Math.floor(x); const k = KA.raster.id[i]; return k >= 0 ? String(k).padStart(2, "0") : null; };
  // Gesten: ein Finger/Maus = verschieben oder Gebiet wählen, zwei Finger = zoomen, Mausrad/Touchpad = zoomen, Doppelklick = hineinzoomen.
  // Während der Geste wird nur das Bild verschoben/skaliert (flüssig), danach die Karte neu berechnet.
  const finger = new Map();
  const vorschau = (dx, dy, s, ox, oy) => {
    const k = c.parentElement.getBoundingClientRect().width / c.width; // Canvas-Pixel → CSS-Pixel
    c.style.transformOrigin = `${ox * k}px ${oy * k}px`;
    c.style.transform = `translate(${dx * k}px, ${dy * k}px) scale(${s})`;
  };
  const mitte = () => { const l = [...finger.values()]; return [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2, Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) || 1]; };
  c.onpointerdown = (e) => {
    c.setPointerCapture(e.pointerId);
    finger.set(e.pointerId, punkt(e));
    if (finger.size === 2) { const [mx, my, d] = mitte(); zug = { pinch: true, mx, my, d, s: 1, m2: [mx, my] }; tipp.hidden = true; }
    else if (finger.size === 1) { const [x, y] = punkt(e); zug = { x, y, dx: 0, dy: 0, bewegt: false }; }
  };
  c.onpointermove = (e) => {
    if (finger.has(e.pointerId)) finger.set(e.pointerId, punkt(e));
    if (zug && zug.pinch && finger.size === 2) {
      const [mx, my, d] = mitte();
      zug.s = d / zug.d; zug.m2 = [mx, my];
      vorschau(mx - zug.mx, my - zug.my, zug.s, zug.mx, zug.my); return;
    }
    if (zug && !zug.pinch) {
      const [x, y] = punkt(e);
      zug.dx = x - zug.x; zug.dy = y - zug.y;
      if (Math.abs(zug.dx) + Math.abs(zug.dy) > 6) zug.bewegt = true;
      if (zug.bewegt) { vorschau(zug.dx, zug.dy, 1, 0, 0); tipp.hidden = true; return; }
    }
    if (e.pointerType !== "mouse" || zug) return;
    const [x, y] = punkt(e), k = KA.raster && gebiet(x, y);
    if (!k) { tipp.hidden = true; c.style.cursor = ""; return; }
    c.style.cursor = "pointer";
    const g = kaG(k), z = KA.zahlen[k];
    tipp.innerHTML = `<b>PLZ ${k}</b> ${esc(kaName(k))}<br><span>${esc(g.status)}${g.kw ? " · " + kaKwText(g.kw) : ""}${z ? ` · ${z.alle} Kontakte, ${z.kontakt} angeschrieben` : ""}</span>`;
    const r = c.getBoundingClientRect();
    tipp.style.left = Math.min(e.clientX - r.left + 14, r.width - 200) + "px"; tipp.style.top = e.clientY - r.top + 14 + "px"; tipp.hidden = false;
  };
  c.onpointerleave = () => { tipp.hidden = true; };
  const ende = (e) => {
    finger.delete(e.pointerId);
    if (!zug) return;
    const z = zug;
    if (z.pinch) {
      if (finger.size) return; // erst wenn beide Finger weg sind
      zug = null; c.style.transform = "";
      kaZoom(z.s, z.mx, z.my, z.m2[0], z.m2[1]); return;
    }
    zug = null; c.style.transform = "";
    if (e.type === "pointercancel") return;
    if (z.bewegt) {
      KA.ansicht.lat += z.dy / KA.ansicht.z;
      KA.ansicht.lon -= z.dx / (KA_KOS * KA.ansicht.z);
      kaNeuBerechnen(); return;
    }
    // Doppeltipp/Doppelklick = hineinzoomen, einfacher Tipp = Gebiet wählen
    const jetzt = Date.now();
    if (KA.letzterTipp && jetzt - KA.letzterTipp.t < 320 && Math.hypot(z.x - KA.letzterTipp.x, z.y - KA.letzterTipp.y) < 30) {
      KA.letzterTipp = null; clearTimeout(kaBinden.tt); kaZoom(2, z.x, z.y); return;
    }
    KA.letzterTipp = { t: jetzt, x: z.x, y: z.y };
    const k = gebiet(z.x, z.y);
    clearTimeout(kaBinden.tt); kaBinden.tt = setTimeout(() => kaWaehle(k), 280);
  };
  c.onpointerup = ende; c.onpointercancel = ende;
  c.onwheel = (e) => {
    e.preventDefault();
    const [x, y] = punkt(e);
    // Touchpad liefert viele kleine Schritte, Mausrad wenige große
    const f = Math.exp(-Math.max(-300, Math.min(300, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY)) / 450);
    if (!KA.rad) KA.rad = { f: 1, x, y };
    KA.rad.f = Math.max(0.2, Math.min(8, KA.rad.f * f));
    vorschau(0, 0, KA.rad.f, KA.rad.x, KA.rad.y);
    clearTimeout(kaBinden.t);
    kaBinden.t = setTimeout(() => { const r = KA.rad; KA.rad = null; c.style.transform = ""; kaZoom(r.f, r.x, r.y); }, 180);
  };
  if (!kaBinden.rs) kaBinden.rs = window.addEventListener("resize", () => { clearTimeout(kaBinden.rt); kaBinden.rt = setTimeout(() => { if (KA.canvas && KA.canvas.isConnected) kaPasse(false); }, 200); }) || 1;
}
function kaWaehle(k) {
  KA.auswahl = k;
  if (k && typeof detailVerlauf === "function") detailVerlauf();
  kaZeichnen(); kaPanel();
}

const KA_ART = { bueros: "Büros", shk: "SHK-Betriebe / Energieberater", auftraege: "Aufträge" };
function kaPanel() {
  const el = $("#ka-panel"); if (!el) return;
  const k = KA.auswahl;
  el.classList.toggle("ka-inline", !k);
  if (!k) return kaUebersicht(el);
  const i = (KA.info || {})[k] || { orte: [], laender: [] }, g = kaG(k), z = KA.zahlen[k] || { alle: 0, kontakt: 0, aktiv: 0 };
  const kontakte = (KA.kontakte || []).filter((c) => c.plz.startsWith(k));
  const orte = i.orte.length ? i.orte : [];
  const such = (begriff, ort) => `https://www.google.com/maps/search/${encodeURIComponent(begriff + " " + ort)}`;
  el.classList.remove("leer");
  el.innerHTML = `<button class="btn klein" id="ka-zurueck">← Übersicht</button>
    <h2 style="margin:8px 0 2px">PLZ ${esc(k)} · ${esc(orte.slice(0, 3).join(", "))}</h2>
    <div class="meta">${esc(i.laender.join(", "))}${i.km != null ? ` · ca. ${i.km} km von dir` : ""}${i.plzAnzahl ? ` · ${i.plzAnzahl} Postleitzahlen` : ""}</div>
    <div class="ka-status">${KA_STATUS.map((s) => `<button class="chip ${g.status === s ? "an" : ""}" data-s="${s}">${s}</button>`).join("")}</div>
    <div class="feld"><label>Geplant für Woche</label><input type="week" id="ka-kw" value="${esc(g.kw || "")}"></div>
    <div class="feld"><label>Notiz zum Gebiet</label><textarea id="ka-notiz" rows="3" placeholder="z. B. Gelbe Seiten bis Seite 3 durch, Kammerliste fehlt noch …">${esc(g.notiz || "")}</textarea></div>
    ${g.erledigt ? `<p class="meta">Erledigt am ${de(datum(g.erledigt))}</p>` : ""}
    <div class="ka-zahlen"><div><b>${z.alle}</b><span>Kontakte</span></div><div><b>${z.kontakt}</b><span>angeschrieben</span></div><div><b>${z.aktiv}</b><span>Gespräch / Kunde</span></div></div>
    ${z.alle ? `<div class="ka-balken"><i style="width:${Math.round(z.kontakt / z.alle * 100)}%"></i></div>` : ""}
    ${Object.keys(KA_ART).map((a) => {
      const l = kontakte.filter((c) => c.art === a).sort((x, y) => x.plz.localeCompare(y.plz) || String(x.name).localeCompare(String(y.name)));
      if (!l.length) return "";
      return `<h3>${KA_ART[a]} (${l.length})</h3>` + l.slice(0, 80).map((c) => `<div class="zeile ka-k" data-a="${a}" data-id="${esc(c.id)}">
        <span class="ka-p ka-${c.stufe}"></span>${esc(c.name)} <span class="meta">· ${esc([c.plz, c.ort].filter(Boolean).join(" "))} · ${esc(c.status)}</span></div>`).join("")
        + (l.length > 80 ? `<p class="meta">… und ${l.length - 80} weitere</p>` : "");
    }).join("") || `<p class="meta">Noch keine Kontakte in diesem Gebiet.</p>`}
    <h3>Neue Kontakte suchen</h3>
    <p class="meta">Öffnet Google Maps. Gefundene Betriebe über „SHK-Partner“ oder „Büros“ anlegen (Erstkontakt nur per Brief).</p>
    <div class="ka-suche">${orte.slice(0, 4).map((o) => `<div><b>${esc(o)}</b>
      <a href="${such("Heizungsbauer", o)}" target="_blank" rel="noopener">Heizungsbauer</a>
      <a href="${such("Energieberater", o)}" target="_blank" rel="noopener">Energieberater</a>
      <a href="${such("Ingenieurbüro TGA", o)}" target="_blank" rel="noopener">TGA-Büros</a>
      <a href="${such("Architekturbüro", o)}" target="_blank" rel="noopener">Architekten</a></div>`).join("")}</div>`;
  $("#ka-zurueck").onclick = () => (typeof zurueck === "function" ? zurueck() : kaWaehle(null));
  el.querySelectorAll(".ka-status [data-s]").forEach((b) => b.onclick = async () => {
    const s = b.dataset.s, f = { status: s };
    if (s === "Geplant" && !g.kw) f.kw = kaFreieWoche();
    if (s === "In Arbeit" && !g.kw) f.kw = kaKw();
    await kaSetze(k, f); kaZeichnen(); kaPanel(); kaBadge();
  });
  $("#ka-kw").onchange = async (e) => { const v = e.target.value; await kaSetze(k, { kw: v, ...(v && kaG(k).status === "Offen" ? { status: "Geplant" } : {}) }); kaZeichnen(); kaPanel(); kaBadge(); };
  $("#ka-notiz").onchange = async (e) => { await kaSetze(k, { notiz: e.target.value.trim() }); toast("Notiz gespeichert."); };
  el.querySelectorAll(".ka-k").forEach((r) => r.onclick = () => kaOeffne(r.dataset.a, r.dataset.id));
}
function kaOeffne(art, id) {
  if (art === "bueros") return zeigeBuero(id);
  if (art === "shk" && typeof SHK !== "undefined") { SHK.aktuell = id; S.suche = ""; return geheZu("shk"); }
  if (art === "auftraege") return zeigeTreffer(id);
}
function kaUebersicht(el) {
  const info = KA.info || {}, alle = Object.keys(info);
  const n = (s) => alle.filter((k) => kaG(k).status === s).length;
  const erledigt = n("Erledigt"), kw = kaKw();
  const geplant = Object.entries(KA.gebiete).filter(([, g]) => g.kw && g.status !== "Erledigt" && g.kw >= kw).sort((a, b) => a[1].kw.localeCompare(b[1].kw) || a[0].localeCompare(b[0]));
  const ueberfaellig = Object.entries(KA.gebiete).filter(([, g]) => g.kw && g.kw < kw && ["Geplant", "In Arbeit"].includes(g.status));
  const wochen = {};
  for (const [k, g] of geplant) (wochen[g.kw] = wochen[g.kw] || []).push(k);
  const rest = alle.length - erledigt - n("Später");
  const tempo = Math.max(1, KA.proWoche);
  const zeile = (k) => `<div class="zeile ka-g" data-k="${k}"><b>PLZ ${k}</b> ${esc(kaName(k))} <span class="meta">· ${esc(kaG(k).status)}${(KA.zahlen[k] || {}).alle ? ` · ${KA.zahlen[k].alle} Kontakte` : ""}${info[k] && info[k].km != null ? ` · ${info[k].km} km` : ""}</span></div>`;
  el.classList.remove("leer");
  el.innerHTML = `<h2 style="margin-top:0">Deutschland abarbeiten</h2>
    <div class="ka-zahlen"><div><b>${erledigt}</b><span>von ${alle.length} Gebieten erledigt</span></div><div><b>${n("In Arbeit")}</b><span>in Arbeit</span></div><div><b>${n("Geplant")}</b><span>geplant</span></div></div>
    <div class="ka-balken"><i style="width:${alle.length ? Math.round(erledigt / alle.length * 100) : 0}%"></i></div>
    <p class="meta">Bei ${tempo} Gebieten pro Woche bist du in etwa ${Math.ceil(rest / tempo)} Wochen durch.</p>
    <div class="knoepfe"><button class="btn haupt" id="ka-planen">Nächste Woche planen</button>
      <label class="meta">Gebiete pro Woche <select id="ka-prowoche">${[1, 2, 3, 4, 5].map((x) => `<option ${x === KA.proWoche ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
    <p class="meta">Schlägt die nächsten offenen Gebiete vor, vom Standort${S.heimat ? "" : " (im Menü unter Einstellungen deine PLZ eintragen)"} aus nach außen. Klick auf ein Gebiet in der Karte öffnet es.</p>
    ${ueberfaellig.length ? `<h3>Noch offen aus früheren Wochen</h3>${ueberfaellig.map(([k]) => zeile(k)).join("")}` : ""}
    ${Object.keys(wochen).length ? Object.entries(wochen).map(([w, l]) => `<h3>${kaKwText(w)}${w === kw ? " (diese Woche)" : ""} <span class="meta">ab ${de(kaKwMontag(w))}</span></h3>${l.map(zeile).join("")}`).join("")
      : `<p>Noch nichts geplant. „Nächste Woche planen“ verteilt die ersten Gebiete.</p>`}
    ${erledigt ? `<h3>Zuletzt erledigt</h3>${Object.entries(KA.gebiete).filter(([, g]) => g.status === "Erledigt").sort((a, b) => String(b[1].erledigt).localeCompare(String(a[1].erledigt))).slice(0, 5).map(([k]) => zeile(k)).join("")}` : ""}`;
  $("#ka-planen").onclick = kaWochePlanen;
  $("#ka-prowoche").onchange = async (e) => { KA.proWoche = +e.target.value; S.einst.karte_pro_woche = e.target.value; await speichere("/einstellungen", "PUT", { karte_pro_woche: e.target.value }); kaPanel(); };
  el.querySelectorAll(".ka-g").forEach((r) => r.onclick = () => kaWaehle(r.dataset.k));
}

// Zahl am Reiter: Gebiete, die diese Woche (oder früher) dran sind und noch nicht erledigt
function kaFaellig() {
  kaGebieteLaden();
  const kw = kaKw();
  return Object.values(KA.gebiete).filter((g) => g.kw && g.kw <= kw && ["Geplant", "In Arbeit"].includes(g.status)).length;
}
function kaBadge() {
  const k = document.querySelector('.unterreiter button[data-r="karte"]');
  if (!k) return;
  const alt = k.querySelector(".zahl"); if (alt) alt.remove();
  const n = kaFaellig();
  if (n) k.insertAdjacentHTML("beforeend", `<span class="zahl blau">${n}</span>`);
}

// --- In die App einhängen (ohne app.js zu ändern) ---
(function kaEinhaengen() {
  const st = document.createElement("style");
  st.textContent = `
    .ka-leiste { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
    .ka-leiste .segment { display: inline-flex; border: 1px solid var(--rand); border-radius: 10px; overflow: hidden; background: var(--weiss); }
    .ka-leiste .segment button { border: 0; background: none; padding: 6px 12px; color: var(--text2); cursor: pointer; font: inherit; font-size: 13px; }
    .ka-leiste .segment button.an { background: var(--akzent-hell); color: var(--akzent); font-weight: 600; }
    .ka-zoom { display: inline-flex; gap: 4px; margin-left: auto; flex-wrap: wrap; }
    .ka-zwei { grid-template-columns: minmax(320px, 1.25fr) minmax(320px, 1fr); }
    .ka-karte { position: relative; overflow: hidden; padding: 8px; }
    .ka-flaeche { position: relative; overflow: hidden; border-radius: 8px; }
    .ka-knoepfe { position: absolute; right: 8px; top: 8px; display: flex; flex-direction: column; border: 1px solid var(--rand); border-radius: 10px; overflow: hidden; box-shadow: var(--schatten); }
    .ka-knoepfe button { width: 40px; height: 40px; border: 0; background: var(--weiss); color: var(--text); font: 600 22px/1 system-ui, sans-serif; cursor: pointer; }
    .ka-knoepfe button + button { border-top: 1px solid var(--rand); }
    .ka-knoepfe button:active { background: var(--akzent-hell); }
    .ka-hilfe { font-size: 12px; margin-top: 4px; }
    .ka-karte canvas { display: block; width: 100%; touch-action: none; user-select: none; }
    .ka-legende { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--text2); margin-top: 6px; }
    .ka-legende i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--rand); }
    .ka-punkte { flex-basis: 100%; }
    .ka-tipp { position: absolute; pointer-events: none; background: var(--weiss); border: 1px solid var(--rand); border-radius: 8px; padding: 6px 9px;
      box-shadow: var(--schatten-gross); font-size: 12.5px; max-width: 240px; z-index: 2; }
    .ka-tipp span { color: var(--text2); }
    .ka-status { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
    .ka-status .chip { cursor: pointer; font-size: 13px; padding: 4px 11px; border: 1px solid var(--rand); background: var(--weiss); }
    .ka-status .chip.an { background: var(--akzent); color: #fff; border-color: var(--akzent); }
    .ka-zahlen { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 6px; }
    .ka-zahlen div { background: var(--hell); border-radius: 10px; padding: 8px 10px; }
    .ka-zahlen b { display: block; font-size: 22px; line-height: 1.1; }
    .ka-zahlen span { font-size: 12px; color: var(--text2); }
    .ka-balken { height: 6px; background: var(--flaeche2); border-radius: 4px; overflow: hidden; margin-bottom: 8px; }
    .ka-balken i { display: block; height: 100%; background: var(--gruen); }
    #ka-panel h3 { font-size: 14px; margin: 14px 0 4px; }
    #ka-panel .zeile { cursor: pointer; padding: 5px 0; border-bottom: 1px solid var(--linie); }
    #ka-panel .zeile:hover { color: var(--akzent); }
    .ka-p { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
    .ka-neu { background: var(--grau); } .ka-kontakt { background: var(--akzent); } .ka-aktiv { background: var(--gruen); } .ka-sperre { background: var(--rot); }
    .ka-suche div { padding: 4px 0; } .ka-suche b { display: inline-block; min-width: 110px; }
    .ka-suche a { margin-right: 10px; font-size: 13px; white-space: nowrap; }
    @media (max-width: 900px) { .zwei > #ka-panel.ka-inline { position: static; border-radius: var(--radius); z-index: auto; padding-top: 14px; }
      .ka-zoom { margin-left: 0; } .ka-karte { margin-bottom: 12px; } }`;
  document.head.appendChild(st);
  const akquise = REITER.find(([g]) => g === "Akquise");
  if (akquise && !akquise[1].some(([k]) => k === "karte")) akquise[1].push(["karte", "Karte", "karte"]);
  REITER_NAME.karte = "Karte";
  const altInhalt = inhalt, altRender = render, altSchliessen = schliesseDetail;
  schliesseDetail = function () { if (S.reiter === "karte" && KA.auswahl) kaWaehle(null); else altSchliessen(); };
  inhalt = function () { if (S.reiter === "karte") return karte($("#inhalt")); return altInhalt(); };
  render = function () {
    const i = window.ICON;
    if (i && !i.karte) i.karte = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14"/><path d="M15 6v14"/></svg>';
    altRender();
    if (S.reiter === "karte") { const f = document.querySelector(".filter"); if (f) f.remove(); }
    kaBadge();
  };
})();
