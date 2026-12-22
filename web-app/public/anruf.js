// =====================================================================
//  Auftragsmanager – Büros anrufen, danach eine Mail mit Bezug auf das Telefonat
//  Ablauf (Mo, 12-2026): Ich rufe an und frage allgemein, ob sie etwas für mich haben.
//  Das gewonnene Los aus dem Agenten ist nur Info für mich, ich spreche es nicht an.
//  Ergebnis je Anruf:
//   - „Erreicht – Interesse“ → Status Gespräch, Mail-Entwurf mit Bezug auf das Telefonat (Mo prüft und sendet selbst)
//   - „Nicht erreicht“       → bleibt auf der Anrufliste, Wiedervorlage nächster Werktag (ab dem 3. Versuch in 1 Woche)
//   - „Kein Bedarf“          → keine Mail, Kontakt ruht (Status „Kein Bedarf“, keine Wiedervorlage)
//  Hängt sich in den Reiter Büros ein (Knopf „Anrufliste“, „Anruf erfassen“ im Büro), ohne app.js umzubauen.
// =====================================================================
"use strict";

const B_NICHT_ANRUFEN = new Set(["Kein Interesse / Sperre", "Kein Bedarf", "Kunde"]);
const bWerktag = (n, ab = heute()) => { const d = new Date(ab); d.setDate(d.getDate() + n); while (d.getDay() === 0 || d.getDay() === 6 || (typeof shkFeiertag === "function" && shkFeiertag(d))) d.setDate(d.getDate() + 1); return d; };

// Anruf-Einträge im Verlauf (neueste zuletzt)
const bAnrufe = (b) => (b.verlauf || []).filter((v) => String(v[1]).startsWith("Anruf:"));
// Versuche ohne Erfolg seit dem letzten Gespräch
function bVersuche(b) {
  let n = 0;
  for (const v of bAnrufe(b)) n = String(v[1]).startsWith("Anruf: nicht erreicht") ? n + 1 : 0;
  return n;
}
// „Nochmal anrufen“: letzter Anruf ging ins Leere
const bNochmal = (b) => bVersuche(b) > 0 && !B_NICHT_ANRUFEN.has(b.status);

// Wer heute angerufen werden kann: Telefon vorhanden, nicht gesperrt/ruhend, Wiedervorlage fällig oder keine.
// Reihenfolge: erst Nochmal-anrufen-Fälle, dann Gewinner aus dem Agenten, dann nach Entfernung und Name.
function bAnrufQueue(liste, h = heute()) {
  return (liste || []).filter((b) => b.telefon && !B_NICHT_ANRUFEN.has(b.status) && (!b.wv_d || b.wv_d <= h))
    .sort((x, y) => (bNochmal(y) - bNochmal(x)) || ((y.herkunft || []).length > 0) - ((x.herkunft || []).length > 0)
      || (x.km ?? 9999) - (y.km ?? 9999) || String(x.name).localeCompare(String(y.name)));
}

// Ergebnis eines Anrufs → [Felder, Verlaufstext]
function bAnrufErgebnis(b, art, kommentar, h = heute()) {
  const k = String(kommentar || "").trim();
  const n = bVersuche(b) + 1;
  const E = {
    interesse: [{ status: "Gespräch", wiedervorlage: iso(bWerktag(7, h)) }, "erreicht, Interesse – Mail mit Bezug auf das Telefonat"],
    nicht: [{ wiedervorlage: iso(bWerktag(n >= 3 ? 7 : 1, h)) }, `nicht erreicht (${n}. Versuch), nochmal anrufen`],
    kein: [{ status: "Kein Bedarf", wiedervorlage: "" }, "erreicht, kein Bedarf – keine Mail"],
  }[art];
  if (!E) throw new Error("Unbekanntes Ergebnis: " + art);
  const felder = { ...E[0] };
  if (k) felder.notiz = (b.notiz ? String(b.notiz).trim() + "\n" : "") + de(h) + " Anruf: " + k;
  let text = "Anruf: " + E[1] + (k ? " – " + k : "");
  if (felder.status && felder.status !== b.status) text += `; Status: ${b.status} → ${felder.status}`;
  return [felder, text];
}

