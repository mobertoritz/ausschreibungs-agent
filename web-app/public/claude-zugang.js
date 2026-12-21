// =====================================================================
//  Auftragsmanager – Mit Claude verbinden: Zugang (nur lesen) ein-/ausschalten, Adresse kopieren, trennen.
//  Aufruf über Menü ⋮ → „Mit Claude verbinden“. Server: src/claude-zugang.js
// =====================================================================
"use strict";

function claudeDialog() {
  const zeit = (s) => new Date(s).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
  dialog(`<h2>Mit Claude verbinden</h2>
    <p class="meta">Danach kannst du Claude im Chat fragen: „Kunde Muster ist da, was ist der Stand?“ Claude liest dafür Kunden, Projekte, Angebote,
      Rechnungen, verschickte Mails und fehlende Unterlagen. Ändern oder verschicken kann Claude hier nichts.</p>
    <div id="cl-inhalt"><p class="laden">Lade …</p></div>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`, (hg) => {
    const feld = $("#cl-inhalt", hg);
    const zeigen = (d) => {
      if (!d.an) {
        feld.innerHTML = `<p><span class="chip">Zugang ist aus</span></p>
          <p class="hinweis">Beim Verbinden gehen Kundendaten an Claude (Anthropic), sobald du danach fragst.</p>
          <div class="knoepfe"><button class="btn haupt" id="cl-an">Zugang einschalten</button></div>`;
        $("#cl-an", feld).onclick = (e) => tun(e.target, "/claude-zugang", "PUT", { an: true });
        return;
      }
      const v = d.verbindungen;
      feld.innerHTML = `<p>${v.length ? `<span class="chip gruen">Verbunden</span>` : `<span class="chip gelb">Eingeschaltet, noch nicht verbunden</span>`}</p>
        ${v.map((x) => `<p class="meta">Verbunden seit ${esc(zeit(x.angelegt))} · ${x.zuletzt ? "zuletzt gefragt " + esc(zeit(x.zuletzt)) : "noch nichts gefragt"}</p>`).join("")}
        <div class="feld"><label for="cl-adr">Adresse für Claude</label><div class="cl-adr"><input id="cl-adr" readonly value="${esc(d.adresse)}"><button class="btn haupt" id="cl-kopie">Kopieren</button></div></div>
        <details class="an-block" ${v.length ? "" : "open"}><summary>So verbindest du Claude (einmalig)</summary><ol class="cl-schritte">
          <li><a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">Connectors in Claude öffnen</a></li>
          <li>„+ Add“ und dann „Add custom connector“ wählen, die Adresse einfügen, bestätigen.</li>
          <li>„Connect“ drücken. Es öffnet sich eine Seite vom Auftragsmanager: dort dein App-Passwort eingeben.</li>
          <li>Neuen Chat öffnen und nach einem Kunden fragen.</li></ol></details>
        <div class="knoepfe">${v.length ? `<button class="btn" id="cl-trennen">Verbindung trennen</button>` : ""}<button class="btn" id="cl-aus" style="color:var(--rot)">Zugang ausschalten</button></div>`;
      $("#cl-kopie", feld).onclick = () => navigator.clipboard.writeText(d.adresse).then(() => toast("Adresse kopiert"), () => { $("#cl-adr", feld).select(); toast("Bitte von Hand kopieren"); });
      $("#cl-aus", feld).onclick = (e) => tun(e.target, "/claude-zugang", "PUT", { an: false }, "Zugang ist aus, Claude liest nichts mehr");
      const t = $("#cl-trennen", feld);
      if (t) t.onclick = () => tun(t, "/claude-zugang/trennen", "POST", {}, "Getrennt");
    };
    const tun = async (knopf, pfad, m, daten, text) => {
      knopf.disabled = true;
      try { zeigen(await speichere(pfad, m, daten)); if (text) toast(text); } catch (e) { knopf.disabled = false; }
    };
    api("/claude-zugang").then(zeigen, (e) => { feld.innerHTML = `<p class="an-fehler">${esc(e.message)}</p>`; });
  });
}
