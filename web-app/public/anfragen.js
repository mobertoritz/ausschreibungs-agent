// =====================================================================
//  Auftragsmanager – Reiter "Anfragen"
//  Mails aus den Postfächern info@heizlast-profi.de und info@bimundcad.de mit KI-Vorprüfung:
//  passt die Anfrage? welche Unterlagen fehlen? grobe Heizlast-Schätzung
//  und ein Antwortentwurf. Gesendet wird nur nach "Freigeben und senden".
//  Server-Teil: src/anfragen.js
// =====================================================================
"use strict";

const AN = { liste: null, regeln: null, standard: null, postfach: {}, postfaecher: [], regelnJe: {}, standardJe: {}, aktuell: null, filter: "Offen", pf: "alle" };
const anPf = (k) => AN.postfaecher.find((p) => p.k === (k || "heizlast")) || { k: "heizlast", name: "heizlast-profi.de", eingerichtet: !!AN.postfach.eingerichtet, adresse: AN.postfach.adresse, fach: "heizlast", titel: "Heizlast" };
const AN_PF_FARBE = { heizlast: "", bim: "lila" };
const AN_OFFEN = new Set(["Neu", "Entwurf bereit"]);
const AN_FILTER = {
  "Offen": (a) => AN_OFFEN.has(a.status),
  "Passt nicht": (a) => a.status === "Passt nicht",
  "Gesendet": (a) => a.status === "Gesendet",
  "Erledigt": (a) => a.status === "Erledigt",
  "Aussortiert": (a) => a.status === "Aussortiert",
  "Alle": () => true,
};
const AMPEL = { ja: ["gruen", "passt"], unklar: ["blau", "prüfen"], nein: ["rot", "passt nicht"] };

async function anfragenLaden() {
  try {
    const r = await api("/anfragen");
    AN.liste = r.anfragen || []; AN.regeln = r.regeln; AN.standard = r.standard; AN.postfach = r.postfach || {};
    AN.postfaecher = r.postfaecher || []; AN.regelnJe = r.regeln_je || { heizlast: r.regeln }; AN.standardJe = r.standard_je || { heizlast: r.standard };
  } catch (e) { AN.liste = AN.liste || []; }
}
const anOffenZahl = () => (AN.liste || []).filter((a) => AN_OFFEN.has(a.status)).length;
const anEintrag = (id) => (AN.liste || []).find((a) => a.id === id);
const anDatum = (s) => s ? new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

