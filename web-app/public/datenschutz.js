// =====================================================================
//  Auftragsmanager – Datenschutz (DSGVO): Auskunft, Löschen/Sperren, Speicherfristen.
//  Aufruf über Menü ⋮ → „Datenschutz: Auskunft und Löschen“. Server: src/datenschutz.js
// =====================================================================
"use strict";

function dsgvoDialog(start) {
  dialog(`<h2>Datenschutz: Auskunft und Löschen</h2>
    <p class="meta">Fragt jemand, welche Daten du über ihn hast (Art. 15 DSGVO), oder will gelöscht werden (Art. 17): hier nach Mail-Adresse oder Name suchen.
      Rechnungen und Buchungen müssen 10 Jahre aufbewahrt werden. Die werden nicht gelöscht, sondern gesperrt.</p>
    <div class="reihe ds-suche"><div class="feld"><label for="ds-q">Mail-Adresse oder Name</label><input id="ds-q" type="search" value="${esc(start || "")}" placeholder="z. B. kunde@beispiel.de"></div>
      <div class="feld ds-los"><button class="btn haupt" id="ds-los">Suchen</button></div></div>
    <div id="ds-erg"></div>
    <details class="an-block" id="ds-frist"><summary>Speicherfrist: Anfragen ohne Auftrag nach 3 Jahren</summary><div id="ds-frist-l" class="meta">Lade …</div></details>
    <details class="an-block" id="ds-prot"><summary>Protokoll (was wann gelöscht wurde)</summary><div id="ds-prot-l" class="meta">Lade …</div></details>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    const erg = $("#ds-erg", hg);
    let erledigt = "";
    const suchen = async () => {
      const q = $("#ds-q", hg).value.trim();
      if (q !== suchen.letzte) erledigt = "";
      suchen.letzte = q;
      if (q.length < 3) { $("#ds-q", hg).classList.add("fehlt"); return toast("Bitte mindestens 3 Zeichen eingeben"); }
      $("#ds-q", hg).classList.remove("fehlt");
      erg.innerHTML = `<p class="laden">Suche …</p>`;
      let d;
      try { d = await api("/dsgvo/suche?q=" + encodeURIComponent(q)); } catch (e) { erg.innerHTML = `<p class="an-fehler">${esc(e.message)}</p>`; return; }
      const l = d.treffer || [];
      if (!l.length) { erg.innerHTML = `${erledigt ? `<p class="ds-erledigt">✓ ${esc(erledigt)}</p>` : ""}<p class="ds-leer">Zu „${esc(q)}“ ist nichts gespeichert. Das kannst du der Person so mitteilen.</p>`; return; }
      erg.innerHTML = `${erledigt ? `<p class="ds-erledigt">✓ ${esc(erledigt)}</p>` : ""}<p><b>${l.length} ${l.length === 1 ? "Eintrag" : "Einträge"}</b> zu „${esc(q)}“:</p>
        <div class="ds-liste">${l.map((x, i) => `<label class="ds-zeile"><input type="checkbox" data-i="${i}" ${x.gesperrt && x.aktion === "sperren" ? "" : "checked"}>
          <span><span class="chip">${esc(x.art)}</span> ${esc(x.titel || "(ohne Titel)")} <span class="meta">${esc(pjDeSicher(x.datum))}</span>
          ${x.aktion === "sperren" ? `<span class="chip gelb" title="${esc(x.grund)}">wird gesperrt${x.gesperrt ? " (schon gesperrt)" : ""}</span>` : `<span class="chip rot">wird gelöscht</span>`}</span></label>`).join("")}</div>
        <div class="knoepfe"><button class="btn" id="ds-auskunft">Auskunft als Datei</button><button class="btn" id="ds-weg" style="color:var(--rot)">Ausgewählte löschen …</button></div>
        <p class="hinweis">Die Auskunft ist eine Datei mit allen Einträgen, die du der Person schickst (selbst, per Mail). Gesperrte Einträge bleiben für das Finanzamt erhalten und sind markiert.</p>`;
      $("#ds-auskunft", hg).onclick = () => oeffnen("/api/dsgvo/auskunft?q=" + encodeURIComponent(q));
      $("#ds-weg", hg).onclick = async (e) => {
        const auswahl = [...erg.querySelectorAll("input[data-i]:checked")].map((c) => l[+c.dataset.i]).map((x) => ({ tabelle: x.tabelle, id: x.id }));
        if (!auswahl.length) return toast("Bitte mindestens einen Eintrag auswählen");
        const b = e.target;
        if (!b.dataset.sicher) { b.dataset.sicher = "1"; b.textContent = `Ja, ${auswahl.length} endgültig löschen/sperren`; b.classList.add("fg-sicher"); return; }
        b.disabled = true;
        try {
          const r = await speichere("/dsgvo/loeschen", "POST", { auswahl, bestaetigt: true });
          erledigt = `Erledigt: ${r.geloescht} gelöscht, ${r.gesperrt} gesperrt. Das steht im Protokoll.`;
          if (r.hinweise && r.hinweise.length) erg.insertAdjacentHTML("afterend", `<div class="an-fehler ds-hinweis">${r.hinweise.map((h) => esc(h)).join("<br>")}</div>`);
          if (typeof fgNachladen === "function") fgNachladen().catch(() => {});
          await suchen(); protokollLaden();
        } catch (err) { b.disabled = false; delete b.dataset.sicher; b.textContent = "Ausgewählte löschen …"; }
      };
    };
    const protokollLaden = async () => {
      try {
        const p = (await api("/dsgvo/protokoll")).protokoll || [];
        $("#ds-prot-l", hg).innerHTML = p.length ? p.slice(0, 50).map((x) => `<div>${esc(new Date(x.zeit).toLocaleString("de-DE"))} · ${esc(x.aktion)}: ${x.geloescht} gelöscht, ${x.gesperrt} gesperrt</div>`).join("")
          : "Noch nichts gelöscht.";
      } catch (e) { $("#ds-prot-l", hg).textContent = e.message; }
    };
    const fristLaden = async () => {
      try {
        const f = await api("/dsgvo/fristen");
        const l = f.anfragen || [];
        $("#ds-frist-l", hg).innerHTML = l.length ? `<p>${l.length} Anfragen ohne Auftrag sind älter als ${f.frist_jahre} Jahre:</p>
          ${l.slice(0, 30).map((a) => `<div>${esc(pjDeSicher(String(a.eingang || a.angelegt || "").slice(0, 10)))} · ${esc(a.von_name || a.von_mail || "")} · ${esc(a.betreff || "")}</div>`).join("")}
          <div class="knoepfe"><button class="btn" id="ds-frist-weg" style="color:var(--rot)">Alle ${l.length} löschen …</button></div>`
          : `Keine Anfrage ist älter als ${f.frist_jahre} Jahre. Sobald eine abläuft, erscheint sie auch unter Freigaben.`;
        const w = $("#ds-frist-weg", hg);
        if (w) w.onclick = async () => {
          if (!w.dataset.sicher) { w.dataset.sicher = "1"; w.textContent = `Ja, ${l.length} Anfragen endgültig löschen`; w.classList.add("fg-sicher"); return; }
          w.disabled = true;
          const r = await speichere("/dsgvo/loeschen", "POST", { auswahl: l.map((a) => ({ tabelle: "anfragen", id: a.id })), bestaetigt: true, grund: "frist" }).catch(() => null);
          if (r) { toast(`${r.geloescht} gelöscht, ${r.gesperrt} gesperrt.`, 5000); fristLaden(); protokollLaden(); if (typeof fgNachladen === "function") fgNachladen().catch(() => {}); }
          else w.disabled = false;
        };
      } catch (e) { $("#ds-frist-l", hg).textContent = e.message; }
    };
    $("#ds-los", hg).onclick = suchen;
    $("#ds-q", hg).onkeydown = (e) => { if (e.key === "Enter") suchen(); };
    $("#ds-frist", hg).ontoggle = () => { if ($("#ds-frist", hg).open) fristLaden(); };
    $("#ds-prot", hg).ontoggle = () => { if ($("#ds-prot", hg).open) protokollLaden(); };
    if (start) suchen(); else setTimeout(() => $("#ds-q", hg).focus(), 30);
  });
}
const pjDeSicher = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || "") ? d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4) : "");
