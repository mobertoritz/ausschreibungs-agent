// =====================================================================
//  Fenster „Handskizze übernehmen“ (für den PC)
//  1. Foto oder Scan wählen  2. Lage prüfen: liegt der Plan richtig auf dem Foto?  3. Erkanntes prüfen  4. ins Modell übernehmen
//  Gerechnet wird in skizze/lage.js (Foto auf den Plan legen) und skizze/teile.js (aus Strichen werden Teile), hier ist nur die Bedienung.
//  Von cad benutzt: seite, projekt, geschoss, aendern, holen, zeigen, geschossWaehlen, fenster, meldung, bei.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { MEDIEN, abstand, geschosseSortiert, lot, neueId, rund } from "./modell.js";
import { LINIEN } from "./ausgabe.js";
import { planOeffnen } from "./einlesen/ablauf.js";
import { bildGroesse } from "./einlesen/ki.js";
import { abbilden, ausPunkten, einrasten, entzerren, fotoMangel, fotoVorbereiten, gesund, griffpunkte, lageFinden, lageGuete, mal, planRahmen, schaerfe, umkehren, wandkanten } from "./skizze/lage.js";
import { GEGENSTAENDE, PAARE, anfrage, anwenden, bereit, medienText, strichbild, teilName, teileAus, vorschau } from "./skizze/teile.js";

const ARTEN = ".jpg,.jpeg,.png,.webp,.pdf", RAND = 1.2; // so viele Meter rund ums Gebäude werden mit ausgewertet (Legende, Notizen)
const h = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), klon = (x) => JSON.parse(JSON.stringify(x)), warten = () => new Promise((r) => setTimeout(r, 30));
const farbe = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const mehrzahl = (n, ein, viele) => (n === 1 ? ein : `${n} ${viele}`);
const matt = (m, q) => [m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5]];
const zurueck = (m, q) => { const d = m[0] * m[3] - m[1] * m[2], x = q[0] - m[4], y = q[1] - m[5]; return [(m[3] * x - m[2] * y) / d, (m[0] * y - m[1] * x) / d]; };

// Anordnung wie beim Einlesen, damit sich beide Fenster gleich bedienen
const STIL = `<style>
.ge{display:flex;min-height:520px}.ge-bild{flex:1;min-width:0;position:relative;background:#fff;overflow:hidden}.ge-bild canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
.ge-leiste{position:absolute;left:12px;top:12px;display:flex}.ge-leiste button{border-color:var(--text);margin-left:-1px}
.ge-tipp{position:absolute;left:0;bottom:0;padding:6px 12px;background:var(--haupt);color:var(--haupt-text);font-size:14px;max-width:80%}.ge-tipp:empty{display:none}
.ge-rand{width:384px;flex:none;border-left:1px solid var(--text);overflow:auto;padding:14px 16px 0;display:flex;flex-direction:column;gap:14px;background:var(--weiss)}
.ge h2,.ge p{margin:0}.ge h3{margin:0 0 6px}.ge :is(input:not([type=checkbox]),select,textarea){width:100%}
.ge label{display:block}.ge label.haken{display:flex;gap:7px;align-items:center}.ge .reihe{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.ge .paar{display:grid;grid-template-columns:2fr 1fr;gap:8px}
.ge ul{list-style:none;margin:0;padding:0;border:1px solid var(--rand)}.ge li{border-top:1px solid var(--linie);padding:0 0 0 9px}.ge li:first-child{border-top:0}.ge li.an{background:var(--marker-hell)}
.ge li>div:first-child{display:flex;align-items:center}.ge li>div:first-child button{flex:1;border:0;background:none;text-align:left;font-weight:400}.ge li small{display:block}.ge li small.warn{color:var(--gelb)}
.ge li .felder{padding:4px 10px 10px 24px;display:flex;flex-direction:column;gap:7px}
.ge .frage{border:1px solid var(--gelb);background:var(--gelb-hell);padding:8px 10px;display:flex;flex-direction:column;gap:7px;margin-bottom:7px}.ge .frage.an{outline:2px solid var(--text)}.ge .frage>button.link{font-weight:600;text-decoration:none}
.ge-fuss{position:sticky;bottom:0;background:var(--weiss);border-top:1px solid var(--text);margin:auto -16px 0;padding:10px 16px;display:flex;flex-direction:column;gap:8px}.ge-fuss .haupt{min-height:36px}
.ge-start{padding:22px 24px;width:100%;max-width:720px;display:flex;flex-direction:column;gap:16px}.ge-ab{border:1px solid var(--text);outline:1px solid var(--linie);outline-offset:-7px;background:var(--flaeche2);padding:42px 24px;display:flex;flex-direction:column;gap:11px;align-items:center;text-align:center}.ge-ab.drauf{background:var(--marker-hell)}
</style>`;