// Folge-Mail nach dem Telefonat. Bewusst ohne Ausschreibung/Los, nur das Gespräch und was Mo anbietet.
const B_MAIL_LEISTUNG = {
  "Entwässerung": ["Entwässerungsgesuche", "Ich erstelle für Planungsbüros Entwässerungsgesuche nach DIN 1986-100 und DIN EN 12056: Lagepläne und Grundrisse der Grundstücksentwässerung, Bemessung, Überflutungs- und Rückhaltenachweis und die Formulare der Stadt. Prüffähig in der Regel in 5 Werktagen, Festpreis ab 750 € für ein Einfamilienhaus.",
    "- die Pläne (DWG, PDF oder IFC),\n- die Stadt bzw. den Netzbetreiber,\n- Ihren Wunschtermin."],
  "Heizlast": ["Heizlastberechnung", "Ich rechne für Planungsbüros die raumweise Heizlast nach DIN EN 12831-1, auf Wunsch mit Heizflächenauslegung, hydraulischem Abgleich und TGA-Plänen in CAD oder im BIM-Modell. Sie bekommen eine nachvollziehbare Berechnung als PDF, die Ihr Projektleiter prüfen und übernehmen kann.",
    "- Grundrisse und Schnitte mit Maßen,\n- Bauteilaufbauten bzw. Baujahr und Sanierungsstand,\n- Gebäudeart, Standort und Ihren Wunschtermin."],
  "BIM": ["BIM-Datenarbeit", "Ich übernehme für Planungsbüros die Datenarbeit in BIM-Modellen: Attribute nach AIA befüllen und prüfen, Positionsnummern vergeben, Ortskennzeichnung einpflegen, Listen ein- und auslesen. Sie bekommen geprüfte Modelle mit Prüfprotokoll zurück.",
    "- das Modell (IFC oder Revit) bzw. einen Ausschnitt,\n- die AIA oder Ihre Vorgaben zu den Attributen,\n- Ihren Wunschtermin."],
};
function bAnrufMail(b, a, ansprechpartner) {
  const ap = String(ansprechpartner ?? b.ansprechpartner ?? "").trim();
  const l = B_MAIL_LEISTUNG[(typeof leistungFuer === "function" && leistungFuer(b)) || ""];
  const firma = a.firma || "BIM und CAD";
  const angebot = l ? l[1] : "Ich unterstütze Planungsbüros als Zuarbeit bei Entwässerungsgesuchen, Heizlastberechnungen nach DIN EN 12831-1 und der Datenarbeit in BIM-Modellen, termintreu und in Ihrem CAD- oder BIM-Standard.";
  const unterlagen = l ? l[2] : "- die Pläne oder das Modell (DWG, PDF, IFC oder Revit),\n- eine kurze Beschreibung, was Sie brauchen,\n- Ihren Wunschtermin.";
  const text = `${ap ? "Guten Tag " + ap : "Guten Tag"},\n\nvielen Dank für das nette Telefonat heute. Wie besprochen schicke ich Ihnen kurz, was ich mache.\n\n${angebot}\n\nWenn bei Ihnen ein Projekt ansteht, bei dem ich helfen kann, schicken Sie mir einfach:\n${unterlagen}\n\nSie bekommen dann innerhalb von 24 Stunden ein Angebot. Mehr dazu auf ${a.web || "bimundcad.de"}.\n\nViele Grüße\n${a.name}\n${firma}\n${[a.telefon, a.mail].filter(Boolean).join(" · ")}`;
  return { betreff: `Unser Telefonat – ${l ? l[0] : "Unterstützung für Ihr Büro"} von ${firma}`, text };
}

