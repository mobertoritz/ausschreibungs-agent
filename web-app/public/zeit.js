// =====================================================================
//  Auftragsmanager – Reiter "Zeiterfassung"
//  Uhr starten/stoppen (auch aus einem Auftrag heraus), Einträge
//  nachtragen, Wochenübersicht, Stunden je Projekt und daraus eine
//  Rechnung im Reiter "Geld" anlegen.
//  Nutzt Hilfsfunktionen aus app.js und geld.js.
// =====================================================================
"use strict";

const Z = { zeiten: [], laeuft: null, woche: 0 };

async function zeitenLaden() {
  try { Z.zeiten = (await api("/zeiten")).zeiten || []; }
  catch (e) { Z.zeiten = Z.zeiten || []; }
  Z.laeuft = Z.zeiten.find((z) => !z.ende) || null;
}
const zMin = (z) => z.ende ? Number(z.minuten) || 0 : Math.max(0, (Date.now() - new Date(z.beginn)) / 6e4);
// Stundensatz eines Eintrags: 0 = ohne Berechnung, leer = Standardsatz (null, wenn auch der fehlt)
const zStandard = () => Number(String(S.einst.stundensatz || "").replace(",", ".")) || null;
const zSatz = (z, standard = zStandard()) => (z.stundensatz == null || z.stundensatz === "" ? standard : Number(z.stundensatz) || 0);
const zEuro = (min, satz) => Math.round(min / 60 * satz * 100) / 100;
// Einträge nach Stundensatz zusammenfassen. „berechnet“ = Minuten, die Geld kosten, „frei“ = Stundensatz 0,
// „satz“ nur, wenn für alle berechneten Einträge derselbe gilt, „betrag“ nur, wenn jeder einen Satz hat.
function zAbrechnung(l, standard = zStandard()) {
  const gruppen = [];
  for (const z of l) {
    const satz = zSatz(z, standard);
    let g = gruppen.find((x) => x.satz === satz);
    if (!g) gruppen.push(g = { satz, minuten: 0, eintraege: [] });
    g.minuten += zMin(z); g.eintraege.push(z);
  }
  const kostet = gruppen.filter((g) => g.satz !== 0), min = (x) => x.reduce((s, g) => s + g.minuten, 0);
  return { gruppen, berechnet: min(kostet), frei: min(gruppen) - min(kostet), satz: kostet.length === 1 ? kostet[0].satz : null,
    betrag: kostet.some((g) => g.satz == null) ? null : Math.round(kostet.reduce((s, g) => s + zEuro(g.minuten, g.satz), 0) * 100) / 100 };
}
// Vorschlag für die Rechnungsnummer. Planung: die nächste freie Nummer der RE-Reihe (kommt vom Server, dieselbe wie beim
// Festschreiben im Projekt). Andere Bereiche: die zuletzt gestellte Nummer dieses Bereichs weiterzählen, im neuen Jahr ab 1.
function zNummerVorschlag(buchungen, bereich, naechsteRe, jahr) {
  if (bereich === "planung") return naechsteRe || "";
  const zahl = (n) => Number(String(n).match(/(\d+)$/)[1]);
  const l = buchungen.filter((b) => b.art === "einnahme" && b.bereich === bereich && /\d$/.test(b.nummer || "") && !/^RE-/.test(b.nummer))
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum)) || zahl(b.nummer) - zahl(a.nummer));
  if (!l.length) return "";
  const letzte = String(l[0].nummer), altesJahr = (letzte.match(/(20\d\d)(?=\D+\d+$)/) || [])[1];
  const neuesJahr = altesJahr && altesJahr !== String(jahr);
  const kopf = letzte.replace(/\d+$/, "").replace(altesJahr || /$^/, String(jahr)), stellen = letzte.match(/\d+$/)[0].length;
  const vergeben = new Set(buchungen.map((b) => b.nummer));
  let n = neuesJahr ? 1 : zahl(letzte) + 1;
  while (vergeben.has(kopf + String(n).padStart(stellen, "0"))) n++;
  return kopf + String(n).padStart(stellen, "0");
}
const zStd = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const zStdDez = (min) => (Math.round(min / 6) / 10).toLocaleString("de-DE", { minimumFractionDigits: 1 }) + " h";
const zUhrzeit = (s) => s ? new Date(s).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
const zTag = (z) => iso(new Date(z.beginn));
function wocheStart(versatz = 0) { const d = heute(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * versatz); return d; }
function kw(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); }
function zProjekte() {
  const p = new Set();
  S.treffer.filter((d) => PROJEKT.has(d.status)).forEach((d) => p.add(d.titel.slice(0, 80)));
  // Laufende Projekte aus „Projekte“ unter dem Namen, den Soll/Ist dort wiedererkennt
  if (typeof PJ !== "undefined" && PJ.liste && typeof pjName === "function")
    PJ.liste.filter((v) => !["Abgelehnt", "Bezahlt"].includes(v.status)).forEach((v) => p.add(pjName(v)));
  Z.zeiten.forEach((z) => z.projekt && p.add(z.projekt));
  (S.aufgaben || []).forEach((a) => a.projekt && p.add(a.projekt));
  return [...p].sort((a, b) => a.localeCompare(b, "de"));
}
function zErsetzen(neu) {
  const i = Z.zeiten.findIndex((x) => x.id === neu.id);
  if (i >= 0) Z.zeiten[i] = neu; else Z.zeiten.unshift(neu);
  Z.laeuft = Z.zeiten.find((z) => !z.ende) || null;
}

