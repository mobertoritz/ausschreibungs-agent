// =====================================================================
//  Auftragsmanager – Heizlast-Grundinfos beim neuen Kunden abfragen
//  Im Reiter „Kontakte“: Knopf „Heizlast-Anfrage: Grundinfos abfragen“ und Karte
//  „Was ist da, was fehlt“. Beim Anlegen eines Kontakts optional gleich mit.
//  Der Mail-Entwurf liegt im Reiter „Anfragen“ (dort prüfen und selbst senden).
//  Server-Teil: src/grundinfos.js
// =====================================================================
"use strict";

const GI = { cache: {} };   // mail → { zeit, abfragen }
const GI_SYM = { da: ["✅", "da"], fehlt: ["❌", "fehlt"], unklar: ["❔", "bitte ansehen"], unbekannt: ["🤷", "weiß der Kunde nicht, Annahme"] };

// Kunde aus einem Kontakt (Kartei) oder aus dem Formular
function giKunde(k) {
  return { name: k.name || k.firma || "", mail: (k.mails ? k.mails[0] : k.mail) || "", ort: k.ort || "", strasse: k.strasse || "" };
}

// Mail-Entwurf im Reiter „Anfragen“ öffnen
async function giEntwurfOeffnen(id) {
  if (typeof AN === "undefined") return;
  AN.liste = null; AN.aktuell = id; AN.filter = "Alle"; AN.seite = "Alle";
  if (typeof detailVerlauf === "function") detailVerlauf();
  geheZu("anfragen");
}

async function giStarten(kunde, knopf) {
  if (!kunde.mail) { toast("Bitte zuerst eine E-Mail-Adresse beim Kontakt eintragen.", 4000); return null; }
  if (knopf) { knopf.disabled = true; knopf.textContent = "Lege Mail-Entwurf an …"; }
  try {
    const r = await speichere("/grundinfos", "POST", kunde);
    delete GI.cache[kunde.mail.toLowerCase()];
    if (typeof HL !== "undefined") HL.liste = null;
    if (r.schon) {
      toast(r.status === "Entwurf bereit" ? "Für diesen Kunden liegt schon ein Entwurf bereit." : "Für diesen Kunden läuft schon eine Abfrage.", 4000);
      if (r.anfrage_id && r.status === "Entwurf bereit") giEntwurfOeffnen(r.anfrage_id);
      else if (S.reiter === "kontakte") koDetail();
      return r;
    }
    toast("Mail-Entwurf angelegt. Bitte prüfen und dann selbst senden.", 4500);
    giEntwurfOeffnen(r.anfrage_id);
    return r;
  } catch (e) {
    if (knopf) { knopf.disabled = false; knopf.textContent = "🔥 Heizlast-Anfrage: Grundinfos abfragen"; }
    return null;
  }
}

async function giLaden(mail, neu = false) {
  const m = String(mail || "").toLowerCase();
  if (!m) return [];
  const c = GI.cache[m];
  if (c && !neu && Date.now() - c.zeit < 30000) return c.abfragen;
  const r = await api("/grundinfos?mail=" + encodeURIComponent(m));
  GI.cache[m] = { zeit: Date.now(), abfragen: r.abfragen || [] };
  return GI.cache[m].abfragen;
}

const giDatum = (s) => s ? new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