// --- Dialog: Anrufliste (eine oder mehrere Büros der Reihe nach) ---
// einzeln = aus dem Büro heraus: auch anrufen, wenn die Wiedervorlage noch nicht fällig ist
// kette (von „Akquise heute“): { nr, von, weiter, zurueck } – danach geht es dort weiter statt „fertig“
function bAnrufDialog(liste, einzeln = false, kette = null) {
  const q = einzeln ? (liste || []).filter((b) => b.telefon) : bAnrufQueue(liste);
  if (!q.length) {
    const ohneTel = (liste || []).filter((b) => !b.telefon && !B_NICHT_ANRUFEN.has(b.status)).length;
    return toast(ohneTel ? `Niemand zum Anrufen. ${ohneTel} Büros haben noch keine Telefonnummer: im Büro „Im Web suchen“ und die Nummer aus dem Impressum eintragen.` : "Niemand zum Anrufen: Alle sind erledigt oder haben eine spätere Wiedervorlage.", 6500);
  }
  let i = 0, erledigt = 0;
  const a = absender();
  dialog(`<div id="banruf"></div>`, (d) => {
    const el = $("#banruf", d);
    const ende = () => {
      if (kette) { d.remove(); return kette.weiter(); }
      el.innerHTML = `<h2>Anrufliste fertig</h2><p>${erledigt} von ${q.length} Büros erfasst. Nicht erreichte kommen am Wiedervorlage-Tag wieder auf die Liste.</p><div class="knoepfe"><button class="btn haupt" id="baende">Schließen</button></div>`;
      $("#baende", d).onclick = () => { d.remove(); render(); };
    };
    const mailSchritt = (b, ap) => {
      const m = bAnrufMail(b, a, ap);
      el.innerHTML = `<div class="meta">Mail nach dem Telefonat · ${esc(b.name)}</div>
        <h2 style="margin:4px 0 8px">Mail-Entwurf prüfen</h2>
        <p class="hinweis" style="margin:0 0 8px">Die Mail geht nicht von selbst raus. Text prüfen, dann im Mailprogramm öffnen und dort selbst senden.</p>
        <div class="feld"><label>An</label><input id="bm-an" type="email" value="${esc(b.mail || "")}"></div>
        <div class="feld"><label>Betreff</label><input id="bm-betreff" value="${esc(m.betreff)}"></div>
        <div class="feld"><label>Text</label><textarea id="bm-text" style="min-height:260px">${esc(m.text)}</textarea></div>
        <div class="knoepfe"><button class="btn haupt" id="bm-oeffnen">✉ Im Mailprogramm öffnen</button><button class="btn" id="bm-kopie">Text kopieren</button>
          <button class="btn" id="bm-weiter">${i < q.length || (kette && kette.nr < kette.von) ? "Weiter zum nächsten →" : "Fertig"}</button></div>`;
      $("#bm-oeffnen", d).onclick = () => {
        const an = $("#bm-an", d).value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(an)) { toast("Bitte eine gültige E-Mail-Adresse eintragen."); $("#bm-an", d).focus(); return; }
        mailto(an, $("#bm-betreff", d).value, $("#bm-text", d).value);
      };
      $("#bm-kopie", d).onclick = async () => { try { await navigator.clipboard.writeText($("#bm-text", d).value); toast("Text kopiert"); } catch { toast("Kopieren ging nicht, bitte Text markieren."); } };
      $("#bm-weiter", d).onclick = () => (i < q.length ? zeige() : ende());
    };
    const zeige = () => {
      if (i >= q.length) return ende();
      const b = q[i], n = bVersuche(b);
      const tag = typeof akqHeuteZahl === "function" ? akqHeuteZahl() : null;
      const stellen = typeof akqStellenVon === "function" ? akqStellenVon(b) : [];
      const hilfe = { BIM: "BIM-Datenarbeit", Heizlast: "Heizlastberechnungen", "Entwässerung": "Entwässerungsgesuchen" }[leistungFuer(b)] || "";
      const gewonnen = (b.herkunft || []).filter((h) => !/\|job:/.test(h.id || "")).map((h) => h.titel).filter(Boolean);
      el.innerHTML = `<div class="shk-fort"><i style="width:${Math.round(((kette ? kette.nr - 1 : i) / (kette ? kette.von : q.length)) * 100)}%"></i></div>
        <div class="meta">Anruf ${kette ? kette.nr : i + 1} von ${kette ? kette.von : q.length}${b.km != null ? ` · ${b.km} km` : ""}${tag ? ` · heute ${tag[0]} von ${tag[1]} Kontakten` : ""}</div>
        <h2 style="margin:4px 0">${esc(b.name)}</h2>
        <div class="meta">${esc([b.strasse, [b.plz, b.ortname].filter(Boolean).join(" ")].filter(Boolean).join(", "))}${b.leistung ? " · " + esc(b.leistung) : ""}${b.status !== "Neu" ? " · " + esc(b.status) : ""}</div>
        ${n ? `<div class="b-nochmal">📞 Nochmal anrufen: ${n}× nicht erreicht</div>` : ""}
        <div class="knoepfe" style="margin:10px 0">
          <a class="btn haupt" style="font-size:18px" href="tel:${esc(String(b.telefon).replace(/[^\d+]/g, ""))}">📞 ${esc(b.telefon)}</a>
          ${b.web ? `<button class="btn" id="baweb">Website</button>` : ""}
        </div>
        <details open><summary class="meta">Gesprächsleitfaden</summary><div class="box">Guten Tag, ${esc(a.name || "…")} von ${esc(a.firma || "BIM und CAD")}. ${stellen.length ? `Ich habe gesehen, dass Sie gerade jemanden suchen: „${esc(akqBeruf(stellen[0].titel))}“. Bis die Stelle besetzt ist, kann ich Ihnen als Zuarbeit aushelfen${hilfe ? ", zum Beispiel bei " + hilfe : ""}.
Kurze Frage: Bleibt bei Ihnen gerade etwas liegen, das ich Ihnen abnehmen kann?
→ Personalabteilung dran: „Wer leitet bei Ihnen die Planung? Darf ich kurz mit der Person sprechen?“` : `Ich unterstütze Planungsbüros als Zuarbeit${hilfe ? " bei " + hilfe : ""}.
Kurze Frage: Haben Sie gerade oder demnächst etwas, bei dem Sie Unterstützung brauchen?`}
→ Ja / vielleicht: „Darf ich Ihnen kurz per Mail schicken, was ich mache? An welche Adresse?“
→ Nein: bedanken, „Kein Bedarf“ wählen, keine Mail.</div></details>
        ${stellen.length ? `<div class="b-info">Sucht gerade: ${stellen.slice(0, 3).map((t) => (/^https?:/.test(t.link || "") ? `<a href="${esc(t.link)}" target="_blank" rel="noopener">${esc(akqBeruf(t.titel))}</a>` : esc(akqBeruf(t.titel)))).join("; ")}</div>` : ""}
        ${gewonnen.length ? `<div class="b-info"><b>Nur für dich, nicht ansprechen:</b> gewonnen ${esc(gewonnen.slice(0, 2).join("; ").slice(0, 200))}</div>` : ""}
        ${bAnrufe(b).length ? `<div class="meta" style="margin:6px 0">${bAnrufe(b).slice(-3).reverse().map((v) => esc(v[0] + "  " + v[1])).join("<br>")}</div>` : ""}
        <div class="reihe"><div class="feld"><label>Ansprechpartner</label><input id="baap" value="${esc(b.ansprechpartner || "")}" placeholder="z. B. Frau Schmidt"></div>
          <div class="feld"><label>E-Mail (wenn ja gesagt)</label><input id="bamail" type="email" value="${esc(b.mail || "")}"></div></div>
        <div class="feld"><label>Notiz zum Gespräch (nur für dich)</label><textarea id="bakom" style="min-height:60px" placeholder="z. B. im Frühjahr wieder Projekte, Herr X ist zuständig"></textarea></div>
        <div class="knoepfe b-ergebnis">
          <button class="btn haupt" data-e="interesse">✓ Erreicht – Interesse, Mail danach</button>
          <button class="btn" data-e="nicht">Nicht erreicht – nochmal anrufen</button>
          <button class="btn" data-e="kein">✕ Kein Bedarf – keine Mail</button>
        </div>
        <div class="meta shk-tasten" style="margin:-2px 0 6px">Tasten: 1 Interesse · 2 nicht erreicht · 3 kein Bedarf · → überspringen</div>
        <div class="knoepfe"><button class="btn klein" id="bazur" ${i || (kette && kette.zurueck) ? "" : "disabled"}>← Vorheriger</button><button class="btn klein" id="baweiter">Überspringen →</button><button class="btn klein" id="bazu">Pause</button></div>`;
      if ($("#baweb", d)) $("#baweb", d).onclick = () => oeffnen(/^https?:/.test(b.web) ? b.web : "https://" + b.web);
      $("#bazur", d).onclick = () => { if (!i && kette && kette.zurueck) { d.remove(); return kette.zurueck(); } i = Math.max(0, i - 1); zeige(); };
      $("#baweiter", d).onclick = () => { i++; zeige(); };
      $("#bazu", d).onclick = () => { d.remove(); render(); };
      el.querySelectorAll("[data-e]").forEach((x) => x.onclick = async () => {
        const art = x.dataset.e;
        const mail = $("#bamail", d).value.trim(), ap = $("#baap", d).value.trim();
        if (art === "interesse" && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(mail)) { toast("Bitte die E-Mail-Adresse eintragen, die das Büro am Telefon genannt hat."); $("#bamail", d).focus(); return; }
        const [felder, text] = bAnrufErgebnis(b, art, $("#bakom", d).value);
        if (mail !== (b.mail || "")) felder.mail = mail;
        if (ap !== (b.ansprechpartner || "")) felder.ansprechpartner = ap;
        el.querySelectorAll("button").forEach((y) => y.disabled = true);
        const r = await speichere("/buero/" + encodeURIComponent(b.id), "PUT", { ...felder, verlauf_eintrag: text }).catch(() => null);
        if (!r) { el.querySelectorAll("button").forEach((y) => y.disabled = false); toast("Nicht gespeichert. Bitte noch einmal versuchen."); return; }
        Object.assign(b, felder); bueroAbleiten(b);
        b.verlauf = [...(b.verlauf || []), [new Date().toLocaleString("de-DE"), text]];
        erledigt++; i++;
        if (art === "interesse") return mailSchritt(b, ap);
        toast(art === "nicht" ? `Wieder auf der Anrufliste ab ${de(datum(felder.wiedervorlage))}.` : "Kein Bedarf: keine Mail, das Büro ruht.", 3000);
        zeige();
      });
    };
    zeige();
    const tasten = (e) => {
      if (!d.isConnected) return document.removeEventListener("keydown", tasten);
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const art = { 1: "interesse", 2: "nicht", 3: "kein" }[e.key];
      const k = art ? $(`#banruf [data-e="${art}"]`, d) : e.key === "ArrowRight" ? $("#baweiter", d) : e.key === "ArrowLeft" ? $("#bazur", d) : null;
      if (k && !k.disabled) { e.preventDefault(); k.click(); }
    };
    document.addEventListener("keydown", tasten);
  });
}

