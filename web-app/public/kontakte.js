// =====================================================================
//  Auftragsmanager – Reiter "Kontakte": eine Kartei für alle Kunden,
//  Büros und SHK-Betriebe, mit Akte (alles zu diesem Kontakt auf einen Blick).
//  Vorbild: Adress-/Objektakte aus Büro- und CAFM-Programmen.
//  Kein eigener Speicher: Die Kartei wird aus Projekten, Heizlast-Projekten,
//  Anfragen, Büros, SHK-Betrieben, Buchungen, Zeiten und To-dos zusammengesetzt.
//  Gleiche E-Mail oder gleicher Name (Firma) = derselbe Kontakt.
//  Hängt sich wie shk.js selbst in REITER und inhalt() von app.js ein.
// =====================================================================
"use strict";

const KO = { aktuell: null, filter: null, suche: "", liste: [] };
const KO_ROLLE = { kunde: "Kunde", anfrage: "Anfrage", buero: "Planungsbüro", shk: "SHK-Betrieb", rechnung: "Rechnungen", eigen: "Kontakt" };
// Eigene Angaben (von Hand angelegte Kontakte, Telefon, Schlagwörter, Notizen) liegen in der Einstellung kontakte_eigen:
// { k: [{id, name, firma, mail, tel, strasse, ort, web, tags[], notiz}], n: [{id, ziel ("m:mail" | "n:name"), art, text, zeit}] }
const KO_NOTIZ_ART = { notiz: ["📝", "Notiz"], anruf: ["📞", "Anruf"], mail: ["✉️", "Mail"], termin: ["🤝", "Termin"] };
const KO_FILTER = {
  "Alle": () => true,
  "Kunden": (k) => k.rollen.has("kunde") || k.umsatz > 0,
  "Wiederkehrend": (k) => k.wiederkehrer,
  "Offene Posten": (k) => k.offen > 0 || k.angeboteOffen > 0,
  "Interessenten": (k) => !k.rollen.has("kunde") && !k.umsatz && (k.rollen.has("anfrage") || k.rollen.has("eigen")),
  "Planungsbüros": (k) => k.rollen.has("buero"),
  "SHK-Betriebe": (k) => k.rollen.has("shk"),
};

// Namen für den Abgleich vereinheitlichen: Groß/klein, Satzzeichen, „Familie“
function koNorm(t) {
  return String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss").replace(/^(familie|fam\.?)\s+/, "").replace(/[^a-z0-9@]+/g, " ").trim();
}
const koMail = (t) => { const m = String(t || "").toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/); return m ? m[0] : ""; };
const koTag = (s) => String(s || "").slice(0, 10);
// „14.12.2026, 05:24“ oder ISO → „2026-12-14“ (zum Sortieren)
const koIso = (s) => { const t = String(s || ""), m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : t.slice(0, 10); };
const koDe = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : String(s || ""); };