// ---------------------------------------------------------------------
//  Uhr starten / stoppen
// ---------------------------------------------------------------------
async function zeitStarten(f) {
  if (Z.laeuft) await zeitStoppen(true);
  const r = await speichere("/zeiten", "POST", {
    beginn: new Date().toISOString(), projekt: f.projekt || "", beschreibung: f.beschreibung || "", bezug: f.bezug || "",
    bereich: f.bereich || "planung", stundensatz: zStandard() ?? "",
  });
  zErsetzen(r.zeit);
  toast("⏱ Zeiterfassung läuft" + (f.projekt ? ": " + f.projekt : ""));
  zNeu();
}
async function zeitStoppen(still) {
  const z = Z.laeuft; if (!z) return;
  const ende = new Date();
  const r = await speichere("/zeit/" + encodeURIComponent(z.id), "PUT", { ende: ende.toISOString(), minuten: Math.max(1, Math.round((ende - new Date(z.beginn)) / 6e4)) });
  zErsetzen(r.zeit);
  if (!still) toast(`Gestoppt: ${zStd(r.zeit.minuten)} Std.${z.projekt ? " für " + z.projekt : ""}`);
  zNeu();
}
function zNeu() {
  uhrMini();
  if (S.reiter === "zeit") zeiterfassung($("#inhalt"));
  if (window.erinnerungenZaehlen) erinnerungenZaehlen();
}

// Laufende Uhr oben in der Kopfzeile (auf allen Seiten sichtbar)
function uhrMini() {
  const el = $("#uhr-mini"); if (!el) return;
  const z = Z.laeuft;
  if (!z) { el.innerHTML = ""; el.className = ""; return; }
  el.className = "uhr-pille";
  el.innerHTML = `<span class="uhr-punkt"></span><span class="uhr-zeit">${zStd(zMin(z))}</span><span class="uhr-prj">${esc(z.projekt || z.beschreibung || "Zeiterfassung")}</span><button title="Stoppen (T)">${ICON.stop}</button>`;
  el.onclick = (e) => { if (e.target.closest("button")) zeitStoppen(); else geheZu("zeit"); };
}
setInterval(() => {
  if (!Z.laeuft) return;
  const t = zStd(zMin(Z.laeuft));
  document.querySelectorAll(".uhr-zeit").forEach((x) => (x.textContent = t));
  const g = $("#z-gross"); if (g) g.textContent = t + ":" + String(Math.floor((Date.now() - new Date(Z.laeuft.beginn)) / 1000) % 60).padStart(2, "0");
}, 1000);