// --- In den Reiter Büros einhängen ---
function bAnrufEinbauen(el) {
  const knoepfe = el && el.querySelector(".knoepfe");
  if (!knoepfe || $("#banrufliste", el)) return;
  const q = bAnrufQueue(S.bueros), nochmal = q.filter(bNochmal).length;
  knoepfe.insertAdjacentHTML("afterbegin", `<button class="btn haupt" id="banrufliste">📞 Anrufliste${q.length ? ` <span class="shk-zahl">${q.length}</span>` : ""}</button>`);
  $("#banrufliste", el).title = nochmal ? `${q.length} anrufbar, davon ${nochmal} nochmal anrufen` : `${q.length} anrufbar`;
  $("#banrufliste", el).onclick = () => bAnrufDialog(typeof gefilterteBueros === "function" ? gefilterteBueros() : S.bueros);
  // Filter-Chip „Nochmal anrufen“ in der Status-Leiste
  const leiste = el.querySelector(".akq-btrichter"), alleNochmal = (S.bueros || []).filter(bNochmal).length;
  if (leiste && alleNochmal) {
    leiste.insertAdjacentHTML("beforeend", `<button class="chip ${S.bStatus === "Nochmal anrufen" ? "blau" : "gelb"}" data-s="Nochmal anrufen">📞 Nochmal anrufen ${alleNochmal}</button>`);
    leiste.lastElementChild.onclick = () => { S.bStatus = "Nochmal anrufen"; S.grenze = 60; render(); };
  }
  if (S.bStatus === "Nochmal anrufen") { const m = $("#bliste .meta", el); if (m) m.textContent = m.textContent.replace("Büros", "Büros: nochmal anrufen"); }
  // Marker „nochmal anrufen“ in der Liste
  el.querySelectorAll("#bliste .eintrag").forEach((k) => {
    const b = buero(k.dataset.id);
    if (b && bNochmal(b)) { const c = k.querySelector(".chips"); if (c) c.insertAdjacentHTML("afterbegin", `<span class="chip gelb">📞 nochmal anrufen</span>`); }
  });
}