// Kern: aus allen Listen eine Kontaktliste bauen (rein rechnerisch, ohne Bildschirm → testbar)
function koSammeln(q) {
  const eltern = new Map();               // Union-Find über Schlüssel "m:mail" / "n:name"
  const finde = (x) => { while (eltern.get(x) !== x) { eltern.set(x, eltern.get(eltern.get(x))); x = eltern.get(x); } return x; };
  const verbinde = (a, b) => { for (const x of [a, b]) if (!eltern.has(x)) eltern.set(x, x); const ra = finde(a), rb = finde(b); if (ra !== rb) eltern.set(rb, ra); };
  const saetze = [];
  const satz = (r) => {
    const keys = [];
    const m = koMail(r.mail) || koMail(r.name);
    if (m) keys.push("m:" + m);
    const n = koNorm(r.firma || (koMail(r.name) ? "" : r.name));
    if (n && n.length > 2) keys.push("n:" + n);
    if (!keys.length) return;
    keys.forEach((k) => verbinde(keys[0], k));
    saetze.push({ ...r, mail: m, keys });
  };

  for (const e of q.eigen || []) satz({ rolle: "eigen", name: e.name, firma: e.firma, mail: e.mail, tel: e.tel, ort: e.ort, strasse: e.strasse, web: e.web, eigen: e });
  for (const v of q.vorgaenge || []) {
    const k = v.kunde || {}, a = v.angebot || {}, r = v.rechnung || {};
    const summe = (pos) => (pos || []).reduce((s, p) => s + (Number(p.menge) || 0) * (Number(p.preis) || 0), 0);
    satz({ rolle: "kunde", name: k.name, firma: k.firma, mail: k.mail, tel: k.telefon, ort: k.ort, strasse: k.strasse,
      e: { art: "Projekt", typ: "v", id: v.id, titel: [a.nummer || v.projekt_nr, v.titel].filter(Boolean).join(" · "), status: v.status,
        datum: koTag(r.datum || a.datum || v.angelegt), betrag: r.festgeschrieben ? summe(r.positionen) : summe(a.positionen) },
      vorgang: v });
  }
  for (const p of q.heizlast || []) {
    satz({ rolle: "kunde", name: p.kunde, ort: p.adresse,
      e: { art: "Heizlast", typ: "h", id: p.id, titel: p.name || "Heizlast-Projekt", status: p.status, datum: koTag(p.geaendert || p.angelegt) } });
  }
  for (const a of q.anfragen || []) {
    if (a.quelle === "agent" || a.status === "Aussortiert") continue;
    const ang = (a.pruefung && a.pruefung.angaben) || {};
    satz({ rolle: "anfrage", name: a.von_name, mail: a.von_mail, ort: [ang.plz, ang.ort].filter(Boolean).join(" "),
      e: { art: "Anfrage", typ: "a", id: a.id, titel: a.betreff || "(ohne Betreff)", status: a.status, datum: koTag(a.eingang) } });
  }
  for (const b of q.bueros || []) {
    satz({ rolle: "buero", firma: b.name, name: b.ansprechpartner, mail: b.mail, tel: b.telefon, ort: b.ort, strasse: b.strasse, web: b.web,
      e: { art: "Büro", typ: "b", id: b.id, titel: b.name, status: b.status, datum: koTag(b.angeschrieben || b.angelegt) }, verlauf: b.verlauf, vtyp: "b", vid: b.id });
  }
  for (const b of q.shk || []) {
    satz({ rolle: "shk", firma: b.name, name: b.ansprechpartner, mail: b.mail, tel: b.telefon, ort: b.ort, strasse: b.strasse, web: b.web,
      e: { art: "SHK-Betrieb", typ: "s", id: b.id, titel: b.name, status: b.status, datum: koTag(b.angeschrieben || b.angelegt) }, verlauf: b.verlauf, vtyp: "s", vid: b.id });
  }
  for (const b of q.buchungen || []) {
    if (b.art !== "einnahme" || b.status === "storniert" || !b.partner) continue;
    satz({ rolle: "rechnung", firma: b.partner,
      e: { art: "Rechnung", typ: "g", id: b.id, titel: [b.nummer, b.beschreibung].filter(Boolean).join(" · ") || "Rechnung", status: b.status,
        datum: koTag(b.datum), betrag: Number(b.betrag) || 0 }, buchung: b });
  }

  // Sätze zu Kontakten zusammenfassen
  const kontakte = new Map();
  for (const s of saetze) {
    const id = finde(s.keys[0]);
    let k = kontakte.get(id);
    if (!k) kontakte.set(id, k = { id, name: "", firma: "", mails: [], tel: "", ort: "", strasse: "", web: "", rollen: new Set(), eintraege: [],
      umsatz: 0, offen: 0, angeboteOffen: 0, projekte: 0, minuten: 0, vorgaenge: [], letzter: "", keys: new Set(), tags: [], notiz: "", eigen: null });
    k.rollen.add(s.rolle);
    s.keys.forEach((x) => k.keys.add(x));
    if (s.eigen && !k.eigen) { k.eigen = s.eigen; k.tags = (s.eigen.tags || []).filter(Boolean); k.notiz = s.eigen.notiz || ""; }
    if (!k.firma && s.firma && !koMail(s.firma)) k.firma = String(s.firma).trim();
    if (!k.name && s.name && !koMail(s.name)) k.name = String(s.name).trim();
    if (s.mail && !k.mails.includes(s.mail)) k.mails.push(s.mail);
    for (const f of ["tel", "ort", "strasse", "web"]) if (!k[f] && s[f]) k[f] = String(s[f]).trim();
    if (s.e) k.eintraege.push(s.e);
    // Verlauf aus Büro-/SHK-Akquise (Anrufe, Briefe, Antworten) mit in die Akte
    for (const v of (s.verlauf || []).slice(-30)) {
      const t = String(v[1] || ""); if (!t) continue;
      const sym = /^Anruf|Gespräch/i.test(t) ? "📞" : /Brief/i.test(t) ? "✉" : /^Status/.test(t) ? "🔀" : "•";
      k.eintraege.push({ art: s.vtyp === "s" ? "Akquise" : "Büro", typ: s.vtyp, id: s.vid, titel: t, status: "", datum: koIso(v[0]), sym });
    }
    if (s.vorgang) {
      k.vorgaenge.push(s.vorgang.id);
      if (s.vorgang.status !== "Abgelehnt") k.projekte++;
      if (["Angebot in Arbeit", "Angebot gesendet"].includes(s.vorgang.status)) k.angeboteOffen++;
    }
    if (s.rolle === "kunde" && s.e && s.e.typ === "h" && !k.vorgaenge.length) k.heizlastOhneVorgang = (k.heizlastOhneVorgang || 0) + 1;
    if (s.buchung) { if (s.buchung.status === "bezahlt") k.umsatz += Number(s.buchung.betrag) || 0; else if (s.buchung.status === "offen") k.offen += Number(s.buchung.betrag) || 0; }
  }
  // Zeiten und To-dos über ihren Bezug zuordnen (v: Projekt, b: Büro)
  const nachBezug = new Map();
  for (const k of kontakte.values()) {
    for (const e of k.eintraege) if (e.typ === "v" || e.typ === "b" || e.typ === "s") nachBezug.set(e.typ + ":" + e.id, k);
    for (const x of k.keys) nachBezug.set("k:" + x, k);
  }
  // Notizen und protokollierte Anrufe/Mails gehören zum Kontakt, dessen Schlüssel sie tragen
  for (const n of q.notizen || []) {
    const k = eltern.has(n.ziel) ? kontakte.get(finde(n.ziel)) : null;
    if (!k) continue;
    const [sym, art] = KO_NOTIZ_ART[n.art] || KO_NOTIZ_ART.notiz;
    k.eintraege.push({ art, typ: "n", id: n.id, titel: n.text, status: "", datum: koTag(n.zeit), sym, zeit: n.zeit });
  }
  for (const z of q.zeiten || []) {
    const k = nachBezug.get(String(z.bezug || ""));
    if (k) k.minuten += Number(z.minuten) || 0;
  }
  for (const a of q.aufgaben || []) {
    const k = nachBezug.get(String(a.bezug || ""));
    if (k && !a.erledigt) {
      k.eintraege.push({ art: "To-do", typ: "t", id: a.id, titel: a.titel, status: a.faellig ? "fällig " + koDe(a.faellig) : "offen", datum: koTag(a.faellig || a.angelegt) });
      if (!k.naechster || String(a.faellig || "9") < String(k.naechster.faellig || "9")) k.naechster = a;
    }
  }
  const liste = [...kontakte.values()];
  for (const k of liste) {
    k.anzeige = k.firma || k.name || k.mails[0] || "Unbekannt";
    k.schluessel = k.mails[0] ? "m:" + k.mails[0] : [...k.keys][0];
    k.eintraege.sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
    k.letzter = (k.eintraege.find((e) => e.datum) || {}).datum || "";
    // Wiederkehrend: mehr als ein Auftrag (Projekte, Heizlast ohne Projekt, bezahlte Rechnungen)
    const auftraege = k.projekte + (k.heizlastOhneVorgang || 0);
    const rechnungen = k.eintraege.filter((e) => e.typ === "g").length;
    k.wiederkehrer = Math.max(auftraege, rechnungen) >= 2;
  }
  return liste.sort((a, b) => String(b.letzter).localeCompare(String(a.letzter)) || a.anzeige.localeCompare(b.anzeige));
}