export function oeffnen(cad) {
  const S = { schritt: "start", bild: null, F: null, H: null, name: "", geschoss: "", hinweis: "", teile: null, sel: null, rueck: [], vor: [], notiz: [], foto: true, mitFoto: false, laeuft: "", fehler: "", fertig: null, lauf: 0 };
  let el = null, cv = null, ctx = null, sicht = null, ziehen = null, V = null, ro = null;

  const geschosse = () => { const p = cad.projekt; return p ? geschosseSortiert(p).filter((g) => p.elemente.filter((e) => e.typ === "wand" && e.geschoss === g.id).length > 2) : []; };
  const kiFragen = () => cad.holen("/cad-ki").then((k) => { S.ki = !!k.bereit; S.kiGrund = k.grund || "Es ist noch kein Claude-Schlüssel hinterlegt."; }, (e) => { S.ki = false; S.kiGrund = e.message; }).then(() => { if (S.schritt === "lage") rand(); });
  cad.bei("projekt", () => {
    const g = geschosse();
    if (S.schritt === "start") return start(S.fehler);
    if (!g.some((x) => x.id === S.geschoss)) { S.lauf++; return start(g.length ? "Das Geschoss zu diesem Foto gibt es im Projekt nicht mehr. Bitte das Foto noch einmal laden." : ""); }
    if (S.fertig && !S.fertig.ids.some((i) => cad.projekt.elemente.some((e) => e.id === i))) { S.fertig = null; cad.meldung("Die Übernahme wurde rückgängig gemacht. Du kannst hier weiterarbeiten."); }
    if (S.hinterlegt && !(cad.projekt.hintergrund || []).some((x) => x.geschoss === S.geschoss)) S.hinterlegt = "";
    V = null; if (!S.laeuft) rand(); malen();
  });
  window.addEventListener("resize", () => malen());

  // ---------- 1. Foto wählen ----------
  function start(fehler = "") {
    if (ro) { ro.disconnect(); ro = null; } cv = null;
    Object.assign(S, { schritt: "start", fehler, laeuft: "" });
    const g = geschosse();
    if (!g.length) return cad.seite(`${STIL}<div class="ge"><div class="ge-start"><div class="leer"><b>In diesem Projekt ist noch kein Gebäude.</b><p style="margin:6px 0 12px">Eine Handskizze wird auf den gedruckten Grundriss gelegt. Dafür muss das Programm die Wände kennen. Lies zuerst den Plan ein, den du ausgedruckt hast.</p><button class="haupt" data-einlesen>Grundriss einlesen</button></div></div></div>`, (w) => { w.querySelector("[data-einlesen]").onclick = () => cad.fenster("einlesen").catch((e) => cad.meldung(e.message)); });
    if (!g.some((x) => x.id === S.geschoss)) S.geschoss = g.some((x) => x.id === cad.geschoss) ? cad.geschoss : g[0].id;
    cad.seite(`${STIL}<div class="ge"><div class="ge-start"><p>Zeichne mit einem farbigen Stift in den ausgedruckten Grundriss: Leitungen, Heizkörper, WC, Steigstränge. Fotografiere das Blatt oder scanne es ein. Du prüfst alles, bevor es ins Modell kommt.</p>
      ${fehler ? `<div class="stand schlecht" role="alert">${h(fehler)}</div>` : ""}
      <label>Welches Geschoss ist auf dem Blatt?<select data-geschoss>${geschossWahl(g)}</select></label>
      <div class="ge-ab"><b>Foto oder Scan hier ablegen</b><button class="haupt" data-wahl>Datei wählen</button><span class="leise">JPG, PNG oder PDF. Das ganze Gebäude sollte zu sehen sein, das Foto darf schräg sein.</span><input type="file" accept="${ARTEN}" hidden></div>
      ${S.bild && S.H ? "<div><button data-zurueck>Zurück zum geladenen Foto</button></div>" : ""}</div></div>`, (w) => {
      const ab = w.querySelector(".ge-ab"), wahl = w.querySelector("input[type=file]");
      w.querySelector("[data-geschoss]").onchange = (e) => { S.geschoss = e.target.value; };
      w.querySelector("[data-wahl]").onclick = () => wahl.click(); wahl.onchange = () => wahl.files[0] && laden(wahl.files[0]);
      ab.ondragover = (e) => { e.preventDefault(); ab.classList.add("drauf"); }; ab.ondragleave = () => ab.classList.remove("drauf");
      ab.ondrop = (e) => { e.preventDefault(); ab.classList.remove("drauf"); if (e.dataTransfer.files[0]) laden(e.dataTransfer.files[0]); };
      const z = w.querySelector("[data-zurueck]"); if (z) z.onclick = () => zeigen(S.teile ? "pruefen" : "lage");
    });
  }
  const geschossWahl = (g) => g.map((x) => `<option value="${h(x.id)}"${x.id === S.geschoss ? " selected" : ""}>${h(x.name)}</option>`).join("");
  const warteSeite = (t) => { if (ro) { ro.disconnect(); ro = null; } cv = null; S.schritt = "laden"; cad.seite(`${STIL}<div class="ge"><div class="ge-start"><p role="status">${h(t)}</p></div></div>`); return warten(); };
  async function laden(datei, seite = 1) {
    const lauf = ++S.lauf;
    if (/\.hei[cf]$/i.test(datei.name)) return start("Fotos im Format HEIC (iPhone) kann das Programm nicht öffnen. Bitte als JPG speichern oder schicken, zum Beispiel per Mail an dich selbst.");
    if (datei.size > 60e6) return start("Die Datei ist größer als 60 MB. Ein normales Handyfoto reicht.");
    await warteSeite(`Lese „${datei.name}“ …`);
    try {
      const { bild, seiten } = await dateiBild(datei, seite); if (lauf !== S.lauf) return;
      Object.assign(S, { bild, seiten, seite, datei, name: datei.name, teile: null, rueck: [], vor: [], sel: null, fertig: null, H: null, notiz: [], kosten: null });
      await warteSeite("Suche den Grundriss auf dem Foto …");
      S.F = fotoVorbereiten(bild.getContext("2d").getImageData(0, 0, bild.width, bild.height));
      const m = fotoMangel(S.F); if (m) { S.bild = null; return start(m); }
      if (lauf === S.lauf) { lageSuchen(); zeigen("lage"); }
    } catch (e) { if (lauf !== S.lauf) return; console.warn(e); S.bild = null; start(e && e.constructor === Error ? e.message : "Diese Datei konnte nicht gelesen werden. Bitte ein anderes Foto versuchen."); }
  }

  // ---------- 2. Lage ----------
  function lageSuchen() {
    const r = lageFinden(S.F, cad.projekt, S.geschoss); S.von = "auto";
    if (r) return Object.assign(S, { H: r.H, guete: r.guete, sicher: r.sicher });
    // Nichts gefunden: Plan mittig auf das Foto legen, der Rest geht von Hand
    const q = griffpunkte(cad.projekt, S.geschoss), x = q.map((a) => a[0]), y = q.map((a) => a[1]), X0 = Math.min(...x), Y0 = Math.min(...y), z = 0.7 * Math.min(S.bild.width / (Math.max(...x) - X0), S.bild.height / (Math.max(...y) - Y0)), dx = (S.bild.width - z * (Math.max(...x) - X0)) / 2, dy = (S.bild.height - z * (Math.max(...y) - Y0)) / 2;
    Object.assign(S, { H: [z, 0, dx - z * X0, 0, -z, S.bild.height - dy + z * Y0, 0, 0, 1], guete: 0, sicher: false });
  }
  // Neue Lage: schon Erkanntes wandert mit, ein neuer KI-Aufruf ist nicht nötig
  function lageSetzen(H, von) {
    if (S.teile) { const M = mal(umkehren(H), S.H); for (const l of [S.teile, ...S.rueck, ...S.vor]) for (const t of l) t.punkte = t.punkte.map((q) => abbilden(M, q)); }
    S.H = H; S.gerade = null; V = null; S.von = von; S.guete = lageGuete(S.F, cad.projekt, S.geschoss, H); S.sicher = false; S.fertig = null;
  }
  const lageOk = () => gesund(S.H, griffpunkte(cad.projekt, S.geschoss));
  function drehen() { const q = griffpunkte(cad.projekt, S.geschoss), f = q.map((a) => abbilden(S.H, a)); lageSetzen(ausPunkten(q, q.map((_, i) => f[(i + 1) % 4])), "hand"); sicht = null; rand(); malen(); }
  // Foto gerade gerückt, für Anzeige, KI und Hintergrund. px = Bildpunkte je Meter
  function gerade() {
    if (S.gerade) return S.gerade;
    const r = planRahmen(cad.projekt, S.geschoss, RAND), b = r.x1 - r.x0, t = r.y1 - r.y0, q = Math.max(40, Math.min(400, schaerfe(S.H, r) * 1.15)), g = bildGroesse(b * q, t * q), px = Math.min(g.breite / b, g.hoehe / t), bild = entzerren(S.bild.getContext("2d").getImageData(0, 0, S.bild.width, S.bild.height), S.H, r, px), c = document.createElement("canvas");
    c.width = bild.width; c.height = bild.height; c.getContext("2d").putImageData(new ImageData(bild.data, bild.width, bild.height), 0, 0);
    return (S.gerade = { r, px, bild, c });
  }
  async function erkennen() {
    if (S.teile && S.rueck.length && !S.kiFrage) { S.kiFrage = true; return rand(); }
    const lauf = ++S.lauf; S.kiFrage = false; S.fehler = ""; S.laeuft = "Claude liest deine Zeichnung. Das dauert meist unter einer Minute."; rand(); malen(); await warten();
    try {
      const p = cad.projekt, gid = S.geschoss, G = gerade(), a = await cad.holen("/cad/skizze-ki", "POST", { bild: G.c.toDataURL("image/jpeg", 0.9).split(",")[1], typ: "image/jpeg", breite: G.c.width, hoehe: G.c.height, text: anfrage(p, gid, G.r, G.px, S.hinweis) });
      if (lauf !== S.lauf) return; S.laeuft = "";
      if (a.unlesbar) { S.fehler = "Die Zeichnung ist auf dem Foto nicht zu lesen. Bitte bei gutem Licht, scharf und möglichst gerade von oben fotografieren."; return rand(); }
      const teile = teileAus(p, gid, a, (x, y) => [G.r.x0 + x / G.px, G.r.y1 - y / G.px], strichbild(p, gid, G.bild, G.r, G.px));
      if (!teile.length) { S.fehler = "Auf dem Foto wurde nichts Eingezeichnetes gefunden. Ist es das richtige Blatt? Ein kräftiger, farbiger Stift hilft." + (a.hinweise.length ? " Hinweis: " + a.hinweise[0] : ""); return rand(); }
      Object.assign(S, { teile, notiz: a.hinweise, verworfen: a.verworfen || 0, kosten: a.kosten, rueck: [], vor: [], sel: null, fertig: null }); V = null; zeigen("pruefen");
    } catch (e) { if (lauf !== S.lauf) return; S.laeuft = ""; S.fehler = e.message; rand(); }
  }
  async function nurFoto() {
    S.laeuft = "Lege das Foto hinter den Plan …"; S.fehler = ""; rand(); await warten();
    try { const a = await fotoAnhang(); await cad.aendern("Foto der Handskizze hinterlegen", () => null, { anhang: () => [a] }); await cad.geschossWaehlen(S.geschoss); S.hinterlegt = "Das Foto liegt jetzt hinter dem Plan. Du kannst die Leitungen mit den Zeichenwerkzeugen nachziehen."; }
    catch (e) { S.fehler = "Das hat nicht geklappt: " + e.message; }
    S.laeuft = ""; rand();
  }
  async function fotoAnhang() {
    const G = gerade(), inhalt = await new Promise((ok) => G.c.toBlob(ok, "image/jpeg", 0.85));
    return { h: { id: neueId("h"), art: "bild", name: "Handskizze " + S.name, geschoss: S.geschoss, p: [rund(G.r.x0, 3), rund(G.r.y0, 3)], breite: rund(G.c.width / G.px, 3), hoehe: rund(G.c.height / G.px, 3), deckkraft: 0.6 }, inhalt };
  }

  // ---------- 3. Prüfen ----------
  const finde = (id) => (S.teile || []).find((t) => t.id === id), bild = () => (V ||= vorschau(cad.projekt, S.geschoss, S.teile));
  const merken = () => { S.rueck.push(klon(S.teile)); if (S.rueck.length > 80) S.rueck.shift(); S.vor = []; };
  function aendern(fn) { merken(); fn(); neu(); }
  function neu() { V = null; S.fertig = null; S.fehler = ""; rand(); malen(); }
  function schritt(vor) { const von = vor ? S.vor : S.rueck, nach = vor ? S.rueck : S.vor; if (!von.length) return; nach.push(klon(S.teile)); S.teile = von.pop(); if (!finde(S.sel)) S.sel = null; neu(); }
  function waehle(id, hin) {
    S.sel = id; rand(); const z = el.querySelector(".ge-rand .an"); if (z) z.scrollIntoView({ block: "nearest" });
    const t = finde(id); if (hin && t && sicht) { const m = t.punkte.reduce((a, q) => [a[0] + q[0] / t.punkte.length, a[1] + q[1] / t.punkte.length], [0, 0]), q = matt(sicht, m), b = cv.clientWidth, y = cv.clientHeight; if (q[0] < 40 || q[1] < 60 || q[0] > b - 40 || q[1] > y - 40) { sicht[4] += b / 2 - q[0]; sicht[5] += y / 2 - q[1]; } }
    malen();
  }
  const mediumWahl = (jetzt, paare) => `${jetzt.length ? "" : '<option value="">Bitte wählen</option>'}${[...Object.keys(MEDIEN).map((m) => [m]), ...(paare ? PAARE : [])].map((l) => `<option value="${l.join()}"${l.join() === jetzt.join() ? " selected" : ""}>${h(medienText(l))}</option>`).join("")}`;
  const NAMEN = GEGENSTAENDE.map((k) => [k, KATALOG[k].name]).sort((a, b) => a[1].localeCompare(b[1], "de"));
  const gegenstandWahl = (jetzt) => `${jetzt ? "" : '<option value="">Bitte wählen</option>'}${NAMEN.map(([k, n]) => `<option value="${k}"${k === jetzt ? " selected" : ""}>${h(n)}</option>`).join("")}`;
  const artWahl = (t) => (t.art === "gegenstand" ? gegenstandWahl(t.was) : mediumWahl(t.medien, t.art === "leitung"));
  const setzeArt = (t, w) => { if (t.art === "gegenstand") t.was = w; else t.medien = w ? w.split(",") : []; };
  const hatArt = (t) => t.art === "text" || (t.art === "gegenstand" ? !!t.was : t.medien.length > 0);
  function frageHtml(t) {
    const jetzt = t.art === "gegenstand" ? t.was : t.medien.join(), l = [...new Set([jetzt, ...t.auswahl])].filter(Boolean).slice(0, 5), n = (w) => (t.art === "gegenstand" ? KATALOG[w].name : medienText(w.split(",")));
    return `<div class="frage${t.id === S.sel ? " an" : ""}"><button class="link" data-sel="${t.id}">${h(t.frage)}</button><div class="reihe">${l.map((w) => `<button data-antwort="${t.id}" data-wert="${w}">${h(n(w))}</button>`).join("")}<button class="weg" data-weglassen="${t.id}">Weglassen</button></div><select data-antwort-wahl="${t.id}" aria-label="Etwas anderes"><option value="">Etwas anderes …</option>${t.art === "gegenstand" ? gegenstandWahl("-") : mediumWahl(["-"], t.art === "leitung")}</select></div>`;
  }
  function zeileHtml(t) {
    const an = t.id === S.sel, w = t.an ? bild().hinweise[t.id] : t.grund;
    return `<li class="${an ? "an" : ""}"><div><input type="checkbox" data-an="${t.id}"${t.an ? " checked" : ""} aria-label="${h(teilName(t))} übernehmen"><button data-sel="${t.id}">${h(teilName(t))}${w ? `<small class="${t.an ? "warn" : ""}">${h(w)}</small>` : ""}</button></div>${an ? felderHtml(t) : ""}</li>`;
  }
  function felderHtml(t) {
    const art = t.art === "text" ? `<label>Text<input data-f="text" maxlength="200" value="${h(t.text)}"></label>` : `<label>${t.art === "gegenstand" ? "Gegenstand" : "Leitungsart"}<select data-f="art">${artWahl(t)}</select></label>`;
    const zusatz = t.art === "leitung" ? `<label>DN<input data-f="dn" inputmode="numeric" placeholder="automatisch" value="${t.dn || ""}"></label>` : t.art === "gegenstand" && t.was && KATALOG[t.was].streckbar ? `<label>Breite cm<input data-f="breite" inputmode="decimal" placeholder="automatisch" value="${t.breite ? String(rund(t.breite * 100, 1)).replace(".", ",") : ""}"></label>` : "";
    return `<div class="felder"><div class="${zusatz ? "paar" : ""}">${art}${zusatz}</div>${t.art === "strang" && cad.projekt.geschosse.length > 1 ? `<label class="haken"><input type="checkbox" data-f="alle"${t.alle ? " checked" : ""}> auch in den anderen Geschossen</label>` : ""}<span class="leise">${t.art === "leitung" ? "Punkte im Bild ziehen, um den Weg zu ändern." : "Im Bild mit der Maus verschieben."}</span></div>`;
  }

  // ---------- Übernehmen ----------
  async function uebernehmen() {
    const n = S.teile.filter(bereit).length, teile = klon(S.teile), gid = S.geschoss; S.laeuft = "Übernehme in den Plan …"; S.fehler = ""; rand(); await warten();
    try {
      const a = S.mitFoto ? await fotoAnhang() : null, r = await cad.aendern("Handskizze übernehmen", (p) => anwenden(p, gid, teile), a ? { anhang: () => [a] } : {});
      S.fertig = { n, ids: r.alle, offen: Object.keys(r.hinweise).length }; S.laeuft = "";
      await cad.geschossWaehlen(gid); cad.zeigen(r.alle); cad.meldung(`${mehrzahl(n, "Ein Teil", "Teile")} übernommen`);
    } catch (e) { console.warn(e); S.laeuft = ""; S.fehler = "Übernehmen hat nicht geklappt: " + e.message; }
    rand();
  }

  // ---------- Seite mit Bild und Rand ----------
  function zeigen(schr) {
    S.schritt = schr; S.fehler = ""; if (ro) ro.disconnect(); sicht = null;
    cad.seite(`${STIL}<div class="ge"><div class="ge-bild"><canvas tabindex="0" aria-label="${schr === "lage" ? "Foto mit dem Plan darüber" : "Erkannte Teile auf dem Foto"}"></canvas><div class="ge-leiste" role="toolbar">
      ${schr === "pruefen" ? `<button data-rueck title="Rückgängig (Strg+Z)">↶</button><button data-vor title="Wiederholen (Strg+Y)">↷</button><button data-foto aria-pressed="${S.foto}">Foto</button>` : `<button data-dreh title="Der Plan liegt um 90° verdreht auf dem Foto">Plan drehen</button>`}
      <button data-alles title="Alles zeigen">⤢</button></div><div class="ge-tipp" role="status"></div></div><div class="ge-rand"></div></div>`, (w) => {
      el = w; cv = w.querySelector("canvas"); ctx = cv.getContext("2d"); const auf = (q, f) => { const b = w.querySelector(q); if (b) b.onclick = f; };
      auf("[data-rueck]", () => schritt(false)); auf("[data-vor]", () => schritt(true)); auf("[data-dreh]", drehen); auf("[data-alles]", () => { sicht = null; malen(); });
      auf("[data-foto]", (e) => { S.foto = !S.foto; e.target.setAttribute("aria-pressed", S.foto); malen(); });
      ro = new ResizeObserver(() => { sicht = null; malen(); }); ro.observe(cv.parentElement); bedienung(); rand(); malen();
    });
  }
  function rand() {
    if (!el || !cv || !cv.isConnected) return;
    const r = el.querySelector(".ge-rand"), oben = r.scrollTop, a = document.activeElement, f = a && r.contains(a) && a.dataset.f;
    r.innerHTML = S.schritt === "lage" ? lageHtml() : pruefHtml(); r.scrollTop = oben; if (f) { const x = r.querySelector(`[data-f="${f}"]`); if (x) x.focus(); }
    el.querySelector(".ge-tipp").textContent = S.laeuft || (S.schritt === "lage" ? "Die farbigen Linien sind die Wände aus dem Plan. Sie müssen auf den gedruckten Wänden liegen." : "");
    for (const b of el.querySelectorAll(".ge-leiste button")) b.disabled = !!S.laeuft || (b.matches("[data-rueck]") && !S.rueck.length) || (b.matches("[data-vor]") && !S.vor.length);
    if (S.laeuft) for (const b of r.querySelectorAll("button:not([data-stopp]),input,select,textarea")) b.disabled = true;
    binden(r);
  }
  const meldungen = () => (S.fehler ? `<div class="stand schlecht" role="alert">${h(S.fehler)}</div>` : "");
  function lageHtml() {
    const ok = lageOk(), gut = ok && (S.sicher || S.guete > 0.8);
    return `<div><h2>Liegt der Plan richtig auf dem Foto?</h2></div>
      <div class="stand ${gut ? "gut" : ok ? "" : "schlecht"}" data-lage>${gut ? "Der Plan passt auf das Foto. Bitte kurz ansehen." : !ok ? "So kann der Plan nicht liegen. Zieh die vier Punkte auf ihre Ecken." : S.von === "auto" ? "Die Lage ist nicht sicher. Zieh die vier Punkte auf die passenden Ecken im Foto und klick auf „Einrasten“. Stimmt das Geschoss?" : "Noch nicht genau. „Einrasten“ zieht den Plan auf die gedruckten Wände."}</div>
      <div class="reihe"><button data-einrasten${ok ? "" : " disabled"}>Einrasten</button><button data-suchen>Neu suchen</button></div>
      <label>Geschoss<select data-geschoss>${geschossWahl(geschosse())}</select></label>
      ${S.seiten > 1 ? `<label>Seite im PDF<select data-seite>${Array.from({ length: S.seiten }, (_, i) => `<option${i + 1 === S.seite ? " selected" : ""}>${i + 1}</option>`).join("")}</select></label>` : ""}
      <label>Was bedeuten deine Farben und Zeichen? <span class="leise">(hilft beim Erkennen)</span><textarea data-hinweis rows="2" maxlength="500" placeholder="zum Beispiel: Blau ist Kaltwasser, Rot ist Warmwasser">${h(S.hinweis)}</textarea></label>
      ${S.hinterlegt ? `<div class="stand gut">${h(S.hinterlegt)}</div>` : ""}
      <div class="ge-fuss">${meldungen()}${S.kiFrage ? `<div class="hinweis">Deine Änderungen in der Vorschau gehen dabei verloren.</div>` : ""}
      ${S.laeuft ? `<p role="status">${h(S.laeuft)}</p>${/Claude/.test(S.laeuft) ? "<button data-stopp>Abbrechen</button>" : ""}` : `
        ${S.ki === false ? `<div class="hinweis">Das Erkennen braucht die KI. ${h(S.kiGrund)} <button class="link" data-kineu>Noch einmal prüfen</button></div>` : ""}
        ${S.teile ? `<button class="haupt" data-vorschau${ok ? "" : " disabled"}>Weiter zur Vorschau</button>` : ""}
        <button class="${S.teile ? "" : "haupt"}" data-erkennen${ok && S.ki ? "" : " disabled"}>${S.kiFrage ? "Trotzdem neu erkennen" : S.teile ? "Neu erkennen lassen" : "Zeichnung erkennen"}</button>
        ${S.ki !== false ? `<span class="leise">Der Ausschnitt mit dem Gebäude geht dafür an Claude von Anthropic.</span>` : ""}
        <div class="reihe"><button data-nurfoto${ok ? "" : " disabled"}>Nur Foto hinter den Plan legen</button><button data-anders>Anderes Foto</button></div>`}</div>`;
  }
  function pruefHtml() {
    const o = S.teile.filter((t) => t.an && t.offen), an = S.teile.filter((t) => t.an && !t.offen), aus = S.teile.filter((t) => !t.an), n = S.teile.filter(bereit).length, F = S.fertig;
    return `<div><h2>${n || o.length ? "Stimmt das so?" : "Nichts ausgewählt"}</h2><p class="leise">Haken weg = kommt nicht ins Modell. Anklicken = ändern.${S.kosten != null ? ` Das Erkennen hat etwa ${Math.max(1, Math.round(S.kosten * 100))} US-Cent gekostet.` : ""}</p></div>
      ${S.notiz.length || S.verworfen ? `<div class="hinweis">${S.notiz.map(h).join("<br>")}${S.verworfen ? `${S.notiz.length ? "<br>" : ""}${mehrzahl(S.verworfen, "Ein Teil war", "Teile waren")} nicht zu deuten. Bitte mit dem Foto vergleichen.` : ""}</div>` : ""}
      ${o.length ? `<section><h3>Zu klären (${o.length})</h3>${o.map(frageHtml).join("")}</section>` : ""}
      ${an.length ? `<section><h3>Wird übernommen (${an.length})</h3><ul>${an.map(zeileHtml).join("")}</ul></section>` : ""}
      ${aus.length ? `<section><h3>Bleibt weg (${aus.length})</h3><ul>${aus.map(zeileHtml).join("")}</ul></section>` : ""}
      <div class="ge-fuss">${meldungen()}${S.laeuft ? `<p role="status">${h(S.laeuft)}</p>` : F ? `<div class="stand gut">${mehrzahl(F.n, "Ein Teil ist", "Teile sind")} im Modell. Strg+Z in FreeCAD nimmt alles in einem Schritt zurück.</div><button class="haupt" data-zeigen>Im Plan zeigen</button><button data-anders>Nächstes Foto</button>`
        : `${o.length ? `<span class="leise">${mehrzahl(o.length, "Eine offene Frage", "offene Fragen")}. ${o.length === 1 ? "Dieses Teil wird" : "Diese Teile werden"} ohne Antwort nicht übernommen.</span>` : ""}<label class="haken"><input type="checkbox" data-mitfoto${S.mitFoto ? " checked" : ""}> Foto hinter den Plan legen</label><button class="haupt" data-rein${n ? "" : " disabled"}>${n ? mehrzahl(n, "Ein Teil", "Teile") + " ins Modell übernehmen" : "Ins Modell übernehmen"}</button><div class="reihe"><button data-lage>Zurück zur Lage</button><button data-anders>Anderes Foto</button></div>`}</div>`;
  }
  function binden(r) {
    const auf = (q, art, f) => r.querySelectorAll(q).forEach((x) => { x[art] = () => f(x); });
    auf("[data-einrasten]", "onclick", () => { const e = einrasten(S.F, cad.projekt, S.geschoss, S.H); if (e && e.guete >= S.guete) lageSetzen(e.H, "hand"); else cad.meldung("Hier passt der Plan nicht genauer. Zieh die Punkte näher an die richtigen Ecken."); rand(); malen(); });
    auf("[data-suchen]", "onclick", () => suchen()); auf("[data-geschoss]", "onchange", (x) => { S.geschoss = x.value; S.teile = null; S.rueck = []; S.vor = []; suchen(); });
    auf("[data-seite]", "onchange", (x) => laden(S.datei, Number(x.value))); auf("[data-hinweis]", "oninput", (x) => { S.hinweis = x.value; });
    auf("[data-erkennen]", "onclick", erkennen); auf("[data-stopp]", "onclick", () => { S.lauf++; S.laeuft = ""; rand(); }); auf("[data-kineu]", "onclick", () => { S.ki = null; rand(); kiFragen(); });
    auf("[data-nurfoto]", "onclick", nurFoto); auf("[data-anders]", "onclick", () => { S.hinterlegt = ""; start(); }); auf("[data-vorschau]", "onclick", () => zeigen("pruefen")); auf("[data-lage]", "onclick", () => { S.hinterlegt = ""; zeigen("lage"); });
    auf("[data-sel]", "onclick", (x) => waehle(x.dataset.sel === S.sel ? null : x.dataset.sel, true));
    auf("[data-an]", "onchange", (x) => aendern(() => { const t = finde(x.dataset.an); t.an = x.checked; if (t.an && !hatArt(t)) { t.offen = true; t.frage ||= "Was ist das?"; } }));
    auf("[data-antwort]", "onclick", (x) => aendern(() => { const t = finde(x.dataset.antwort); setzeArt(t, x.dataset.wert); t.offen = false; })); auf("[data-antwort-wahl]", "onchange", (x) => x.value && aendern(() => { const t = finde(x.dataset.antwortWahl); setzeArt(t, x.value); t.offen = false; }));
    auf("[data-weglassen]", "onclick", (x) => aendern(() => { const t = finde(x.dataset.weglassen); t.an = false; t.grund = "Von dir weggelassen."; }));
    auf("[data-f]", "onchange", (x) => aendern(() => { const t = finde(S.sel), z = parseFloat(String(x.value).replace(",", ".")); ({ art: () => { setzeArt(t, x.value); if (hatArt(t)) t.offen = false; }, dn: () => { t.dn = z >= 8 && z <= 300 ? z : 0; }, breite: () => { t.breite = z >= 20 && z <= 400 ? z / 100 : 0; }, alle: () => { t.alle = x.checked; }, text: () => { if (x.value.trim()) t.text = x.value.trim(); } })[x.dataset.f](); }));
    auf("[data-mitfoto]", "onchange", (x) => { S.mitFoto = x.checked; }); auf("[data-rein]", "onclick", uebernehmen); auf("[data-zeigen]", "onclick", () => cad.zeigen(S.fertig.ids));
  }
  async function suchen() { S.laeuft = "Suche den Grundriss auf dem Foto …"; S.gerade = null; V = null; rand(); await warten(); const alt = S.teile && S.H; lageSuchen(); if (alt) { const H = S.H, { guete, sicher } = S; S.H = alt; lageSetzen(H, "auto"); Object.assign(S, { guete, sicher }); } S.laeuft = ""; sicht = null; rand(); malen(); }

  // ---------- Bild ----------
  function einpassen() {
    const b = cv.clientWidth, y = cv.clientHeight, passe = (q, m) => { const l = q.map((a) => matt(m, a)), X = l.map((a) => a[0]), Y = l.map((a) => a[1]), x0 = Math.min(...X), y0 = Math.min(...Y), B = Math.max(...X) - x0, H = Math.max(...Y) - y0, z = Math.min((b - 30) / B, (y - 100) / H); return [m[0] * z, m[1] * z, m[2] * z, m[3] * z, (b - B * z) / 2 - x0 * z, (y - H * z) / 2 + 12 - y0 * z]; };
    if (S.schritt === "pruefen") { const r = planRahmen(cad.projekt, S.geschoss, 0.5); return passe([[r.x0, r.y0], [r.x1, r.y1]], [1, 0, 0, -1, 0, 0]); }
    // Foto so drehen, dass der Plan aufrecht steht
    const g = griffpunkte(cad.projekt, S.geschoss), a = abbilden(S.H, g[0]), c = abbilden(S.H, g[1]), k = lageOk() ? Math.round(Math.atan2(c[1] - a[1], c[0] - a[0]) / (Math.PI / 2)) : 0, m = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]][((k % 4) + 4) % 4];
    return passe([[0, 0], [S.bild.width, 0], [S.bild.width, S.bild.height], [0, S.bild.height]], [...m, 0, 0]);
  }
  function malen() {
    if (!cv || !cv.isConnected || !cv.clientWidth || !cv.clientHeight) return;
    const d = window.devicePixelRatio || 1, b = cv.clientWidth, y = cv.clientHeight; if (cv.width !== Math.round(b * d) || cv.height !== Math.round(y * d)) { cv.width = Math.round(b * d); cv.height = Math.round(y * d); }
    sicht ||= einpassen(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, b, y); ctx.lineJoin = ctx.lineCap = "round";
    if (S.schritt === "lage") malenLage(); else malenTeile();
  }
  const zug = (l, m = sicht) => { ctx.beginPath(); l.forEach((q, i) => { const p = matt(m, q); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); };
  const griff = (q, an) => { const p = matt(sicht, q); ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, 7); ctx.fillStyle = an ? farbe("--z-wahl") : "#fff"; ctx.fill(); ctx.strokeStyle = "#1a2224"; ctx.lineWidth = 2; ctx.stroke(); };
  function malenLage() {
    ctx.save(); ctx.transform(...sicht); ctx.drawImage(S.bild, 0, 0); ctx.restore(); if (!lageOk() && !ziehen) { for (const q of griffpunkte(cad.projekt, S.geschoss)) griff(abbilden(S.H, q)); return; }
    const l = wandkanten(cad.projekt, S.geschoss); ctx.strokeStyle = "#ffffffb0"; ctx.lineWidth = 4; for (let k = 0; k < 2; k++) { for (const [a, c] of l) { zug([abbilden(S.H, a), abbilden(S.H, c)]); ctx.stroke(); } ctx.strokeStyle = farbe("--z-vorschau"); ctx.lineWidth = 1.6; }
    griffpunkte(cad.projekt, S.geschoss).forEach((q, i) => griff(abbilden(S.H, q), ziehen && ziehen.griff === i));
  }
  function malenTeile() {
    const z = Math.abs(sicht[0]), mm = cad.projekt.massstab / 1000;
    if (S.foto) { const G = gerade(); ctx.save(); ctx.globalAlpha = 0.6; ctx.transform(...sicht); ctx.transform(1 / G.px, 0, 0, -1 / G.px, G.r.x0, G.r.y1); ctx.imageSmoothingQuality = "high"; ctx.drawImage(G.c, 0, 0); ctx.restore(); }
    ctx.strokeStyle = S.foto ? "#1a222455" : "#1a2224"; ctx.lineWidth = 1; for (const w of wandkanten(cad.projekt, S.geschoss)) { zug(w); ctx.stroke(); }
    const B = bild().bild, breit = (t) => Math.max(1.6, (t.staerke || 0.35) * mm * z);
    const t0 = finde(S.sel); if (t0) { ctx.strokeStyle = farbe("--z-wahl"); ctx.lineWidth = 11; for (const t of B[t0.id] || []) if (t.p && t.p.length > 1) { zug(t.p); if (t.zu) ctx.closePath(); ctx.stroke(); } }
    for (const t of S.teile) { // was offen ist oder wegbleibt, so wie es gezeichnet wurde
      if (bereit(t)) continue; const f = t.an ? farbe("--z-fang") : "#6d7b7e", sel = t.id === S.sel; ctx.setLineDash(t.an ? [9, 6] : [2, 6]);
      const l = t.art === "leitung" ? t.punkte : umriss(t); zug(l); if (t.art !== "leitung") ctx.closePath(); if (sel) { ctx.strokeStyle = farbe("--z-wahl"); ctx.lineWidth = 9; ctx.stroke(); } ctx.strokeStyle = f; ctx.lineWidth = t.an ? 3 : 2; ctx.stroke(); ctx.setLineDash([]);
      if (t.an) { const q = matt(sicht, t.art === "leitung" ? mitteVon(t.punkte) : t.punkte[0]); ctx.beginPath(); ctx.arc(q[0], q[1], 10, 0, 7); ctx.fillStyle = f; ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = "600 14px Barlow, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("?", q[0], q[1] + 1); }
    }
    for (const t of S.teile) for (const x of B[t.id] || []) {
      ctx.strokeStyle = ctx.fillStyle = x.farbe || "#1a2224";
      if (x.t != null) { const q = matt(sicht, [x.x, x.y]), g = (x.h / 0.72) * z; if (g < 7) continue; ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate((-(x.w || 0) * Math.PI) / 180); ctx.font = `600 ${g}px Barlow, sans-serif`; ctx.textAlign = { l: "left", r: "right" }[x.anker] || "center"; ctx.textBaseline = "middle"; ctx.fillText(x.t, 0, 0); ctx.restore(); continue; }
      if (!x.p || !x.p.length) continue; zug(x.p); if (x.zu) ctx.closePath(); if (x.fuell) { ctx.fillStyle = x.fuell === "layer" ? ctx.strokeStyle : x.fuell === "papier" ? "#ffffffcc" : x.fuell; ctx.fill(); }
      if (!x.ohneRand) { ctx.lineWidth = breit(x); ctx.setLineDash((LINIEN[x.linie || (cad.projekt.layer.find((y) => y.id === x.l) || {}).linie] || []).map((v) => v * mm * z)); ctx.stroke(); ctx.setLineDash([]); }
    }
    if (t0 && t0.art === "leitung") for (const q of t0.punkte) griff(q);
  }
  const umriss = (t) => { const [x, y] = t.punkte[0], [a, b] = (t.box || [0.3, 0.3]).map((v) => Math.max(v, 0.2) / 2); return [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]]; };
  const mitteVon = (l) => { let s = l.reduce((a, q, i) => a + (i ? abstand(q, l[i - 1]) : 0), 0) / 2; for (let i = 1; i < l.length; i++) { const d = abstand(l[i - 1], l[i]); if (s <= d && d > 0) return [l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * s) / d, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * s) / d]; s -= d; } return l[0]; };
  // Welches Teil liegt unter der Maus? Gegenstände und Stränge vor Leitungen, Übernommenes vor Weggelassenem
  function treffer(q) {
    const nah = 9 / Math.abs(sicht[0]), B = bild().bild; let best = null;
    for (const t of S.teile) {
      const l = bereit(t) ? (B[t.id] || []).filter((x) => x.p && x.p.length > 1).map((x) => (x.zu ? [...x.p, x.p[0]] : x.p)) : [t.art === "leitung" ? t.punkte : [...umriss(t), umriss(t)[0]]]; let d = Infinity; for (const p of l) for (let i = 1; i < p.length; i++) d = Math.min(d, lot(p[i - 1], p[i], q).d);
      if (t.art !== "leitung" && l.length) { const X = l.flat().map((a) => a[0]), Y = l.flat().map((a) => a[1]); if (q[0] >= Math.min(...X) && q[0] <= Math.max(...X) && q[1] >= Math.min(...Y) && q[1] <= Math.max(...Y)) d = 0; }
      const c = d + (t.art === "leitung" ? nah * 0.3 : 0) + (t.an ? 0 : nah * 0.5); if (d <= nah && (!best || c < best.c)) best = { c, t };
    }
    return best && best.t;
  }
  function bedienung() {
    const lage = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const punkt = (s) => { if (S.schritt === "lage") return griffpunkte(cad.projekt, S.geschoss).findIndex((q) => abstand(matt(sicht, abbilden(S.H, q)), s) < 13); const t = finde(S.sel); return t && t.art === "leitung" ? t.punkte.findIndex((q) => abstand(matt(sicht, q), s) < 11) : -1; };
    cv.onwheel = (e) => { e.preventDefault(); const [x, y] = lage(e), f = Math.exp(-e.deltaY * 0.0015); sicht = [...sicht.slice(0, 4).map((v) => v * f), x + (sicht[4] - x) * f, y + (sicht[5] - y) * f]; malen(); };
    cv.oncontextmenu = (e) => e.preventDefault();
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId); cv.focus(); const s = lage(e), g = S.laeuft || e.button ? -1 : punkt(s); ziehen = { s, m: [...sicht], griff: g, art: "sicht" };
      if (g >= 0) { ziehen.art = "griff"; if (S.schritt === "lage") { ziehen.q = griffpunkte(cad.projekt, S.geschoss); ziehen.f = ziehen.q.map((q) => abbilden(S.H, q)); } }
      else if (S.schritt === "pruefen" && !e.button && !S.laeuft) { const t = treffer(zurueck(sicht, s)); if (t) Object.assign(ziehen, { art: "teil", t: t.id }); }
      if (g >= 0) malen();
    };
    cv.onpointermove = (e) => {
      const s = lage(e), Z = ziehen;
      if (!Z) { cv.style.cursor = punkt(s) >= 0 ? "move" : S.schritt === "pruefen" && treffer(zurueck(sicht, s)) ? "pointer" : "grab"; return; }
      if (!Z.weit && Math.hypot(s[0] - Z.s[0], s[1] - Z.s[1]) < 4) return;
      if (Z.art === "sicht") { Z.weit = true; sicht = [...Z.m.slice(0, 4), Z.m[4] + s[0] - Z.s[0], Z.m[5] + s[1] - Z.s[1]]; return malen(); }
      const a = zurueck(Z.m, Z.s), b = zurueck(Z.m, s), d = [b[0] - a[0], b[1] - a[1]];
      if (S.schritt === "lage") { Z.weit = true; const f = Z.f.map((q, i) => (i === Z.griff ? [q[0] + d[0], q[1] + d[1]] : q)), H = ausPunkten(Z.q, f); if (H) { Z.H = H; const alt = S.H; S.H = H; malen(); S.H = alt; } return; }
      const t = finde(Z.art === "teil" ? Z.t : S.sel); if (!Z.weit) { Z.weit = true; if (Z.art === "teil") S.sel = Z.t; merken(); Z.p = klon(t.punkte); }
      t.punkte = Z.p.map((q, i) => (Z.art === "teil" || i === Z.griff ? [q[0] + d[0], q[1] + d[1]] : q)); V = null; malen();
    };
    cv.onpointerup = (e) => {
      const Z = ziehen; ziehen = null; if (!Z) return; if (S.schritt === "lage") { if (Z.H) lageSetzen(Z.H, "hand"); if (Z.griff >= 0) { rand(); malen(); } return; }
      if (Z.weit) { if (Z.art !== "sicht") neu(); return; } if (e.button || Z.art === "griff" || S.laeuft) return; waehle(Z.t || null);
    };
    cv.onpointercancel = () => { ziehen = null; malen(); };
  }
  // Am Fenster, nicht am Bild: Nach jedem Klick wird die Liste neu gezeichnet und der Knopf mit dem Fokus ist weg
  window.addEventListener("keydown", (e) => {
    if (document.querySelector(".dialog-hg") || S.schritt !== "pruefen" || S.laeuft || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== "checkbox") return; const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) { e.preventDefault(); return schritt(k === "y" || e.shiftKey); }
    if (k === "escape" && S.sel) waehle(null); if (k === "delete" && finde(S.sel) && finde(S.sel).an) { e.preventDefault(); aendern(() => Object.assign(finde(S.sel), { an: false, grund: "Von dir weggelassen." })); }
  });
  kiFragen(); start();
}

