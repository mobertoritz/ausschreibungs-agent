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
  else {
    const quelle = [s.antworten.length ? `${s.antworten.length} Mail${s.antworten.length > 1 ? "s" : ""} vom Kunden` : "", s.nachrichten ? `${s.nachrichten} Nachricht${s.nachrichten > 1 ? "en" : ""} über den Kunden-Link` : "",
      s.dateien.length ? `${s.dateien.length} Datei${s.dateien.length > 1 ? "en" : ""}` : ""].filter(Boolean).join(", ");
    const ansehen = s.ansehen || [], fehlt = s.fehlt.filter((x) => !ansehen.includes(x));
    text = `<p>${quelle ? quelle + ". " : ""}${s.vollstaendig ? "Alle Pflichtangaben sind da. Du kannst mit der Berechnung starten." : fehlt.length ? "Es fehlt noch: <b>" + fehlt.map(esc).join(", ") + "</b>." : ""}</p>`
      + (ansehen.length ? `<p class="gi-hinweis">👀 Bitte kurz ansehen: <b>${ansehen.map(esc).join(", ")}</b>. Es sind Dateien da, aber am Namen ist nicht zu erkennen, was drin ist. Der Kunde wird danach nicht gefragt.</p>` : "")
      + ((s.selbst_pruefen || []).length ? `<p class="gi-hinweis">✍ Deine eigenen Punkte im Angebot prüft die App nicht, bitte selbst nachsehen: <b>${s.selbst_pruefen.map(esc).join(", ")}</b>.</p>` : "");
  }
  const zeilen = s.schritt === "antwort" || s.schritt === "vollstaendig"
    ? `<div class="gi-balken"><span style="width:${proz}%"></span></div>
       <div class="gi-liste">${s.punkte.map((p) => { const frei = !p.pflicht && p.status === "fehlt";
         const [sym, wort] = frei ? ["➖", "nicht geschickt"] : p.ansehen ? ["👀", "bitte ansehen"] : GI_SYM[p.status] || GI_SYM.fehlt;
         const zusatz = (p.pflicht ? "" : ` <span class="meta">(freiwillig)</span>`) + (p.wert ? `<span class="meta"> · ${esc(p.wert)}</span>` : p.status === "fehlt" ? `<span class="meta"> · ${esc(wort)}</span>` : "") + (p.hand ? `<span class="meta"> · ✋ von dir gesetzt</span>` : "");
         return `<button type="button" class="gi-punkt ${frei ? "frei" : p.status}" data-gi-punkt="${esc(p.id)}" title="${esc(wort)}. Antippen zum Ändern"><span class="gi-sym">${sym}</span><span><b>${esc(p.name)}</b>${zusatz}</span></button>`; }).join("")}</div>
       <div class="meta">Stimmt etwas nicht? Punkt antippen und selbst setzen.</div>`
    : "";
  const knoepfe = [
    s.schritt === "entwurf" ? `<button class="btn haupt" data-gi="oeffnen" data-id="${esc(s.entwurf_id || s.abfrage_id)}">✉️ Mail prüfen und senden</button>` : "",
    s.schritt === "warten" ? `<button class="btn" data-gi="oeffnen" data-id="${esc(s.abfrage_id)}">✉️ Gesendete Mail ansehen</button>` : "",
    s.schritt === "antwort" && s.fehlt.length > (s.ansehen || []).length ? (s.entwurf_id
      ? `<button class="btn haupt" data-gi="oeffnen" data-id="${esc(s.entwurf_id)}">✉️ Antwort prüfen und senden</button>`
      : `<button class="btn haupt" data-gi="nachfragen">✉️ Fehlendes nachfragen</button>`) : "",
    s.schritt !== "entwurf" ? `<button class="btn" data-gi="antwort">✍ Antwort von Hand eintragen</button>` : "",
    `<button class="btn" data-gi="projekt">🔥 Heizlast-Projekt öffnen</button>`,
  ].join("");
  return `<div class="gi-karte" data-pid="${esc(s.projekt_id)}">
    <div class="gi-kopf"><b>🔥 ${s.liste === "angebot" ? "Infoliste aus dem Angebot" : "Heizlast-Grundinfos"}</b> <span class="chip ${kopf[0]}">${esc(kopf[1])}</span></div>
    ${text}${zeilen}
    <div class="knoepfe">${knoepfe}</div></div>`;
}