// ---------------------------------------------------------------------
//  Seite
// ---------------------------------------------------------------------
function zeiterfassung(el) {
  const ws = wocheStart(Z.woche), we = new Date(ws); we.setDate(we.getDate() + 7);
  const inWoche = Z.zeiten.filter((z) => { const d = new Date(z.beginn); return d >= ws && d < we; });
  const h = heute(), monat = iso(h).slice(0, 7);
  const summe = (l) => l.reduce((s, z) => s + zMin(z), 0);
  const heuteMin = summe(Z.zeiten.filter((z) => zTag(z) === iso(h)));
  const monatMin = summe(Z.zeiten.filter((z) => zTag(z).startsWith(monat)));
  const offen = Z.zeiten.filter((z) => z.ende && !z.abgerechnet);
  const offenEuro = offen.reduce((s, z) => s + zMin(z) / 60 * (zSatz(z) || 0), 0);
  const tage = [...Array(7)].map((_, i) => { const d = new Date(ws); d.setDate(d.getDate() + i); return d; });
  const proTag = tage.map((d) => summe(inWoche.filter((z) => zTag(z) === iso(d))));
  const max = Math.max(60 * 8, ...proTag);
  const z = Z.laeuft;
  const prj = zProjekte();

  el.innerHTML = `<div class="z-seite">
    <div class="karte z-uhr ${z ? "laeuft" : ""}">
      ${z ? `<div class="z-lauf"><div><div class="meta">Läuft seit ${zUhrzeit(z.beginn)} Uhr</div>
          <div class="z-gross" id="z-gross">${zStd(zMin(z))}</div><div><b>${esc(z.projekt || "Ohne Projekt")}</b>${z.beschreibung ? " · " + esc(z.beschreibung) : ""}</div></div>
          <div class="z-knoepfe"><button class="btn" id="z-lauf-bearb">Bearbeiten</button><button class="btn rund stop" id="z-stop" title="Stoppen (T)">${ICON.stop}</button></div></div>`
      : `<div class="z-start">
          <input id="z-was" placeholder="Woran arbeitest du gerade?" autocomplete="off">
          <input id="z-prj" list="z-prjliste" placeholder="Projekt / Kunde" autocomplete="off">
          <datalist id="z-prjliste">${prj.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
          <select id="z-bereich">${Object.entries(BEREICHE).map(([k, b]) => `<option value="${k}">${b.kurz}</option>`).join("")}</select>
          <button class="btn rund start" id="z-los" title="Starten (T)">${ICON.play}</button>
        </div>`}
    </div>
    <div class="kacheln">
      ${[["Heute", zStd(heuteMin)], [`Woche (KW ${kw(ws)})`, zStd(summe(inWoche))], ["Dieser Monat", zStd(monatMin)],
        ["Nicht abgerechnet", zStdDez(summe(offen)), offenEuro ? eurRund(offenEuro) : ""]].map(([t, w, u]) =>
        `<div class="kachel"><b>${w}</b><span>${t}${u ? ` · ${u}` : ""}</span></div>`).join("")}
    </div>
    <div class="karte z-woche">
      <div class="z-wkopf"><button class="btn klein" id="z-zurueck">‹</button>
        <b>KW ${kw(ws)} · ${de(ws).slice(0, 6)} – ${de(tage[6])}</b>
        <button class="btn klein" id="z-vor">›</button>${Z.woche ? `<button class="btn klein" id="z-heute">Diese Woche</button>` : ""}
        <span style="flex:1"></span><button class="btn klein" id="z-nach">＋ Nachtragen</button><button class="btn klein" id="z-csv">CSV</button></div>
      <div class="z-balken">${tage.map((d, i) => `<div class="z-tag ${iso(d) === iso(h) ? "heute" : ""}" data-tag="${iso(d)}" title="${de(d)}: ${zStd(proTag[i])} Std.">
        <div class="z-spur"><div class="z-fuell" style="height:${Math.round(100 * proTag[i] / max)}%"></div></div>
        <small>${zStd(proTag[i])}</small><span>${d.toLocaleDateString("de-DE", { weekday: "short" })}</span></div>`).join("")}</div>
      <div class="z-liste">${tage.slice().reverse().map((d) => {
        const l = inWoche.filter((x) => zTag(x) === iso(d)).sort((a, b) => String(b.beginn).localeCompare(a.beginn));
        if (!l.length) return "";
        return `<div class="z-gruppe"><div class="z-gkopf"><b>${d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</b><span>${zStd(summe(l))}</span></div>
          ${l.map((x) => `<div class="z-zeile ${x.ende ? "" : "laeuft"}" data-id="${esc(x.id)}">
            <span class="z-zeit">${zUhrzeit(x.beginn)}–${x.ende ? zUhrzeit(x.ende) : "läuft"}</span>
            <span class="z-text"><b>${esc(x.projekt || "Ohne Projekt")}</b>${x.beschreibung ? ` <span class="meta">${esc(x.beschreibung)}</span>` : ""}</span>
            ${x.abgerechnet ? `<span class="chip gruen">abgerechnet</span>` : ""}
            ${zSatz(x) === 0 ? `<span class="chip">ohne Berechnung</span>` : ""}
            <span class="z-dauer">${zStd(zMin(x))}</span>
            ${x.ende ? `<button class="btn klein z-weiter" title="Mit diesem Projekt neu starten">${ICON.play}</button>` : ""}</div>`).join("")}</div>`;
      }).join("") || `<div class="a-leer">Keine Einträge in dieser Woche. Starte oben die Uhr oder trage Zeiten nach.</div>`}</div>
    </div>
    ${zProjektTabelle()}
  </div>`;

  const los = $("#z-los");
  if (los) {
    const starten = () => zeitStarten({ beschreibung: $("#z-was").value.trim(), projekt: $("#z-prj").value.trim(), bereich: $("#z-bereich").value });
    los.onclick = starten;
    ["#z-was", "#z-prj"].forEach((s) => $(s).onkeydown = (e) => { if (e.key === "Enter") starten(); });
  }
  if ($("#z-stop")) $("#z-stop").onclick = () => zeitStoppen();
  if ($("#z-lauf-bearb")) $("#z-lauf-bearb").onclick = () => zeitDialog(z);
  $("#z-zurueck").onclick = () => { Z.woche--; zeiterfassung(el); };
  $("#z-vor").onclick = () => { Z.woche++; zeiterfassung(el); };
  if ($("#z-heute")) $("#z-heute").onclick = () => { Z.woche = 0; zeiterfassung(el); };
  $("#z-nach").onclick = () => zeitDialog({});
  $("#z-csv").onclick = () => zCsv(inWoche, `zeiten-kw${kw(ws)}.csv`);
  el.querySelectorAll(".z-tag").forEach((t) => t.onclick = () => zeitDialog({ tag: t.dataset.tag }));
  el.querySelectorAll(".z-zeile").forEach((r) => r.onclick = (e) => {
    const x = Z.zeiten.find((y) => y.id === r.dataset.id);
    if (e.target.closest(".z-weiter")) return zeitStarten({ projekt: x.projekt, beschreibung: x.beschreibung, bezug: x.bezug, bereich: x.bereich });
    zeitDialog(x);
  });
  el.querySelectorAll(".z-rechnung").forEach((b) => b.onclick = () => zRechnung(b.dataset.p));
}

function zProjektTabelle() {
  const offen = Z.zeiten.filter((z) => z.ende && !z.abgerechnet);
  const g = {};
  for (const z of offen) (g[z.projekt || ""] = g[z.projekt || ""] || []).push(z);
  const zeilen = Object.entries(g).sort((a, b) => b[1].length - a[1].length);
  if (!zeilen.length) return "";
  return `<div class="karte z-projekte"><h3>Noch nicht abgerechnet</h3>
    <table class="g-tab"><tr><th>Projekt</th><th class="z">Einträge</th><th class="z">Stunden</th><th class="z">Betrag</th><th></th></tr>
    ${zeilen.map(([p, l]) => {
      const min = l.reduce((s, z) => s + zMin(z), 0);
      const a = zAbrechnung(l);
      return `<tr><td>${esc(p || "Ohne Projekt")}</td><td class="z">${l.length}</td><td class="z">${zStdDez(min)}</td><td class="z">${a.betrag == null ? "–" : eur(a.betrag)}${a.frei ? `<div class="meta">${a.berechnet ? `davon ${zStdDez(a.frei)} ` : ""}ohne Berechnung</div>` : ""}</td>
        <td class="z"><button class="btn klein z-rechnung" data-p="${esc(p)}">Rechnung erstellen</button></td></tr>`;
    }).join("")}</table>
    <p class="hinweis">„Rechnung erstellen“ legt im Reiter Geld eine offene Einnahme an und markiert die Zeiten als abgerechnet.</p></div>`;
}

// ---------------------------------------------------------------------
//  Eintrag bearbeiten / nachtragen
// ---------------------------------------------------------------------
function zeitDialog(z) {
  const neu = !z.id;
  const b = z.beginn ? new Date(z.beginn) : null, e = z.ende ? new Date(z.ende) : null;
  const tag = z.tag || (b ? iso(b) : iso(heute()));
  const hm = (d) => d ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "";
  const prj = zProjekte();
  dialog(`<h2>${neu ? "Zeit nachtragen" : "Zeiteintrag"}</h2>
    <div class="reihe">
      <div class="feld"><label>Tag</label><input type="date" id="zd-tag" value="${tag}"></div>
      <div class="feld"><label>Von</label><input type="time" id="zd-von" value="${hm(b) || "09:00"}"></div>
      <div class="feld"><label>Bis</label><input type="time" id="zd-bis" value="${hm(e)}" ${z.id && !z.ende ? "disabled placeholder='läuft'" : ""}></div>
      <div class="feld"><label>oder Dauer (h:mm)</label><input id="zd-dauer" placeholder="z. B. 2:30" value="${z.ende ? zStd(z.minuten) : ""}"></div>
    </div>
    <div class="feld"><label>Projekt / Kunde</label><input id="zd-prj" list="zd-prjliste" value="${esc(z.projekt || "")}"><datalist id="zd-prjliste">${prj.map((p) => `<option value="${esc(p)}">`).join("")}</datalist></div>
    <div class="feld"><label>Was wurde gemacht?</label><input id="zd-was" value="${esc(z.beschreibung || "")}"></div>
    <div class="reihe">
      <div class="feld"><label>Bereich</label><select id="zd-bereich">${Object.entries(BEREICHE).map(([k, x]) => `<option value="${k}" ${k === (z.bereich || "planung") ? "selected" : ""}>${x.name}</option>`).join("")}</select></div>
      <div class="feld"><label>Stundensatz (€)</label><input id="zd-satz" inputmode="decimal" value="${zahlFeld(zSatz(z))}" placeholder="optional"><div class="meta">0 = ohne Berechnung</div></div>
      <div class="feld"><label>Abgerechnet</label><select id="zd-abg"><option value="">nein</option><option value="ja" ${z.abgerechnet ? "selected" : ""}>ja</option></select></div>
    </div>
    <div class="knoepfe"><button class="btn haupt" id="zd-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button>
      <span style="flex:1"></span>${neu ? "" : `<button class="btn" id="zd-weg" style="color:var(--rot)">Löschen</button>`}</div>`, (hg) => {
    $("#zd-ok", hg).onclick = async () => {
      const t = $("#zd-tag", hg).value, von = $("#zd-von", hg).value || "09:00", bis = $("#zd-bis", hg).value, dauer = $("#zd-dauer", hg).value.trim();
      const beginn = new Date(`${t}T${von}`);
      if (isNaN(beginn)) return toast("Bitte Tag und Uhrzeit angeben");
      const f = { beginn: beginn.toISOString(), projekt: $("#zd-prj", hg).value.trim(), beschreibung: $("#zd-was", hg).value.trim(),
        bereich: $("#zd-bereich", hg).value, stundensatz: alsEuro($("#zd-satz", hg).value) ?? "" };
      const abg = $("#zd-abg", hg).value;
      if (!abg) f.abgerechnet = ""; else if (!z.abgerechnet) f.abgerechnet = "ja";
      if (!(z.id && !z.ende)) {
        let min = dauerMin(dauer);
        if (bis) { const ende = new Date(`${t}T${bis}`); if (ende <= beginn) ende.setDate(ende.getDate() + 1); min = (ende - beginn) / 6e4; f.ende = ende.toISOString(); }
        else if (min) f.ende = new Date(beginn.getTime() + min * 6e4).toISOString();
        else return toast("Bitte „Bis“ oder eine Dauer angeben (z. B. 2:30)");
        f.minuten = Math.round(min);
      }
      const r = await speichere(neu ? "/zeiten" : "/zeit/" + encodeURIComponent(z.id), neu ? "POST" : "PUT", f);
      zErsetzen(r.zeit); hg.remove(); zNeu();
    };
    if ($("#zd-weg", hg)) $("#zd-weg", hg).onclick = async () => {
      if (!confirm("Diesen Zeiteintrag löschen?")) return;
      await speichere("/zeit/" + encodeURIComponent(z.id), "DELETE");
      Z.zeiten = Z.zeiten.filter((x) => x.id !== z.id); Z.laeuft = Z.zeiten.find((x) => !x.ende) || null;
      hg.remove(); zNeu();
    };
  });
}

const zahlFeld = (n) => (n == null ? "" : n.toLocaleString("de-DE", { useGrouping: false }));
// "2:30" → 150, "2,5" / "2.5h" → 150, "45m" → 45, "3" → 180
function dauerMin(t) {
  t = String(t || "").trim().toLowerCase();
  let m = t.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
  m = t.match(/^(\d+)\s*m(in)?$/); if (m) return +m[1];
  m = t.replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*h?$/); if (m) return Math.round(parseFloat(m[1]) * 60);
  return 0;
}

// ---------------------------------------------------------------------
//  Rechnung aus Stunden
// ---------------------------------------------------------------------
async function zRechnung(projekt) {
  // Frisch laden, damit keine Nummer vorgeschlagen wird, die gerade erst vergeben wurde
  const [, naechsteRe] = await Promise.all([geldLaden(), api("/vorgaenge/rechnungsnummer").then((r) => r.nummer).catch(() => "")]);
  const l = Z.zeiten.filter((z) => z.ende && !z.abgerechnet && (z.projekt || "") === projekt);
  const min = l.reduce((s, z) => s + zMin(z), 0);
  const bereich = l[0] && l[0].bereich || "planung";
  const a = zAbrechnung(l), alleFrei = !a.berechnet, minKostet = alleFrei ? min : a.berechnet;
  const vorschlag = (b) => zNummerVorschlag(G.buchungen, b, naechsteRe, heute().getFullYear());
  const betragFeld = (n) => n.toLocaleString("de-DE");
  const zeitraum = (() => { const t = l.map((z) => zTag(z)).sort(); return t.length ? `${de(datum(t[0]))}${t[0] !== t[t.length - 1] ? " – " + de(datum(t[t.length - 1])) : ""}` : ""; })();
  dialog(`<h2>Rechnung aus Stunden</h2>
    <p><b>${esc(projekt || "Ohne Projekt")}</b>: ${l.length} Einträge, ${zStdDez(min)} (${zeitraum})${a.frei ? `<br><span class="meta">${alleFrei ? "Alle Einträge haben den Stundensatz 0. Zum Berechnen einen Stundensatz eintragen." : `Davon ${zStdDez(a.frei)} ohne Berechnung (Stundensatz 0).`}</span>` : ""}</p>
    <div class="reihe">
      <div class="feld"><label>Stundensatz (€)</label><input id="zr-satz" inputmode="decimal" value="${zahlFeld(a.satz)}" placeholder="${!alleFrei && a.betrag != null && a.satz == null ? "verschieden" : ""}"></div>
      <div class="feld"><label>Betrag (€)</label><input id="zr-betrag" inputmode="decimal" value="${a.betrag ? betragFeld(a.betrag) : ""}"></div>
    </div>
    <div class="reihe">
      <div class="feld"><label>Rechnungsnummer</label><input id="zr-nr" value="${esc(vorschlag(bereich))}"></div>
      <div class="feld"><label>Kunde</label><input id="zr-kunde" value="${esc(projekt)}"></div>
      <div class="feld"><label>Bereich</label><select id="zr-bereich">${Object.entries(BEREICHE).map(([k, x]) => `<option value="${k}" ${k === bereich ? "selected" : ""}>${x.name}</option>`).join("")}</select></div>
    </div>
    <div class="feld"><label>Beschreibung</label><input id="zr-text" value="${esc(`${projekt || "Leistungen"}: ${zStdDez(minKostet).replace(" h", "")} Std.${zeitraum ? " (" + zeitraum + ")" : ""}`)}"></div>
    <label style="display:flex;gap:6px;align-items:center;margin:6px 0"><input type="checkbox" id="zr-satzmerken" ${zStandard() ? "" : "checked"}> Stundensatz als Standard merken</label>
    <div class="knoepfe"><button class="btn haupt" id="zr-ok">Rechnung anlegen</button><button class="btn" id="zu">Abbrechen</button></div>
    <p class="hinweis">Die Rechnung selbst (PDF) schreibst du wie bisher. Hier wird sie als offene Einnahme gebucht, damit du sie im Reiter Geld nachverfolgen kannst.</p>`, (hg) => {
    $("#zr-satz", hg).oninput = () => { const s = alsEuro($("#zr-satz", hg).value) || 0; $("#zr-betrag", hg).value = s ? betragFeld(zEuro(minKostet, s)) : ""; };
    // Anderer Bereich = andere Nummernreihe, solange die Nummer nicht von Hand geändert wurde
    let nrVorschlag = $("#zr-nr", hg).value;
    $("#zr-bereich", hg).onchange = () => { if ($("#zr-nr", hg).value !== nrVorschlag) return; $("#zr-nr", hg).value = nrVorschlag = vorschlag($("#zr-bereich", hg).value); };
    $("#zr-ok", hg).onclick = async () => {
      const betrag = alsEuro($("#zr-betrag", hg).value);
      if (!betrag) return toast("Bitte Stundensatz oder Betrag eingeben");
      const satz = alsEuro($("#zr-satz", hg).value) || 0;
      // Eine vorhandene Nummer würde die alte Buchung überschreiben: gestellte Rechnungen bleiben, wie sie sind
      const nummer = $("#zr-nr", hg).value.trim();
      await geldLaden();
      if (nummer && G.buchungen.some((b) => b.art === "einnahme" && b.nummer === nummer)) return toast(`Die Rechnungsnummer ${nummer} gibt es schon. Bitte eine andere eintragen.`, 5000);
      const r = await speichere("/buchungen", "POST", { buchungen: [{ art: "einnahme", bereich: $("#zr-bereich", hg).value, datum: iso(heute()),
        nummer, partner: $("#zr-kunde", hg).value.trim(), beschreibung: $("#zr-text", hg).value.trim(),
        kategorie: "Honorar", betrag, ust: 0, status: "offen" }] });
      const bid = r.ids && r.ids[0];
      for (const z of l) { const x = await speichere("/zeit/" + encodeURIComponent(z.id), "PUT", { abgerechnet: bid || "ja", stundensatz: (alleFrei || zSatz(z) !== 0) && satz ? satz : zSatz(z) ?? "" }); zErsetzen(x.zeit); }
      if ($("#zr-satzmerken", hg).checked && satz) { S.einst.stundensatz = String(satz); await speichere("/einstellungen", "PUT", { stundensatz: String(satz) }); }
      await geldLaden();
      hg.remove(); zNeu();
      toast(`Rechnung ${nummer} über ${eur(betrag)} angelegt (Reiter Geld).`, 5000);
    };
  });
}

function zCsv(liste, name) {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const z = liste.slice().sort((a, b) => String(a.beginn).localeCompare(b.beginn)).map((x) =>
    [de(new Date(x.beginn)), zUhrzeit(x.beginn), zUhrzeit(x.ende), zStd(zMin(x)), (zMin(x) / 60).toFixed(2).replace(".", ","), x.projekt, x.beschreibung,
      BEREICHE[x.bereich] ? BEREICHE[x.bereich].kurz : x.bereich, x.abgerechnet ? "ja" : "nein"].map(q).join(";"));
  download(name, "﻿" + ["Datum", "Von", "Bis", "Dauer", "Stunden", "Projekt", "Tätigkeit", "Bereich", "Abgerechnet"].join(";") + "\n" + z.join("\n"), "text/csv;charset=utf-8");
}