// Die Karte „Heizlast-Grundinfos“ (Kontakt und Anfrage)
function giKarteHtml(s, imEntwurf = false) {
  const proz = s.pflicht_gesamt ? Math.round((s.pflicht_da / s.pflicht_gesamt) * 100) : 0;
  const kopf = {
    entwurf: ["gelb", "Mail noch nicht gesendet"],
    warten: ["blau", "wartet auf Antwort"],
    antwort: ["gelb", `${s.pflicht_da} von ${s.pflicht_gesamt} Angaben da`],
    vollstaendig: ["gruen", "alles da"],
  }[s.schritt] || ["", ""];
  let text = "";
  if (s.schritt === "entwurf" && imEntwurf) text = `<p>Unten steht die fertige Mail an <b>${esc(s.kunde_mail)}</b> mit allen Fragen zum Haus. Lies sie durch, ändere sie bei Bedarf und sende sie selbst („Freigeben und senden“ oder „Im Mailprogramm öffnen“).</p>`;
  else if (s.schritt === "entwurf") text = `<p>Die Mail an <b>${esc(s.kunde_mail)}</b> liegt als Entwurf im Reiter „Anfragen“. Prüfe sie und sende sie dort selbst.</p>`;
  else if (s.schritt === "warten") text = `<p>Gesendet am ${esc(giDatum(s.gesendet_am))}. Sobald der Kunde antwortet, erkennt der Auftragsmanager die Antwort beim nächsten Postfach-Abruf und zeigt hier, was da ist und was fehlt.</p>`;
  else text = `<p>${s.antworten.length} Antwort${s.antworten.length > 1 ? "en" : ""} vom Kunden${s.dateien.length ? `, ${s.dateien.length} Datei${s.dateien.length > 1 ? "en" : ""}` : ""}. ${s.vollstaendig ? "Alle Pflichtangaben sind da. Du kannst mit der Berechnung starten." : "Es fehlt noch: <b>" + s.fehlt.map(esc).join(", ") + "</b>."}</p>`;
  const zeilen = s.schritt === "antwort" || s.schritt === "vollstaendig"
    ? `<div class="gi-balken"><span style="width:${proz}%"></span></div>
       <div class="gi-liste">${s.punkte.map((p) => { const frei = !p.pflicht && p.status === "fehlt";
         const [sym, wort] = frei ? ["➖", "nicht geschickt"] : GI_SYM[p.status] || GI_SYM.fehlt;
         return `<div class="gi-punkt ${frei ? "frei" : p.status}" title="${esc(wort)}"><span class="gi-sym">${sym}</span><span><b>${esc(p.name)}</b>${p.pflicht ? "" : ` <span class="meta">(freiwillig)</span>`}${p.wert ? `<span class="meta"> · ${esc(p.wert)}</span>` : p.status === "fehlt" ? `<span class="meta"> · ${esc(wort)}</span>` : ""}</span></div>`; }).join("")}</div>`
    : "";
  const knoepfe = [
    s.schritt === "entwurf" ? `<button class="btn haupt" data-gi="oeffnen" data-id="${esc(s.entwurf_id || s.abfrage_id)}">✉️ Mail prüfen und senden</button>` : "",
    s.schritt === "warten" ? `<button class="btn" data-gi="oeffnen" data-id="${esc(s.abfrage_id)}">✉️ Gesendete Mail ansehen</button>` : "",
    s.schritt === "antwort" ? (s.entwurf_id
      ? `<button class="btn haupt" data-gi="oeffnen" data-id="${esc(s.entwurf_id)}">✉️ Nachfrage prüfen und senden</button>`
      : `<button class="btn haupt" data-gi="nachfragen">✉️ Fehlendes nachfragen</button>`) : "",
    s.schritt !== "entwurf" ? `<button class="btn" data-gi="antwort">✍ Antwort von Hand eintragen</button>` : "",
    `<button class="btn" data-gi="projekt">🔥 Heizlast-Projekt öffnen</button>`,
  ].join("");
  return `<div class="gi-karte" data-pid="${esc(s.projekt_id)}">
    <div class="gi-kopf"><b>🔥 Heizlast-Grundinfos</b> <span class="chip ${kopf[0]}">${esc(kopf[1])}</span></div>
    ${text}${zeilen}
    <div class="knoepfe">${knoepfe}</div></div>`;
}

function giBinden(box, s, nachher) {
  box.querySelectorAll("[data-gi]").forEach((b) => b.onclick = async () => {
    const was = b.dataset.gi;
    if (was === "oeffnen") return giEntwurfOeffnen(b.dataset.id);
    if (was === "projekt") return heizlastOeffnen(s.projekt_id);
    if (was === "antwort") return giAntwortDialog(s, nachher);
    if (was === "nachfragen") {
      b.disabled = true; b.textContent = "Lege Entwurf an …";
      try {
        const r = await speichere("/grundinfos/" + encodeURIComponent(s.projekt_id) + "/nachfragen", "POST", {});
        delete GI.cache[String(s.kunde_mail).toLowerCase()];
        toast("Nachfrage als Entwurf angelegt. Bitte prüfen und selbst senden.", 4000);
        giEntwurfOeffnen(r.anfrage_id);
      } catch (e) { b.disabled = false; b.textContent = "✉️ Fehlendes nachfragen"; }
    }
  });
}

