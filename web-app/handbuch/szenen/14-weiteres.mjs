// Schritte aus dem Handbuch, die kein eigenes Bild haben
export default async (h) => {
  const { schritt: s } = h, L = (t) => ({ in: "#inhalt", text: t });
  h.titel("Weitere Schritte ohne Bild");
  await s("Heizlast: „Beispiel laden“, ＋ Raum, ＋ Bauteil, Raum kopieren", async () => {
    await h.neu(); await h.geh("projekte", "heizlast"); await h.klick("＋ Neues Projekt"); await h.p.locator(".dialog input").first().fill("Probehaus"); await h.klick("Anlegen", 1200); await h.klick("Beispiel laden", 1500);
    const raeume = () => h.p.locator(".hl-raum").count(); let n = await raeume(); if (!n) throw new Error("keine Räume");
    await h.klick("＋ Raum", 800); if ((await raeume()) !== n + 1) throw new Error("kein neuer Raum"); n++;
    const r = h.p.locator(".hl-raum").last(); if (!(await r.evaluate((x) => x.open))) await r.locator("summary").first().click(); await h.pause(300);
    await r.locator("button").filter({ hasText: "＋ Bauteil" }).click(); await h.pause(500); await r.locator("button").filter({ hasText: "Raum kopieren" }).click(); await h.pause(800); if ((await raeume()) !== n + 1) throw new Error("nicht kopiert"); });
  await s("Heizkörper: Vorlauf übernehmen, Monteur-Blatt (PDF)", async () => { const d = h.p.locator("#hl-hf"); await d.scrollIntoViewIfNeeded(); if (!(await d.evaluate((x) => x.open))) await d.locator("summary").first().click(); await h.pause(400); const a = d.locator("button").filter({ hasText: "Jedem Raum einen Heizkörper anlegen" }); if (await a.count()) { await a.click(); await h.pause(900); } const v = d.locator("button").filter({ hasText: /^Vorlauf auf/ }); if (await v.count()) { await v.click(); await h.pause(700); } await h.klick("Monteur-Blatt (PDF)", 4000); await h.zu(); });
  await s("Projekte: „⏱ Zeit starten“, stoppen, Rechnung „Aus Stunden“ füllen", async () => {
    await h.neu(); await h.geh("projekte"); await h.klick(L("Jonas Keller"), 900); await h.klick("Kunde hat zugesagt", 600); await h.klick("Projekt anlegen", 1500);
    await h.klick("Zeit starten", 900); await h.demo({ stunden: 2 }); await h.uhr(); await h.pause(1200); await h.klick("css=#uhr-mini button", 900);
    await h.neu(); await h.geh("projekte"); await h.klick(L("Jonas Keller"), 1200); const k = h.p.locator("#inhalt button").filter({ hasText: "Aus Stunden" }).first(); if (/\(0 Std/.test(await k.innerText())) throw new Error("Stunden fehlen: " + await k.innerText());
    await k.click(); await h.pause(1200); await h.da("Rechnung festschreiben"); });
  await s("Freigaben: „Nur Antwort, ohne Angebot“ und „Angebot bearbeiten“", async () => { await h.neu(); await h.geh("freigaben"); await h.klick("Angebot bearbeiten", 1200); await h.da("Positionen"); });
  await s("Kontakt: „🔥 Heizlast-Anfrage: Grundinfos abfragen“", async () => { await h.neu(); await h.geh("kontakte"); await h.klick(L("Architekturbüro Weitblick"), 700); await h.klick("Grundinfos abfragen", 1200); await h.zu(); });
  await s("Pipeline: Wiedervorlage fehlt, Karte öffnen und eintragen", async () => { await h.neu(); await h.geh("auftraege", "pipeline"); await h.klick(L("Neubau Kindertagesstätte"), 700); await h.klick(L("+1 W"), 600); });
  await s("Datensicherung: „Sicherung einspielen …“ ist da", async () => { await h.menue("Einstellungen"); await h.klick({ in: ".dialog", text: "Datensicherung" }, 400); await h.da("Sicherung einspielen"); await h.zu(); });
};