async function anfragen(el) {
  if (!AN.liste) { el.innerHTML = `<p class="laden">Lade Anfragen …</p>`; await anfragenLaden(); }
  const p = AN.postfach;
  const imPf = (a) => AN.pf === "alle" || (a.postfach || "heizlast") === AN.pf;
  const liste = AN.liste.filter(imPf).filter(AN_FILTER[AN.filter] || (() => true));
  const zahl = (f) => AN.liste.filter(imPf).filter(AN_FILTER[f]).length;
  const pfs = AN.postfaecher.length ? AN.postfaecher : [anPf("heizlast")];
  const einer = pfs.some((x) => x.eingerichtet);
  const pfZeile = (x) => x.eingerichtet
    ? `<div>📬 <b>${esc(x.adresse)}</b> · zuletzt geprüft ${esc(x.letzter_abruf || "noch nie")}${x.fehler ? `<div class="an-fehler">⚠ ${esc(x.fehler)}</div>` : ""}</div>`
    : `<div><b>${esc(x.name)}: Postfach noch nicht verbunden.</b> <span class="meta">Anleitung unter „Einrichten“.</span></div>`;
  el.innerHTML = `
    <div class="an-kopf karte">
      <div class="an-status">${pfs.map(pfZeile).join("")}
        ${p.ki ? "" : `<div class="an-fehler">⚠ KI (Workers AI) ist nicht verbunden, Entwürfe kommen nur aus den Regeln.</div>`}</div>
      <div class="knoepfe">
        ${einer ? `<button class="btn haupt" id="an-holen">Postfach jetzt prüfen</button>` : ""}
        ${pfs.some((x) => !x.eingerichtet) ? `<button class="btn ${einer ? "" : "haupt"}" id="an-einrichten">Einrichten</button>` : ""}
        <button class="btn" id="an-neu">＋ Anfrage einfügen</button>
        <button class="btn" id="an-regeln">Regeln für Antworten</button>
      </div>
      ${pfs.length > 1 ? `<div class="an-filter an-pf">${[["alle", "Beide Postfächer"], ...pfs.map((x) => [x.k, x.name])].map(([k, n]) =>
        `<button class="btn klein ${k === AN.pf ? "an" : ""}" data-pf="${k}">${esc(n)}</button>`).join("")}</div>` : ""}
      <div class="an-filter">${Object.keys(AN_FILTER).map((f) =>
        `<button class="btn klein ${f === AN.filter ? "an" : ""}" data-f="${f}">${f} <span class="meta">${zahl(f)}</span></button>`).join("")}</div>
    </div>
    <div class="zwei"><div class="liste" id="an-liste"></div><div class="detail karte ${AN.aktuell ? "" : "leer"}" id="an-detail"></div></div>`;
  $("#an-liste").innerHTML = liste.map(anKarte).join("") ||
    `<div class="a-leer">${AN.filter === "Offen" ? "Keine offenen Anfragen. Neue Mails werden alle 10 Minuten geholt." : "Nichts in dieser Ansicht."}</div>`;
  $("#an-liste").onclick = (e) => {
    const k = e.target.closest(".eintrag");
    if (k) { AN.aktuell = k.dataset.id; detailVerlauf(); anDetail(); anMarkiere(); }
  };
  el.querySelectorAll(".an-filter button[data-f]").forEach((b) => b.onclick = () => { AN.filter = b.dataset.f; anfragen(el); });
  el.querySelectorAll(".an-filter button[data-pf]").forEach((b) => b.onclick = () => { AN.pf = b.dataset.pf; anfragen(el); });
  const h = $("#an-holen"); if (h) h.onclick = anHolen;
  const ei = $("#an-einrichten"); if (ei) ei.onclick = anEinrichtenHilfe;
  $("#an-neu").onclick = anNeuDialog;
  $("#an-regeln").onclick = anRegelnDialog;
  anDetail();
}
function anMarkiere() { document.querySelectorAll("#an-liste .eintrag").forEach((x) => x.classList.toggle("an", x.dataset.id === AN.aktuell)); }

function anKarte(a) {
  const pr = a.pruefung || {};
  const amp = AMPEL[pr.passt];
  const fehlt = (pr.fehlt || []).length;
  const pf = anPf(a.postfach);
  const chips = [
    AN.postfaecher.length > 1 ? `<span class="chip ${AN_PF_FARBE[pf.k] || ""}">${esc(pf.name)}</span>` : "",
    amp && a.status !== "Aussortiert" ? `<span class="chip ${amp[0]}">${amp[1]}</span>` : "",
    `<span class="chip ${a.status === "Gesendet" ? "gruen" : a.status === "Entwurf bereit" ? "blau" : ""}">${esc(a.status)}</span>`,
    pr.art === "nachtrag" ? `<span class="chip lila">Nachtrag</span>` : "",
    fehlt ? `<span class="chip rot">${fehlt} Unterlage${fehlt > 1 ? "n" : ""} fehlt</span>` : "",
    a.anhaenge.length ? `<span class="chip">📎 ${a.anhaenge.length}</span>` : "",
    a.freigabe_code && a.status !== "Gesendet" ? `<span class="chip blau">✉ zur Freigabe gemailt</span>` : "",
    a.fehler ? `<span class="chip rot" title="${esc(a.fehler)}">⚠</span>` : "",
  ].join("");
  return `<div class="eintrag ${AN_OFFEN.has(a.status) ? "neu" : ""} ${a.id === AN.aktuell ? "an" : ""}" data-id="${esc(a.id)}">
    <div class="t">${esc(a.von_name || a.von_mail || "Unbekannt")}</div>
    <div class="meta">${esc(a.betreff || "(ohne Betreff)")} · ${anDatum(a.eingang)}</div>
    ${pr.zusammenfassung ? `<div class="meta an-kurz">${esc(pr.zusammenfassung)}</div>` : ""}
    <div class="chips">${chips}</div></div>`;
}