// Einen Punkt selbst setzen (die App hat etwas falsch verstanden, oder Mo weiß es vom Telefon)
function giPunktDialog(s, id, nachher) {
  const p = s.punkte.find((x) => x.id === id);
  if (!p) return;
  const wahl = [["da", "✅ Ist da"], ["egal", "🤷 Mit Annahme rechnen"], ["fehlt", "❌ Fehlt"]];
  dialog(`<h2>${esc(p.name)}</h2>
    <p>${p.wert ? `Erkannt: <b>${esc(p.wert)}</b>` : "In den Mails des Kunden wurde dazu nichts gefunden."}</p>
    ${p.id === "plaene" && s.dateien.length ? `<p class="meta">Dateien vom Kunden: ${s.dateien.map(esc).join(", ")}</p>` : ""}
    <p class="meta">Was du hier setzt, gilt vor der automatischen Erkennung. Ein automatischer Antwort-Entwurf wird angepasst, von dir geänderte Texte bleiben.</p>
    <div class="knoepfe gi-wahl">${wahl.map(([w, t]) => `<button class="btn ${p.hand === w ? "haupt" : ""}" data-w="${w}">${t}</button>`).join("")}
      ${p.hand ? `<button class="btn" data-w="">↺ Wieder automatisch</button>` : ""}
      ${s.dateien.length ? `<button class="btn" id="gi-dateien-auf">📎 Dateien ansehen</button>` : ""}<button class="btn" id="zu">Abbrechen</button></div>`, (hg) => {
    const auf = $("#gi-dateien-auf", hg);
    if (auf) auf.onclick = () => { hg.remove(); heizlastOeffnen(s.projekt_id); };
    hg.querySelectorAll("[data-w]").forEach((b) => b.onclick = async () => {
      hg.querySelectorAll("button").forEach((x) => (x.disabled = true));
      try {
        const r = await speichere("/grundinfos/" + encodeURIComponent(s.projekt_id) + "/punkt", "POST", { punkt: id, wert: b.dataset.w });
        hg.remove();
        toast(r.stand.vollstaendig ? "Gespeichert. Alles da." : "Gespeichert." + (r.entwurf_neu ? " Der Entwurf ist angepasst." : ""), 3000);
        nachher && nachher(r);
      } catch (e) { hg.querySelectorAll("button").forEach((x) => (x.disabled = false)); }
    });
  });
}

function giBinden(box, s, nachher) {
  box.querySelectorAll("[data-gi-punkt]").forEach((b) => b.onclick = () => giPunktDialog(s, b.dataset.giPunkt, nachher));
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

// Anfragen: Karte zum Projekt, zu dem die Mail gehört
(function () {
  if (typeof anDetail !== "function") return;
  const alt = anDetail;
  anDetail = function () {
    alt();
    const a = AN.aktuell && anEintrag(AN.aktuell);
    const el = $("#an-detail");
    const ampel = el && el.querySelector(".an-ampel");
    if (!a || !ampel || !a.projekt_id || a.status === "Aussortiert") return;
    const box = document.createElement("div");
    ($("#an-zuordnung", el) || ampel).after(box);
    if (a.pruefung && a.pruefung.grundinfos) {
      // Deine eigene Mail an den Kunden: KI-Ampel, Angebot und Unterlagen-Raster passen hier nicht, die Karte zeigt den Stand
      ampel.remove();
      const ang = $("#an-angebot", el); if (ang) ang.closest(".knoepfe").remove();
      const r = el.querySelector(".an-raster"); if (r) r.remove();
    }
    const zeigen = async () => {
      box.innerHTML = `<div class="gi-karte"><span class="meta">Lade, was da ist und was fehlt …</span></div>`;
      try {
        const s = await api("/grundinfos/" + encodeURIComponent(a.projekt_id));
        if (!box.isConnected) return;
        box.innerHTML = giKarteHtml(s, a.status === "Entwurf bereit" && s.entwurf_id === a.id);
        const name = $("#an-projektname", el); if (name) name.textContent = s.projekt_name || s.kunde;
        // Nur eine Liste zeigen: Die Karte ersetzt die grobe Unterlagen-Liste aus der ersten Prüfung
        el.querySelectorAll(".an-unterlagen-ki").forEach((x) => { const b = x.closest(".an-block"); x.remove(); if (b && !b.querySelector(".an-unterlage")) b.remove(); });
        // Für diesen Kunden gibt es schon ein Angebot: dorthin führen, statt ein zweites anzubieten
        const ang = $("#an-angebot", el);
        if (s.vorgang_id && ang && typeof zeigeVorgang === "function") {
          ang.textContent = "📄 Zum Angebot dieses Kunden"; ang.classList.remove("haupt");
          if (ang.nextElementSibling) ang.nextElementSibling.remove();
          ang.onclick = () => zeigeVorgang(s.vorgang_id);
        }
        box.querySelectorAll(`[data-gi="oeffnen"]`).forEach((b) => { if (b.dataset.id === a.id) b.remove(); });
        giBinden(box, s, async (r) => {
          if (typeof anEntwurfSichern === "function") await anEntwurfSichern();
          GI.cache = {};
          if (r) { await anfragenLaden(); anfragen($("#inhalt")); } else zeigen();
        });
      } catch (e) {
        box.innerHTML = `<div class="gi-karte"><span class="meta">⚠ Der Stand der Unterlagen konnte nicht geladen werden (${esc(e.message)}).</span> <button class="btn klein" data-gi-neu>Nochmal</button></div>`;
        box.querySelector("[data-gi-neu]").onclick = zeigen;
      }
    };
    zeigen();
  };
})();