(function bAnrufEinhaengen() {
  if (typeof BUERO_STATUS === "undefined") return;
  const st = document.createElement("style");
  st.textContent = `.b-nochmal { display: inline-block; margin-top: 6px; padding: 3px 10px; border-radius: 999px; background: var(--gelb-hell, #fff4d6); color: var(--text); font-size: 13px; font-weight: 600; }
    .b-info { margin: 8px 0; padding: 8px 10px; border-left: 3px solid var(--grau, #a0aec0); background: var(--hell); font-size: 13px; color: var(--text2); }
    .chip.gelb { background: var(--gelb-hell, #fff4d6); border-color: transparent; }
    @media (max-width: 640px) { .b-ergebnis .btn { flex: 1 1 100%; } }`;
  document.head.appendChild(st);
  const altInhalt = inhalt;
  inhalt = function () {
    const r = altInhalt();
    if (S.reiter === "bueros") bAnrufEinbauen($("#inhalt"));
    return r;
  };
  // Filter „Nochmal anrufen“ (wie „WV fällig“: kein echter Status)
  if (typeof gefilterteBueros === "function") {
    const altFilter = gefilterteBueros;
    gefilterteBueros = function () {
      if (S.bStatus !== "Nochmal anrufen") return altFilter();
      S.bStatus = "Alle";
      try { return altFilter().filter(bNochmal).sort((a, b) => (a.wv_d || 0) - (b.wv_d || 0)); }
      finally { S.bStatus = "Nochmal anrufen"; }
    };
  }
  // Im Büro: Knopf „Anruf erfassen“ (auch wenn die Wiedervorlage noch nicht fällig ist)
  const altDetail = bDetail;
  bDetail = function () {
    altDetail();
    const el = $("#bdetail"), b = S.bAktuell && buero(S.bAktuell);
    if (!el || !b) return;
    const k = el.querySelector(".knoepfe");
    if (!k) return;
    if (B_NICHT_ANRUFEN.has(b.status) && b.status !== "Kunde") {
      k.insertAdjacentHTML("afterbegin", `<span class="chip">${b.status === "Kein Bedarf" ? "ruht: kein Bedarf" : "gesperrt"}</span>`);
      return;
    }
    // Erst anrufen, Brief ist nur noch der Weg ohne Telefonnummer
    if (b.telefon) k.querySelectorAll(".brief.haupt").forEach((x) => x.classList.remove("haupt"));
    k.insertAdjacentHTML("afterbegin", b.telefon ? `<button class="btn haupt" id="banruf1">📞 Anruf erfassen</button>` : `<button class="btn" id="banruf1" title="Erst die Telefonnummer eintragen">📞 Anruf erfassen</button>`);
    if (bNochmal(b)) k.insertAdjacentHTML("afterend", `<div class="b-nochmal" style="margin:0 0 8px">📞 Nochmal anrufen: ${bVersuche(b)}× nicht erreicht${b.wv_d ? ", dran ab " + de(b.wv_d) : ""}</div>`);
    $("#banruf1", el).onclick = () => {
      if (!b.telefon) { toast("Für den Anruf fehlt die Telefonnummer. Unten im Feld „Telefon“ eintragen (z. B. aus dem Impressum)."); const f = el.querySelector('[data-k="telefon"]'); if (f) f.focus(); return; }
      bAnrufDialog([b], true);
    };
  };
})();