// ---------------------------------------------------------------------
//  Bildschirm
// ---------------------------------------------------------------------
// „Kontakt“ (eigene Angaben) nur zeigen, wenn sonst keine Rolle bekannt ist
const koRollen = (k) => { const r = [...k.rollen]; return r.length > 1 ? r.filter((x) => x !== "eigen") : r; };
function koEigen() {
  try { const j = JSON.parse(S.einst.kontakte_eigen || "{}"); return { k: Array.isArray(j.k) ? j.k : [], n: Array.isArray(j.n) ? j.n : [] }; }
  catch { return { k: [], n: [] }; }
}
async function koEigenSchreiben(e) {
  S.einst.kontakte_eigen = JSON.stringify(e);
  await speichere("/einstellungen", "PUT", { kontakte_eigen: S.einst.kontakte_eigen });
}
const koId = () => "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function koLaden() {
  const l = [];
  if (typeof PJ !== "undefined" && !PJ.liste) l.push(projekteLaden().catch(() => {}));
  if (typeof HL !== "undefined" && !HL.liste) l.push(hlLaden().catch(() => {}));
  if (typeof AN !== "undefined" && !AN.liste) l.push(anfragenLaden().catch(() => {}));
  if (typeof SHK !== "undefined" && !SHK.liste) l.push(shkLaden().catch(() => {}));
  if (typeof G !== "undefined" && !G.buchungen) l.push(geldLaden().catch(() => {}));
  await Promise.all(l);
  KO.liste = koSammeln({
    vorgaenge: typeof PJ !== "undefined" ? PJ.liste : [], heizlast: typeof HL !== "undefined" ? HL.liste : [],
    anfragen: typeof AN !== "undefined" ? AN.liste : [], bueros: S.bueros, shk: typeof SHK !== "undefined" ? SHK.liste : [],
    buchungen: typeof G !== "undefined" ? G.buchungen : [], zeiten: typeof Z !== "undefined" ? Z.zeiten : [], aufgaben: S.aufgaben || [],
    eigen: koEigen().k, notizen: koEigen().n,
  });
  return KO.liste;
}

