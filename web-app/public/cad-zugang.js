// =====================================================================
//  Auftragsmanager – KI-Zugänge für Büros: Zugangscode fürs TGA-CAD anlegen, begrenzen, sperren.
//  Aufruf über Menü ⋮ → „KI-Zugänge für Büros“. Server: src/cad-zugang.js
// =====================================================================
"use strict";

function cadZugangDialog() {
  const tag = (s) => new Date(s.length === 10 ? s + "T12:00" : s).toLocaleDateString("de-DE");
  const dollar = (n) => n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
  const felder = (z = {}) => `<div class="feld"><label for="cz-name">Name des Büros</label><input id="cz-name" maxlength="100" value="${esc(z.name || "")}" placeholder="z. B. Planungsbüro Muster"></div>
    <div class="reihe"><div class="feld"><label for="cz-grenze">Grenze je Monat in US-Dollar</label><input id="cz-grenze" inputmode="decimal" value="${esc(String(z.grenze ?? 10).replace(".", ","))}"></div>
    <div class="feld"><label for="cz-bis">Gültig bis (freiwillig)</label><input id="cz-bis" type="date" value="${esc(z.bis || "")}"></div></div>`;
  const lesen = (el) => ({ name: $("#cz-name", el).value, grenze: $("#cz-grenze", el).value, bis: $("#cz-bis", el).value });

  dialog(`<h2>KI-Zugänge für Büros</h2>
    <p class="meta">Andere Büros nutzen damit die KI im TGA-CAD (Grundriss ablesen, Leitungen verlegen). Sie sehen nichts aus deinem Auftragsmanager.
      Die Kosten laufen über deinen Claude-Schlüssel, deshalb hat jedes Büro eine Grenze.</p>
    <div id="cz-inhalt"><p class="laden">Lade …</p></div>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    const feld = $("#cz-inhalt", hg);
    let d = null, offen = ""; // offen: "neu", "aendern:<id>", "frage:<löschen|code>:<id>"
    const status = (z) => z.gesperrt ? `<span class="chip rot">Gesperrt</span>` : z.abgelaufen ? `<span class="chip gelb">Abgelaufen</span>`
      : z.kosten >= z.grenze ? `<span class="chip gelb">Grenze erreicht</span>` : `<span class="chip gruen">Aktiv</span>`;
    const karte = (z) => {
      if (offen === "aendern:" + z.id) return `<div class="cz-karte" data-id="${esc(z.id)}">${felder(z)}<div class="knoepfe"><button class="btn haupt" data-tu="speichern">Speichern</button><button class="btn" data-tu="abbrechen">Abbrechen</button></div></div>`;
      const frage = offen === "frage:loeschen:" + z.id ? ["Zugang und Verbrauch von „" + z.name + "“ endgültig löschen?", "loeschen", "Löschen"]
        : offen === "frage:code:" + z.id ? ["Der bisherige Code von „" + z.name + "“ gilt dann sofort nicht mehr.", "code", "Neuen Code erzeugen"] : null;
      return `<div class="cz-karte" data-id="${esc(z.id)}"><div class="cz-kopf"><b>${esc(z.name)}</b>${status(z)}</div>
        <div class="cz-balken" role="img" aria-label="${z.prozent} % der Grenze verbraucht"><i style="width:${z.prozent}%" class="${z.prozent >= 100 ? "voll" : z.prozent >= 80 ? "knapp" : ""}"></i></div>
        <p class="meta">${dollar(z.kosten)} von ${dollar(z.grenze)} in diesem Monat · ${z.aufrufe} ${z.aufrufe === 1 ? "Aufruf" : "Aufrufe"} · ${z.zuletzt ? "zuletzt " + esc(tag(z.zuletzt)) : "noch nie benutzt"}${z.bis ? " · gültig bis " + esc(tag(z.bis)) : ""}</p>
        ${frage ? `<p>${esc(frage[0])}</p><div class="knoepfe"><button class="btn" style="color:var(--rot)" data-tu="${frage[1]}">${frage[2]}</button><button class="btn" data-tu="abbrechen">Abbrechen</button></div>`
          : `<div class="knoepfe"><button class="btn klein" data-tu="aendern">Ändern</button><button class="btn klein" data-tu="${z.gesperrt ? "entsperren" : "sperren"}">${z.gesperrt ? "Wieder freigeben" : "Sperren"}</button><button class="btn klein" data-tu="frage-code">Neuer Code</button><button class="btn klein" data-tu="frage-loeschen">Löschen</button></div>`}</div>`;
    };
    const zeigen = () => {
      const n = d.neu;
      feld.innerHTML = `${d.ki ? "" : `<p class="hl-warn">Es ist noch kein Claude-Schlüssel hinterlegt. Zugänge kannst du schon anlegen, die KI antwortet den Büros aber erst danach.</p>`}
        ${n ? `<div class="cz-karte neu" role="status"><b>Zugangscode für „${esc(n.name)}“</b><p class="meta">Er wird nur jetzt angezeigt. Gib ihn nur an dieses Büro. Es trägt ihn in FreeCAD unter „KI-Zugang“ ein.</p>
          <div class="feld cl-adr"><input id="cz-code" readonly value="${esc(n.code)}" aria-label="Zugangscode"><button class="btn haupt" id="cz-kopie">Kopieren</button></div></div>` : ""}
        ${d.zugaenge.length ? d.zugaenge.map(karte).join("") : offen === "neu" || n ? "" : `<p class="hinweis">Noch kein Büro hat einen Zugang.</p>`}
        ${offen === "neu" ? `<div class="cz-karte">${felder()}<div class="knoepfe"><button class="btn haupt" data-tu="anlegen">Zugang anlegen</button><button class="btn" data-tu="abbrechen">Abbrechen</button></div></div>`
          : `<div class="knoepfe"><button class="btn ${d.zugaenge.length ? "" : "haupt"}" data-tu="neu">＋ Neues Büro</button></div>`}
        <p class="hinweis">Die Grenze gilt je Kalendermonat. Überzogen wird höchstens um den letzten Aufruf. Pläne und Antworten werden hier nicht gespeichert.</p>`;
      if (n) $("#cz-kopie", feld).onclick = () => navigator.clipboard.writeText(n.code).then(() => toast("Code kopiert"), () => { $("#cz-code", feld).select(); toast("Bitte von Hand kopieren"); });
      for (const b of feld.querySelectorAll("[data-tu]")) b.onclick = () => tu(b);
      const e = $("#cz-name", feld);
      if (e) { e.focus(); for (const i of feld.querySelectorAll(".cz-karte input:not([readonly])")) i.onkeydown = (ev) => { if (ev.key === "Enter") i.closest(".cz-karte").querySelector(".btn.haupt").click(); }; }
    };
    const tu = async (b) => {
      const k = b.closest(".cz-karte"), id = k && k.dataset.id, was = b.dataset.tu, pfad = "/cad-zugang/" + id;
      const wechsel = { neu: "neu", abbrechen: "", aendern: "aendern:" + id, "frage-code": "frage:code:" + id, "frage-loeschen": "frage:loeschen:" + id };
      if (was in wechsel) { offen = wechsel[was]; if (was === "neu") d.neu = null; return zeigen(); }
      const [p, m, daten, text] = { anlegen: () => ["/cad-zugang", "POST", lesen(k), ""], speichern: () => [pfad, "PUT", lesen(k), "Gespeichert"], sperren: () => [pfad, "PUT", { gesperrt: true }, "Gesperrt, die KI ist für dieses Büro sofort aus"],
        entsperren: () => [pfad, "PUT", { gesperrt: false }, "Wieder freigegeben"], code: () => [pfad + "/code", "POST", {}, ""], loeschen: () => [pfad, "DELETE", undefined, "Gelöscht"] }[was]();
      b.disabled = true;
      try { const vorher = d.neu; d = await speichere(p, m, daten); if (!d.neu && vorher && d.zugaenge.some((z) => z.id === vorher.id)) d.neu = vorher; offen = ""; zeigen(); if (text) toast(text); }
      catch (e) { b.disabled = false; }
    };
    api("/cad-zugang").then((x) => { d = x; zeigen(); }, (e) => { feld.innerHTML = `<p class="an-fehler">${esc(e.message)}</p>`; });
  });
}