// Kunde hat angerufen oder per WhatsApp geantwortet: Antwort von Hand eintragen
function giAntwortDialog(s, nachher) {
  dialog(`<h2>Antwort von Hand eintragen</h2>
    <p class="meta">${esc(s.kunde)} · ${esc(s.kunde_mail)}. Zum Beispiel, wenn der Kunde angerufen, per WhatsApp oder an eine andere Adresse geschrieben hat. Mails an das Postfach erkennt der Auftragsmanager von selbst.</p>
    <div class="feld"><label>Was hat der Kunde geschrieben oder gesagt?</label><textarea id="gi-text" rows="8" placeholder="z. B. 1. Hauptstraße 5, 42929 Wermelskirchen&#10;3. 1972&#10;4. 140 m²&#10;7. Fenster 2010 getauscht, Kunststoff, zweifach"></textarea></div>
    <div class="feld"><label>Dateien, die er geschickt hat (Namen, mit Komma getrennt, freiwillig)</label><input id="gi-dateien" placeholder="z. B. Grundriss EG.pdf, Grundriss OG.pdf"></div>
    <div class="knoepfe"><button class="btn haupt" id="gi-ok">Eintragen und prüfen</button><button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    setTimeout(() => $("#gi-text", hg).focus(), 30);
    $("#gi-ok", hg).onclick = async (e) => {
      const text = $("#gi-text", hg).value.trim(), dateien = $("#gi-dateien", hg).value.trim();
      if (!text && !dateien) return toast("Bitte die Antwort des Kunden eintragen.");
      e.target.disabled = true; e.target.textContent = "Prüfe …";
      try {
        const r = await speichere("/grundinfos/" + encodeURIComponent(s.projekt_id) + "/antwort", "POST", { text, anhaenge: dateien });
        delete GI.cache[String(s.kunde_mail).toLowerCase()];
        hg.remove();
        toast(r.stand.vollstaendig ? "Eingetragen: alle Pflichtangaben sind da." : `Eingetragen: ${r.stand.pflicht_da} von ${r.stand.pflicht_gesamt} Angaben da.`, 4000);
        if (typeof AN !== "undefined") AN.liste = null;
        nachher && nachher();
      } catch (err) { e.target.disabled = false; e.target.textContent = "Eintragen und prüfen"; }
    };
  });
}

// Karte(n) in einen Behälter zeichnen. Gibt true zurück, wenn es eine Abfrage gibt.
async function giZeichnen(box, mails, nurProjekt = "", imEntwurf = "") {
  box.innerHTML = `<div class="gi-karte"><span class="meta">Lade Heizlast-Grundinfos …</span></div>`;
  try {
    let l = [];
    for (const m of mails) l.push(...(await giLaden(m)));
    l = l.filter((s, i) => l.findIndex((x) => x.projekt_id === s.projekt_id) === i && (!nurProjekt || s.projekt_id === nurProjekt));
    if (!l.length) { box.innerHTML = ""; return false; }
    box.innerHTML = l.map((s) => giKarteHtml(s, !!imEntwurf && s.entwurf_id === imEntwurf)).join("");
    const neu = async () => { for (const m of mails) delete GI.cache[String(m).toLowerCase()]; await giZeichnen(box, mails, nurProjekt, imEntwurf); };
    box.querySelectorAll(".gi-karte").forEach((k) => giBinden(k, l.find((s) => s.projekt_id === k.dataset.pid), neu));
    return true;
  } catch (e) {
    box.innerHTML = `<div class="gi-karte"><span class="meta">⚠ Heizlast-Grundinfos konnten nicht geladen werden (${esc(e.message)}).</span> <button class="btn klein" data-gi-neu>Nochmal</button></div>`;
    box.querySelector("[data-gi-neu]").onclick = () => giZeichnen(box, mails, nurProjekt, imEntwurf);
    return false;
  }
}

// Kontakte: Knopf und Karte in die Akte einhängen
(function () {
  if (typeof koDetail !== "function") return;
  const alt = koDetail;
  koDetail = function () {
    alt();
    const el = $("#ko-detail");
    const k = KO.liste.find((x) => x.id === KO.aktuell);
    if (!el || !k) return;
    const reihe = el.querySelector(".knoepfe");
    if (reihe) {
      const b = document.createElement("button");
      b.className = "btn"; b.id = "gi-start"; b.textContent = "🔥 Heizlast-Anfrage: Grundinfos abfragen";
      b.title = k.mails.length ? "Mail mit allen Fragen zum Haus als Entwurf anlegen (du prüfst und sendest selbst)" : "Erst eine E-Mail-Adresse eintragen";
      b.onclick = () => {
        if (!k.mails.length) { toast("Bitte zuerst eine E-Mail-Adresse eintragen.", 3500); return koBearbeiten(k); }
        giStarten(giKunde(k), b);
      };
      reihe.insertBefore(b, reihe.children[k.tel ? 1 : 0] || null);
    }
    if (!k.mails.length) return;
    const box = document.createElement("div");
    box.id = "gi-box";
    (el.querySelector(".ko-naechst") || reihe).after(box);
    const id = KO.aktuell;
    giZeichnen(box, k.mails).then((da) => {
      if (KO.aktuell !== id) return;
      const b = $("#gi-start");
      if (da && b) b.remove();   // läuft schon: Karte hat die Knöpfe
    });
  };
})();

// Neuer Kontakt: Häkchen „gleich Grundinfos abfragen“ (kontakte.js ruft koNachSpeichern nach dem Speichern auf)
(function () {
  if (typeof koBearbeiten !== "function") return;
  const alt = koBearbeiten;
  koBearbeiten = function (k, vorschlag) {
    const hg = alt(k, vorschlag);
    if (k || !hg) return hg;
    const reihe = $(".knoepfe", hg);
    const l = document.createElement("label");
    l.className = "gi-haken";
    l.innerHTML = `<input type="checkbox" id="kb-gi"> Neuer Heizlast-Kunde: gleich eine Mail mit allen Fragen zum Haus vorbereiten (Baujahr, Wohnfläche, Pläne, Fenster, Dämmung, Heizung …)`;
    reihe.before(l);
    return hg;
  };
})();

async function koNachSpeichern(neu, hg) {
  const h = $("#kb-gi", hg);
  if (!h || !h.checked) return false;
  if (!neu.mail) {
    // Kontakt ist gespeichert, aber ohne Adresse geht keine Mail: Akte öffnen und Bescheid geben
    hg.remove();
    await koLaden();
    const z = KO.liste.find((x) => x.eigen && x.eigen.id === neu.id);
    KO.aktuell = z ? z.id : null; KO.suche = ""; KO.filter = "Alle";
    kontakte($("#inhalt"));
    toast("Kontakt gespeichert. Für die Heizlast-Mail fehlt noch die E-Mail-Adresse (✎ Bearbeiten).", 5000);
    return true;
  }
  hg.remove();
  await giStarten({ name: neu.name || neu.firma, mail: neu.mail, ort: neu.ort, strasse: neu.strasse });
  return true;
}

// Anfragen: Bei Antworten und Entwürfen zu einer Grundinfo-Abfrage die Karte zeigen
(function () {
  if (typeof anDetail !== "function") return;
  const alt = anDetail;
  anDetail = function () {
    alt();
    const a = AN.aktuell && anEintrag(AN.aktuell);
    const el = $("#an-detail");
    if (!a || !el || !a.projekt_id || !a.von_mail) return;
    const box = document.createElement("div");
    const ampel = el.querySelector(".an-ampel");
    if (!ampel) return;
    ampel.after(box);
    if (a.pruefung && a.pruefung.grundinfos) {
      // Deine eigene Mail an den Kunden: KI-Ampel, Angebot und Unterlagen-Raster passen hier nicht, die Karte zeigt den Stand
      ampel.remove();
      const ang = $("#an-angebot", el); if (ang) ang.closest(".knoepfe").remove();
      const r = el.querySelector(".an-raster"); if (r) r.remove();
    }
    giZeichnen(box, [a.von_mail], a.projekt_id, a.status === "Entwurf bereit" ? a.id : "").then(() => box.querySelectorAll(`[data-gi="oeffnen"]`).forEach((b) => { if (b.dataset.id === a.id) b.remove(); }));
  };
})();