function anDetail() {
  const el = $("#an-detail");
  if (!el) return;
  const a = AN.aktuell && anEintrag(AN.aktuell);
  if (!a) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links eine Anfrage wählen.</p>`; return; }
  el.classList.remove("leer");
  const pr = a.pruefung || {};
  const ang = pr.angaben || {};
  const amp = AMPEL[pr.passt];
  const zeile = (k, v) => v || v === 0 ? `<tr><td>${k}</td><td>${esc(v)}</td></tr>` : "";
  const sym = { vorhanden: "✅", fehlt: "❌", unklar: "❔" };
  const gesendet = a.status === "Gesendet";
  const pf = anPf(a.postfach);
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <h2>${esc(a.von_name || a.von_mail)}</h2>
    <div class="meta">${esc(a.von_mail)} · ${anDatum(a.eingang)} · ${a.quelle === "mail" ? "per Mail an " + esc(pf.adresse || pf.name) : "von Hand eingefügt (" + esc(pf.name) + ")"}</div>
    <div class="meta"><b>${esc(a.betreff || "(ohne Betreff)")}</b></div>

    <div class="an-block an-ampel ${amp ? amp[0] : ""}">
      <b>${amp ? (pr.passt === "ja" ? "✔ Passt" : pr.passt === "nein" ? "✖ Passt nicht" : "? Bitte selbst prüfen") : "Noch nicht geprüft"}</b>
      ${pr.grund ? ` – ${esc(pr.grund)}` : ""}
      ${pr.zusammenfassung ? `<div>${esc(pr.zusammenfassung)}</div>` : ""}
      ${a.fehler ? `<div class="an-fehler">⚠ ${esc(a.fehler)}</div>` : ""}
    </div>

    <div class="an-raster">
      <div class="an-block"><h3>Angaben</h3><table class="g-tab">
        ${zeile("Gebäude", ang.gebaeudetyp)}${zeile("Baujahr", ang.baujahr)}${zeile("Wohnfläche", ang.flaeche_m2 ? ang.flaeche_m2 + " m²" : "")}
        ${zeile("Geschosse", ang.geschosse)}${zeile("Dämmung", ang.daemmung)}${zeile("Ort", [ang.plz, ang.ort].filter(Boolean).join(" "))}${zeile("Anlass", ang.anlass)}
      </table></div>
      <div class="an-block"><h3>Unterlagen</h3>
        ${(pr.unterlagen || []).map((u) => `<div class="an-unterlage">${sym[u.status] || "❔"} ${esc(u.name)}</div>`).join("") || `<p class="meta">Noch nicht geprüft.</p>`}
        ${a.anhaenge.length ? `<div class="meta" style="margin-top:6px">📎 ${a.anhaenge.map(esc).join(", ")}</div>` : `<div class="meta" style="margin-top:6px">Keine Anhänge</div>`}
        ${(pr.rueckfragen || []).length ? `<h3>Rückfragen</h3>${pr.rueckfragen.map((r) => `<div class="an-unterlage">• ${esc(r)}</div>`).join("")}` : ""}
      </div>
    </div>

    <div class="an-block">
      <h3>Antwort ${gesendet ? `<span class="chip gruen">gesendet ${anDatum(a.gesendet_am)}</span>` : "(Entwurf, wird erst nach Freigabe gesendet)"}</h3>
      <div class="feld"><label>An</label><input id="an-an" value="${esc(a.von_mail)}"></div>
      <div class="feld"><label>Betreff</label><input id="an-betreff" value="${esc(a.entwurf_betreff || "Re: " + (a.betreff || ""))}"></div>
      <div class="feld"><label>Text</label><textarea id="an-text" rows="14">${esc(a.entwurf_text || "")}</textarea></div>
      <div class="knoepfe">
        <button class="btn haupt" id="an-senden" ${pf.eingerichtet ? "" : "disabled title=\"Erst das Postfach verbinden\""}>${gesendet ? "Nochmal senden" : "Freigeben und senden"}</button>
        <button class="btn" id="an-mailprog" title="Entwurf in Thunderbird öffnen und dort selbst senden">Im Mailprogramm öffnen</button>
        <button class="btn" id="an-speichern">Entwurf speichern</button>
        ${AN.postfach.freigabe_an && !gesendet ? `<button class="btn" id="an-freigabe" title="Entwurf an ${esc(AN.postfach.freigabe_an)} mailen, Antwort mit SENDEN schickt ihn ab">Zur Freigabe mailen</button>` : ""}
        <button class="btn" id="an-pruefen" title="KI prüft die Anfrage mit den aktuellen Regeln neu">Neu prüfen</button>
      </div>
    </div>

    <div class="knoepfe">
      <button class="btn" id="an-auftrag">Als Auftrag übernehmen</button>
      ${a.status === "Erledigt" || a.status === "Aussortiert" || a.status === "Passt nicht"
        ? `<button class="btn" id="an-oeffnen">Wieder öffnen</button>`
        : `<button class="btn" id="an-erledigt">Erledigt</button><button class="btn" id="an-aussortieren">Aussortieren</button>`}
      <button class="btn" id="an-loeschen">Löschen</button>
    </div>
    <div class="feld"><label>Notiz</label><textarea id="an-notiz" rows="2">${esc(a.notiz || "")}</textarea></div>

    <details class="an-block"><summary>Original-Mail anzeigen</summary><pre class="an-original">${esc(a.text || "")}</pre></details>
    <details class="an-block"><summary>Verlauf</summary>${(a.verlauf || []).slice().reverse().map(([z, t]) => `<div class="meta">${esc(z)} – ${esc(t)}</div>`).join("")}</details>`;

  const wert = () => ({ an: $("#an-an").value.trim(), betreff: $("#an-betreff").value, text: $("#an-text").value });
  const zu = $("#zurueck"); if (zu) zu.onclick = () => history.back();
  const neuLaden = async () => { await anfragenLaden(); anfragen($("#inhalt")); };
  const setze = async (status, eintrag) => {
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { status, verlauf_eintrag: eintrag || "Status: " + status });
    await neuLaden();
  };
  $("#an-speichern").onclick = async () => {
    const w = wert();
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    Object.assign(a, { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    toast("Entwurf gespeichert");
  };
  const fg = $("#an-freigabe");
  if (fg) fg.onclick = async () => {
    const w = wert();
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { entwurf_betreff: w.betreff, entwurf_text: w.text, von_mail: w.an });
    fg.disabled = true; fg.textContent = "Sende …";
    try {
      const r = await speichere("/anfrage/" + encodeURIComponent(a.id) + "/freigabe", "POST", {});
      toast(r.ok ? `Entwurf an ${AN.postfach.freigabe_an} gemailt. Antworte dort mit SENDEN.` : "Nicht gemailt: " + (r.grund || ""), 5000);
    } finally { await neuLaden(); }
  };
  $("#an-notiz").onchange = (e) => speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { notiz: e.target.value }).then(() => { a.notiz = e.target.value; });
  $("#an-pruefen").onclick = async (e) => {
    if (a.entwurf_text && !confirm("Neu prüfen ersetzt den jetzigen Entwurf. Weiter?")) return;
    e.target.disabled = true; e.target.textContent = "Prüfe …";
    try { await speichere("/anfrage/" + encodeURIComponent(a.id) + "/pruefen", "POST", {}); toast("Neu geprüft"); }
    finally { await neuLaden(); }
  };
  $("#an-mailprog").onclick = () => {
    const w = wert();
    mailto(w.an, w.betreff, w.text);
    setTimeout(() => {
      if (confirm("Hast du die Mail im Mailprogramm abgeschickt? Dann markiere ich die Anfrage als „Gesendet“.")) setze("Gesendet", "Im Mailprogramm gesendet");
    }, 800);
  };
  $("#an-senden").onclick = () => {
    const w = wert();
    if (!w.text.trim()) return toast("Der Text ist leer.");
    dialog(`<h2>Antwort jetzt senden?</h2>
      <p>Von <b>${esc(pf.adresse)}</b> an <b>${esc(w.an)}</b></p>
      <p class="meta">Betreff: ${esc(w.betreff)}</p>
      <pre class="an-original" style="max-height:40vh">${esc(w.text)}</pre>
      <div class="knoepfe"><button class="btn haupt" id="an-ja">Ja, senden</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
      $("#an-ja", hg).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = "Sende …";
        try {
          const r = await speichere("/anfrage/" + encodeURIComponent(a.id) + "/senden", "POST", { ...w, nochmal: gesendet });
          hg.remove();
          toast(r.kopie ? `Gesendet. Kopie liegt in „${r.kopie}“.` : "Gesendet.", 4000);
          await neuLaden();
        } catch (err) { e.target.disabled = false; e.target.textContent = "Ja, senden"; }
      };
    });
  };
  $("#an-auftrag").onclick = async () => {
    const r = await speichere("/eigen", "POST", {
      titel: `${pf.titel || "Anfrage"}: ${a.von_name || a.von_mail}${ang.ort ? " (" + ang.ort + ")" : ""}`,
      auftraggeber: a.von_name || a.von_mail, ort: [ang.plz, ang.ort].filter(Boolean).join(" "), frist: "", link: "",
      beschreibung: [pr.zusammenfassung, ang.baujahr ? "Baujahr " + ang.baujahr : "", ang.flaeche_m2 ? ang.flaeche_m2 + " m²" : "",
        "Mail: " + a.von_mail].filter(Boolean).join(" · "),
      fachgebiet: pf.fach || "heizlast",
    });
    await speichere("/anfrage/" + encodeURIComponent(a.id), "PUT", { verlauf_eintrag: "Als Auftrag übernommen" });
    await laden();
    toast("Als Auftrag angelegt");
    if (r && r.id && window.zeigeTreffer && confirm("Zum neuen Auftrag wechseln?")) zeigeTreffer(r.id);
  };
  const o = $("#an-oeffnen"); if (o) o.onclick = () => setze("Entwurf bereit", "Wieder geöffnet");
  const er = $("#an-erledigt"); if (er) er.onclick = () => setze("Erledigt");
  const au = $("#an-aussortieren"); if (au) au.onclick = () => setze("Aussortiert");
  $("#an-loeschen").onclick = async () => {
    if (!confirm("Anfrage aus der App löschen? (Im Postfach bleibt die Mail.)")) return;
    await speichere("/anfrage/" + encodeURIComponent(a.id), "DELETE");
    AN.aktuell = null; await neuLaden();
  };
}

async function anHolen(e) {
  const b = e && e.target; if (b) { b.disabled = true; b.textContent = "Prüfe Postfach …"; }
  try {
    const r = await api("/anfragen/abholen", "POST", {});
    toast(r.ok ? (r.neu ? `${r.neu} neue Mail${r.neu > 1 ? "s" : ""} geholt` : "Keine neuen Mails") + (r.fehler ? " · Fehler: " + r.fehler : "") : "Fehler: " + r.fehler, 5000);
  } catch (err) { toast("Fehler: " + err.message, 5000); }
  await anfragenLaden(); anfragen($("#inhalt"));
}

function anNeuDialog() {
  dialog(`<h2>Anfrage von Hand einfügen</h2>
    <p class="meta">Zum Beispiel aus WhatsApp, einem Telefonat oder einer Mail an eine andere Adresse. Die KI prüft sie wie eine Mail.</p>
    <div class="reihe"><div class="feld"><label>Name</label><input id="n-name"></div><div class="feld"><label>E-Mail</label><input id="n-mail" type="email"></div></div>
    ${AN.postfaecher.length > 1 ? `<div class="feld"><label>Gehört zu</label><select id="n-pf">${AN.postfaecher.map((x) =>
      `<option value="${x.k}" ${x.k === (AN.pf === "alle" ? "heizlast" : AN.pf) ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` : ""}
    <div class="feld"><label>Betreff</label><input id="n-betreff" value="${AN.pf === "bim" ? "Projektanfrage" : "Anfrage Heizlastberechnung"}"></div>
    <div class="feld"><label>Text der Anfrage</label><textarea id="n-text" rows="8"></textarea></div>
    <div class="feld"><label>Vorhandene Unterlagen (Dateinamen, durch Komma getrennt)</label><input id="n-anh" placeholder="z. B. Grundriss EG.pdf, Schnitt.pdf"></div>
    <div class="knoepfe"><button class="btn haupt" id="n-ok">Prüfen lassen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    $("#n-ok", hg).onclick = async (e) => {
      if (!$("#n-text", hg).value.trim()) return toast("Bitte den Text einfügen.");
      e.target.disabled = true; e.target.textContent = "KI prüft …";
      try {
        const r = await speichere("/anfragen", "POST", {
          postfach: ($("#n-pf", hg) || {}).value || "heizlast", von_name: $("#n-name", hg).value, von_mail: $("#n-mail", hg).value, betreff: $("#n-betreff", hg).value,
          text: $("#n-text", hg).value, anhaenge: $("#n-anh", hg).value.split(",").map((s) => s.trim()).filter(Boolean),
        });
        hg.remove(); AN.aktuell = r.id; AN.filter = "Alle";
        await anfragenLaden(); anfragen($("#inhalt"));
      } catch (err) { e.target.disabled = false; e.target.textContent = "Prüfen lassen"; }
    };
  });
}

// Regeln: jede Liste eine Zeile pro Punkt. Mo kann hier alles ergänzen.
const AN_REGEL_FELDER = [
  ["pflicht", "Pflicht-Unterlagen (ohne sie kann ich nicht anfangen)", "liste"],
  ["wuensch", "Wünschenswerte Unterlagen", "liste"],
  ["ausschluss", "Ausschluss: dann passt die Anfrage nicht", "liste"],
  ["rueckfrage", "Erst mich fragen, wenn …", "liste"],
  ["hinweise", "Fakten für die Antwort (Preise, Lieferzeit, Ablauf)", "liste"],
  ["leistung", "Was ich anbiete (ein Satz)", "text"],
  ["ton", "Ton und Länge der Antwort", "text"],
  ["signatur", "Signatur unter jeder Antwort", "text"],
  ["ki_max_tag", "Höchstens so viele KI-Prüfungen pro Tag (kostenloser Rahmen)", "zahl"],
];
async function anRegelnDialog(k) {
  if (!AN.regeln) await anfragenLaden();
  k = k || (AN.pf !== "alle" ? AN.pf : "heizlast");
  const pf = anPf(k);
  const r = AN.regelnJe[k] || AN.regeln || {};
  const feld = ([k, t, art]) => `<div class="feld"><label>${esc(t)}</label>${art === "liste"
    ? `<textarea data-k="${k}" data-art="liste" rows="${Math.min(8, Math.max(3, (r[k] || []).length + 1))}">${esc((r[k] || []).join("\n"))}</textarea>`
    : art === "zahl" ? `<input data-k="${k}" data-art="zahl" type="number" min="0" value="${esc(r[k])}">`
    : `<textarea data-k="${k}" data-art="text" rows="${k === "signatur" ? 3 : 2}">${esc(r[k] || "")}</textarea>`}</div>`;
  dialog(`<h2>Regeln für Anfragen und Antworten</h2>
    ${AN.postfaecher.length > 1 ? `<div class="an-filter">${AN.postfaecher.map((x) =>
      `<button class="btn klein ${x.k === k ? "an" : ""}" data-rk="${x.k}">${esc(x.name)}</button>`).join("")}</div>` : ""}
    <p class="meta">Regeln für <b>${esc(pf.name)}</b>. Pro Zeile ein Punkt. Die KI hält sich bei jeder neuen Anfrage an diese Regeln. Ältere Anfragen prüfst du mit „Neu prüfen“ nach.</p>
    <div class="feld"><label>Entwürfe zur Freigabe mailen an (leer = nur in der App freigeben)</label><input id="r-freigabe" type="email" value="${esc(AN.postfach.freigabe_an || "")}"></div>
    <div class="feld"><label>Absendername in der Mail (z. B. „${k === "bim" ? "BIM und CAD · Moritz Eisbach" : "Heizlast-Profi · Moritz …"}“)</label><input id="r-absender" value="${esc((pf.absender_name ?? AN.postfach.absender_name) || "")}"></div>
    ${AN_REGEL_FELDER.map(feld).join("")}
    <div class="knoepfe"><button class="btn haupt" id="r-ok">Speichern</button><button class="btn" id="r-standard">Auf Standard zurücksetzen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    hg.querySelectorAll("[data-rk]").forEach((b) => b.onclick = () => { hg.remove(); anRegelnDialog(b.dataset.rk); });
    $("#r-ok", hg).onclick = async () => {
      const neu = {};
      hg.querySelectorAll("[data-k]").forEach((f) => {
        neu[f.dataset.k] = f.dataset.art === "liste" ? f.value.split("\n").map((s) => s.trim()).filter(Boolean)
          : f.dataset.art === "zahl" ? Number(f.value) || 0 : f.value.trim();
      });
      await speichere("/anfragen/regeln", "PUT", { postfach: k, regeln: neu, absender_name: $("#r-absender", hg).value.trim(), freigabe_an: $("#r-freigabe", hg).value.trim() });
      hg.remove(); toast("Regeln gespeichert"); await anfragenLaden();
    };
    $("#r-standard", hg).onclick = async () => {
      if (!confirm("Alle Regeln auf den Standard zurücksetzen? Deine Ergänzungen gehen verloren.")) return;
      await speichere("/anfragen/regeln", "PUT", { postfach: k, regeln: {} });
      hg.remove(); await anfragenLaden(); anRegelnDialog(k);
    };
  });
}

function anEinrichtenHilfe() {
  const offen = AN.postfaecher.find((x) => !x.eingerichtet) || { k: "heizlast", secret: "POST" };
  const s = offen.secret || "POST";
  const adr = offen.k === "bim" ? "info@bimundcad.de" : "info@heizlast-profi.de";
  dialog(`<h2>Postfach ${esc(adr)} verbinden (einmalig, ca. 5 Minuten)</h2>
    <ol>
      <li>Im Cloudflare-Dashboard <b>Workers &amp; Pages → auftragsmanager → Settings → Variables and Secrets</b> öffnen.</li>
      <li><b>Add</b> → Typ <b>Secret</b>, Name <code>${s}_BENUTZER</code>, Wert: <code>${adr}</code>.</li>
      <li>Nochmal <b>Add</b> → Typ <b>Secret</b>, Name <code>${s}_PASSWORT</code>, Wert: das Passwort dieses Postfachs (aus Bitwarden). <b>Deploy</b> klicken.</li>
      <li>Hier auf „Postfach jetzt prüfen“ tippen. Danach holt die App alle 10 Minuten selbst neue Mails.</li>
    </ol>
    <p class="meta">Die App liest nur. Mails bleiben im Postfach und ungelesen. Gesendet wird nur, wenn du bei einer Anfrage „Freigeben und senden“ drückst.
    Das Passwort nie in einen Chat schreiben.</p>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
}