// Foto oder PDF-Seite als Zeichenfläche. Handyfotos stehen danach richtig herum (Drehung aus der Datei)
async function dateiBild(datei, seite) {
  const bytes = new Uint8Array(await datei.arrayBuffer()), weiss = (b, y) => { const c = document.createElement("canvas"); c.width = Math.round(b); c.height = Math.round(y); const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); return [c, x]; };
  if (!bytes.length) throw new Error("Die Datei ist leer.");
  if (String.fromCharCode(...bytes.subarray(0, 1024)).includes("%PDF-")) {
    const plan = await planOeffnen(bytes, datei.name, { seite }), s = await plan.doc.getPage(seite), eins = s.getViewport({ scale: 1 }), v = s.getViewport({ scale: 3200 / Math.max(eins.width, eins.height) }), [c, x] = weiss(v.width, v.height);
    await s.render({ canvasContext: x, viewport: v }).promise; return { bild: c, seiten: plan.seiten };
  }
  let b; try { b = await createImageBitmap(datei); } catch { throw new Error("Das Bild ist beschädigt oder hat ein unbekanntes Format. Möglich sind JPG, PNG und PDF."); }
  if (Math.min(b.width, b.height) < 500) throw new Error("Das Foto ist zu klein. Bitte in voller Größe laden, nicht als Vorschaubild aus einem Chat.");
  const q = Math.min(1, 3600 / Math.max(b.width, b.height)), [c, x] = weiss(b.width * q, b.height * q); x.imageSmoothingQuality = "high"; x.drawImage(b, 0, 0, c.width, c.height); return { bild: c, seiten: 1 };
}