async function kontakte(el) {
  el.innerHTML = `<p class="laden">Lade Kontakte …</p>`;
  await koLaden();
  if (S.reiter !== "kontakte") return;
  if (!KO.filter) KO.filter = KO.liste.some(KO_FILTER.Kunden) ? "Kunden" : "Alle";   // Start: zuerst die eigenen Kunden
  const zahl = (f) => KO.liste.filter(KO_FILTER[f]).length;
  el.innerHTML = `
    <div class="an-kopf karte">
      <div class="pj-zahlen">
        <div class="pj-kpi"><b>${zahl("Kunden")}</b> Kunden</div>
        <div class="pj-kpi"><b>${zahl("Wiederkehrend")}</b> wiederkehrend</div>
        <div class="pj-kpi"><b>${pjEur(KO.liste.reduce((s, k) => s + k.umsatz, 0))}</b> Umsatz (bezahlt)</div>
        <span style="flex:1"></span><button class="btn haupt" id="ko-neu">＋ Kontakt</button>
      </div>
      <input type="search" id="ko-suche" class="ko-suche" placeholder="Name, Firma, E-Mail oder Ort …" value="${esc(KO.suche)}">
      <div class="an-filter">${Object.keys(KO_FILTER).map((f) => `<button class="btn klein ${KO.filter === f ? "an" : ""}" data-kf="${f}">${f} <span class="meta">${zahl(f)}</span></button>`).join("")}</div>
    </div>
    <div class="zwei"><div class="liste" id="ko-liste"></div><div class="detail karte ${KO.aktuell ? "" : "leer"}" id="ko-detail"></div></div>`;
  $("#ko-suche").oninput = (e) => { KO.suche = e.target.value; clearTimeout(kontakte.t); kontakte.t = setTimeout(koListe, 150); };
  el.querySelectorAll("[data-kf]").forEach((b) => b.onclick = () => { KO.filter = b.dataset.kf; kontakte(el); });
  $("#ko-neu").onclick = () => koBearbeiten(null);
  koListe(); koDetail();
}

function koGefiltert() {
  const w = KO.suche.toLowerCase().split(/\s+/).filter(Boolean);
  return KO.liste.filter(KO_FILTER[KO.filter] || (() => true)).filter((k) => {
    if (!w.length) return true;
    const heu = [k.anzeige, k.name, k.firma, k.mails.join(" "), k.ort, k.tel, k.tags.join(" "), k.notiz].join(" ").toLowerCase();
    return w.every((x) => heu.includes(x));
  });
}

function koListe() {
  const el = $("#ko-liste");
  if (!el) return;
  const l = koGefiltert();
  el.innerHTML = l.slice(0, 300).map((k) => `<div class="eintrag ${k.id === KO.aktuell ? "an" : ""}" data-id="${esc(k.id)}">
      <div class="titel">${esc(k.anzeige)}${k.wiederkehrer ? ` <span class="chip gruen" title="Mehr als ein Auftrag">wiederkehrend</span>` : ""}</div>
      <div class="meta">${esc([k.firma && k.name ? k.name : "", k.ort, k.mails[0]].filter(Boolean).join(" · "))}</div>
      <div class="chips">${koRollen(k).map((r) => `<span class="chip">${KO_ROLLE[r]}</span>`).join("")}
        ${k.projekte ? `<span class="chip blau">${k.projekte} Projekt${k.projekte > 1 ? "e" : ""}</span>` : ""}
        ${k.umsatz ? `<span class="chip">${pjEur(k.umsatz)}</span>` : ""}${k.offen ? `<span class="chip gelb">offen ${pjEur(k.offen)}</span>` : ""}
        ${k.tags.map((t) => `<span class="chip lila"># ${esc(t)}</span>`).join("")}</div>
    </div>`).join("") || `<div class="a-leer">Keine Kontakte${KO.suche ? " zu dieser Suche" : ""}. Kontakte entstehen automatisch aus Anfragen, Projekten, Büros, SHK-Betrieben und Rechnungen.
      <div class="knoepfe" style="justify-content:center;margin-top:10px"><button class="btn haupt" id="ko-neu-leer">＋ Kontakt anlegen</button></div></div>`;
  // PC: rechts gleich die erste Akte zeigen statt einer leeren Fläche
  if (!l.some((k) => k.id === KO.aktuell) && !schmal() && l.length) { KO.aktuell = l[0].id; $(".eintrag", el).classList.add("an"); koDetail(); }
  const nl = $("#ko-neu-leer"); if (nl) nl.onclick = () => koBearbeiten(null, KO.suche);
  el.onclick = (e) => {
    const x = e.target.closest(".eintrag");
    if (!x) return;
    KO.aktuell = x.dataset.id; detailVerlauf(); koDetail();
    el.querySelectorAll(".eintrag").forEach((y) => y.classList.toggle("an", y.dataset.id === KO.aktuell));
  };
}

function koDetail() {
  const el = $("#ko-detail");
  if (!el) return;
  const k = KO.liste.find((x) => x.id === KO.aktuell);
  if (!k) { el.classList.add("leer"); el.innerHTML = `<p class="meta">Links einen Kontakt wählen.</p>`; return; }
  el.classList.remove("leer");
  const std = Math.round(k.minuten / 6) / 10;
  const symbol = { v: "📄", h: "🔥", a: "✉️", b: "🏢", s: "🔧", g: "€", t: "☑" };
  el.innerHTML = `
    <button class="btn klein zurueck" id="zurueck">← Zurück zur Liste</button>
    <h2 style="margin:0 0 4px">${esc(k.anzeige)}</h2>
    <div class="meta">${koRollen(k).map((r) => `<span class="chip">${KO_ROLLE[r]}</span>`).join(" ")}${k.wiederkehrer ? ` <span class="chip gruen">wiederkehrend</span>` : ""}
      ${k.tags.map((t) => `<span class="chip lila"># ${esc(t)}</span>`).join(" ")}</div>
    <div class="ko-daten">
      ${k.firma && k.name ? `<div><span class="meta">Ansprechpartner</span>${esc(k.name)}</div>` : ""}
      ${k.strasse || k.ort ? `<div><span class="meta">Anschrift</span>${esc([k.strasse, k.ort].filter(Boolean).join(", "))}</div>` : ""}
      ${k.mails.length ? `<div><span class="meta">E-Mail</span>${k.mails.map((m) => `<a href="mailto:${esc(m)}">${esc(m)}</a>`).join(", ")}</div>` : ""}
      ${k.tel ? `<div><span class="meta">Telefon</span><a href="tel:${esc(k.tel.replace(/[^\d+]/g, ""))}">${esc(k.tel)}</a></div>` : ""}
      ${k.web ? `<div><span class="meta">Website</span><a href="${esc(/^https?:/.test(k.web) ? k.web : "https://" + k.web)}" target="_blank" rel="noopener">${esc(k.web)}</a></div>` : ""}
    </div>
    <div class="ko-kpis">
      <div><b>${k.projekte}</b><span>Projekte</span></div>
      <div><b>${pjEur(k.umsatz)}</b><span>Umsatz bezahlt</span></div>
      <div class="${k.offen ? "gelb" : ""}"><b>${pjEur(k.offen)}</b><span>Rechnungen offen</span></div>
      <div><b>${std.toLocaleString("de-DE")} h</b><span>Arbeitszeit</span></div>
    </div>
    ${k.notiz ? `<div class="ko-notiz">${esc(k.notiz)}</div>` : ""}
    <div class="ko-naechst ${k.naechster ? "" : "fehlt"}">${k.naechster
      ? `<span>Nächster Schritt: <b>${esc(k.naechster.titel)}</b>${k.naechster.faellig ? " · " + esc(de(datum(k.naechster.faellig))) + " (" + esc(tageText(datum(k.naechster.faellig))) + ")" : ""}</span>`
      : `<span>⚠ Kein nächster Schritt geplant.</span><button class="btn klein" id="ko-schritt">＋ Wiedervorlage</button>`}</div>
    <div class="knoepfe">
      ${k.tel ? `<a class="btn" href="tel:${esc(k.tel.replace(/[^\d+]/g, ""))}" id="ko-tel">📞 Anrufen</a>` : ""}
      ${k.mails.length ? `<button class="btn" id="ko-mail">✉️ Mail schreiben</button>` : ""}
      ${typeof PJ !== "undefined" ? `<button class="btn haupt" id="ko-angebot">＋ Neues Angebot</button>` : ""}
      ${typeof aBearbeiten === "function" ? `<button class="btn" id="ko-todo">☑ To-do</button>` : ""}
      <button class="btn" id="ko-notiz-neu">📝 Notiz / Anruf</button>
      <button class="btn" id="ko-bearb">✎ Bearbeiten</button>
    </div>
    <h3 style="margin:16px 0 6px">Akte (${k.eintraege.length})</h3>
    <div class="ko-akte">${k.eintraege.map((e) => `<div class="ko-zeile" data-typ="${e.typ}" data-id="${esc(e.id)}">
        <span class="ko-sym">${e.sym || symbol[e.typ] || "•"}</span>
        <span class="ko-text"><b>${esc(e.art)}</b> ${esc(e.titel)}<span class="meta">${e.datum ? " · " + esc(de(datum(e.datum))) : ""}${e.status ? " · " + esc(e.status) : ""}${e.betrag ? " · " + pjEur(e.betrag) : ""}</span></span>
      </div>`).join("")}</div>
    <p class="hinweis">Die Kartei setzt sich automatisch aus Anfragen, Projekten, Heizlast, Büros, SHK-Betrieben und Rechnungen zusammen (gleiche E-Mail oder gleicher Name). Mit „Bearbeiten“ ergänzt du Telefon, Schlagwörter und Notiz; Projekt- und Rechnungsdaten änderst du dort, wo sie stehen.</p>`;
  $("#zurueck").onclick = () => zurueck();
  const m = $("#ko-mail"); if (m) m.onclick = () => mailto(k.mails[0], "", `Guten Tag${k.name ? " " + k.name : ""},\n\n`);
  const todo = (titel, tage) => { const hg = aBearbeiten({ titel, projekt: "", prioritaet: 4, bezug: "k:" + k.schluessel, faellig: iso(plusTage(tage)) });
    const alt = window.aNeu; window.aNeu = function () { window.aNeu = alt; alt(); kontakte($("#inhalt")); };
    setTimeout(() => { const x = $("#af-titel", hg); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 30); };
  const t = $("#ko-todo"); if (t) t.onclick = () => todo(k.anzeige + ": ", 0);
  const sch = $("#ko-schritt"); if (sch) sch.onclick = () => todo(`${k.anzeige}: nachfassen`, 7);
  $("#ko-bearb").onclick = () => koBearbeiten(k);
  $("#ko-notiz-neu").onclick = () => koNotiz(k, null);
  const n = $("#ko-angebot"); if (n) n.onclick = async () => {
    const marke = k.rollen.has("buero") ? "bim" : "heizlast";
    const r = await speichere("/vorgaenge", "POST", { marke, titel: "Neues Projekt", kunde: { name: k.name, firma: k.firma, mail: k.mails[0] || "",
      strasse: k.strasse || "", ort: k.ort || "", telefon: k.tel || "" } });
    if (r && r.vorgang) { PJ.liste = PJ.liste || []; pjErsetzen(r.vorgang); zeigeVorgang(r.vorgang.id); toast("Angebot angelegt"); }
  };
  el.querySelector(".ko-akte").onclick = (ev) => {
    const z = ev.target.closest(".ko-zeile");
    if (z) koOeffneEintrag(z.dataset.typ, z.dataset.id);
  };
}

function koOeffneEintrag(typ, id) {
  if (typ === "v") return zeigeVorgang(id);
  if (typ === "h") return heizlastOeffnen(id);
  if (typ === "a") { AN.aktuell = id; AN.filter = "Alle"; AN.seite = "Alle"; return geheZu("anfragen"); }
  if (typ === "b") return zeigeBuero(id);
  if (typ === "s") { SHK.aktuell = id; SHK.status = "Alle"; S.suche = ""; return geheZu("shk"); }
  if (typ === "g") { const b = (G.buchungen || []).find((x) => x.id === id); geheZu("geld"); if (b && window.buchungDialog) buchungDialog(b, () => geld($("#inhalt"))); return; }
  if (typ === "t") { const a = (S.aufgaben || []).find((x) => x.id === id); if (a) aBearbeiten(a); }
  if (typ === "n") { const k = KO.liste.find((x) => x.id === KO.aktuell); const n = koEigen().n.find((x) => x.id === id); if (k && n) koNotiz(k, n); }
}

// Kontakt anlegen oder eigene Angaben ergänzen (Telefon, Schlagwörter, Notiz)
function koBearbeiten(k, vorschlag = "") {
  const e = (k && k.eigen) || {};
  const w = (f, alt) => esc(e[f] != null && e[f] !== "" ? e[f] : alt || "");
  const hg = dialog(`<h2>${k ? "Kontakt bearbeiten" : "Neuer Kontakt"}</h2>
    <div class="reihe"><div class="feld"><label>Firma</label><input id="kb-firma" value="${w("firma", k && k.firma)}"></div>
      <div class="feld"><label>Name / Ansprechpartner</label><input id="kb-name" value="${w("name", k ? k.name : vorschlag)}"></div></div>
    <div class="reihe"><div class="feld"><label>E-Mail</label><input id="kb-mail" type="email" value="${w("mail", k && k.mails[0])}"></div>
      <div class="feld"><label>Telefon</label><input id="kb-tel" type="tel" value="${w("tel", k && k.tel)}"></div></div>
    <div class="reihe"><div class="feld"><label>Straße</label><input id="kb-strasse" value="${w("strasse", k && k.strasse)}"></div>
      <div class="feld"><label>PLZ und Ort</label><input id="kb-ort" value="${w("ort", k && k.ort)}"></div></div>
    <div class="feld"><label>Website</label><input id="kb-web" value="${w("web", k && k.web)}"></div>
    <div class="feld"><label>Schlagwörter (mit Komma trennen)</label><input id="kb-tags" list="kb-tagliste" value="${esc((e.tags || []).join(", "))}" placeholder="z. B. Architekt, Empfehlung, Solingen">
      <datalist id="kb-tagliste">${[...new Set(koEigen().k.flatMap((x) => x.tags || []))].map((t) => `<option value="${esc(t)}">`).join("")}</datalist></div>
    <div class="feld"><label>Notiz (steht oben in der Akte)</label><textarea id="kb-notiz" rows="3">${esc(e.notiz || "")}</textarea></div>
    <div class="knoepfe"><button class="btn haupt" id="kb-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button>
      <span style="flex:1"></span>${e.id ? `<button class="btn" id="kb-weg" style="color:var(--rot)">Eigene Angaben löschen</button>` : ""}</div>`, (hg) => {
    setTimeout(() => $(k ? "#kb-tel" : "#kb-firma", hg).focus(), 30);
    $("#kb-ok", hg).onclick = async () => {
      const v = (id) => $("#kb-" + id, hg).value.trim();
      const neu = { id: e.id || koId(), firma: v("firma"), name: v("name"), mail: v("mail").toLowerCase(), tel: v("tel"), strasse: v("strasse"), ort: v("ort"), web: v("web"),
        tags: [...new Set(v("tags").split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean))], notiz: $("#kb-notiz", hg).value.trim() };
      if (!neu.firma && !neu.name && !neu.mail) return toast("Bitte Firma, Name oder E-Mail eintragen");
      if (neu.mail && !koMail(neu.mail)) return toast("Die E-Mail-Adresse sieht unvollständig aus");
      const ei = koEigen(); const i = ei.k.findIndex((x) => x.id === neu.id);
      if (i >= 0) ei.k[i] = neu; else ei.k.push(neu);
      await koEigenSchreiben(ei);
      if (i < 0 && typeof koNachSpeichern === "function" && (await koNachSpeichern(neu, hg))) return; // grundinfos.js: gleich Heizlast-Mail
      hg.remove();
      await koLaden();
      const m = koMail(neu.mail), n = koNorm(neu.firma || neu.name);
      const z = KO.liste.find((x) => x.eigen && x.eigen.id === neu.id) || KO.liste.find((x) => (m && x.mails.includes(m)) || (n && koNorm(x.firma || x.name) === n));
      KO.aktuell = z ? z.id : null; KO.suche = ""; if (!KO_FILTER[KO.filter] || (z && !KO_FILTER[KO.filter](z))) KO.filter = "Alle";
      kontakte($("#inhalt")); toast(i >= 0 ? "Kontakt gespeichert" : "Kontakt angelegt");
    };
    const weg = $("#kb-weg", hg);
    if (weg) weg.onclick = async () => {
      const ei = koEigen(), alt = ei.k.find((x) => x.id === e.id);
      ei.k = ei.k.filter((x) => x.id !== e.id);
      await koEigenSchreiben(ei); hg.remove(); KO.aktuell = null; kontakte($("#inhalt"));
      if (window.rueckgaengig) rueckgaengig("Eigene Angaben gelöscht", async () => { const n = koEigen(); n.k.push(alt); await koEigenSchreiben(n); kontakte($("#inhalt")); });
    };
  });
  return hg;
}

// Notiz, Anruf, Mail oder Termin zum Kontakt festhalten
function koNotiz(k, n) {
  const art = (n && n.art) || "anruf";
  dialog(`<h2>${n ? "Eintrag bearbeiten" : "Festhalten"}</h2><p class="meta">${esc(k.anzeige)}</p>
    <div class="an-filter" id="kn-art">${Object.entries(KO_NOTIZ_ART).map(([a, [s, t]]) => `<button class="btn klein ${a === art ? "an" : ""}" data-a="${a}">${s} ${t}</button>`).join("")}</div>
    <div class="feld"><label>Was wurde besprochen?</label><textarea id="kn-text" rows="4">${esc(n ? n.text : "")}</textarea></div>
    ${n ? "" : `<label class="a-feld" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="kn-wv"> Nachfassen in <select id="kn-tage"><option value="3">3 Tagen</option><option value="7" selected>1 Woche</option><option value="14">2 Wochen</option><option value="30">1 Monat</option></select> (To-do)</label>`}
    <div class="knoepfe"><button class="btn haupt" id="kn-ok">Speichern</button><button class="btn" id="zu">Abbrechen</button>
      <span style="flex:1"></span>${n ? `<button class="btn" id="kn-weg" style="color:var(--rot)">Löschen</button>` : ""}</div>`, (hg) => {
    let a = art;
    setTimeout(() => $("#kn-text", hg).focus(), 30);
    hg.querySelectorAll("#kn-art [data-a]").forEach((b) => b.onclick = () => { a = b.dataset.a; hg.querySelectorAll("#kn-art .btn").forEach((x) => x.classList.toggle("an", x === b)); });
    $("#kn-ok", hg).onclick = async () => {
      const text = $("#kn-text", hg).value.trim();
      if (!text) return toast("Bitte kurz notieren, worum es ging");
      const ei = koEigen();
      if (n) Object.assign(ei.n.find((x) => x.id === n.id) || {}, { art: a, text });
      else ei.n.push({ id: koId(), ziel: k.schluessel, art: a, text, zeit: new Date().toISOString() });
      await koEigenSchreiben(ei);
      const wv = $("#kn-wv", hg);
      if (wv && wv.checked && typeof aSpeichern === "function")
        await aSpeichern("", { titel: `${k.anzeige}: nachfassen`, notiz: text, faellig: iso(plusTage(+$("#kn-tage", hg).value)), prioritaet: 3, projekt: "", wiederholung: "", bezug: "k:" + k.schluessel }).catch(() => {});
      hg.remove(); kontakte($("#inhalt")); toast("Gespeichert");
    };
    const weg = $("#kn-weg", hg);
    if (weg) weg.onclick = async () => { const ei = koEigen(); ei.n = ei.n.filter((x) => x.id !== n.id); await koEigenSchreiben(ei); hg.remove(); kontakte($("#inhalt")); };
  });
}

// Von außen: Kontaktakte zu einem Namen/einer Mail öffnen (Suche, Projekte)
async function kontaktOeffnen(name, mail) {
  await koLaden();
  const m = koMail(mail), n = koNorm(name);
  const k = KO.liste.find((x) => (m && x.mails.includes(m))) || KO.liste.find((x) => n && (koNorm(x.firma) === n || koNorm(x.name) === n));
  KO.aktuell = k ? k.id : null; KO.filter = "Alle"; KO.suche = "";
  if (k) detailVerlauf();
  geheZu("kontakte");
}

// In die Navigation (Gruppe „Stammdaten“) und in inhalt() einhängen
(function () {
  if (typeof REITER === "undefined") return;
  let g = REITER.find(([x]) => x === "Stammdaten");
  if (!g) REITER.push(g = ["Stammdaten", []]);
  if (!g[1].some(([k]) => k === "kontakte")) g[1].unshift(["kontakte", "Kontakte", "personen"]);
  REITER_NAME.kontakte = "Kontakte";
  if (typeof inhalt === "function") {
    const alt = inhalt;
    inhalt = function () { if (S.reiter === "kontakte") return kontakte($("#inhalt")); return alt(); };
  }
  // Handy: Zurück schließt die Akte (shk.js ruft schliesseDetail() beim Zurück-Wischen über den Namen auf)
  if (typeof schliesseDetail === "function") {
    const altZu = schliesseDetail;
    schliesseDetail = function () {
      if (S.reiter === "kontakte" && KO.aktuell) { KO.aktuell = null; koDetail(); document.querySelectorAll("#ko-liste .eintrag.an").forEach((x) => x.classList.remove("an")); }
      else altZu();
    };
  }
})();
