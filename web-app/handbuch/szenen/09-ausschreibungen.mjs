export default async (h) => {
  const { schritt: s, bild } = h, L = (t) => ({ in: "#inhalt", text: t });
  h.titel("Ausschreibungen");
  await s("Treffer öffnen", async () => { await h.neu(); await h.geh("auftraege"); await h.klick(L("Neubau Gesamtschule"), 700); await h.hoch(1150); await bild("ausschreibungen", { nr: [h.p.locator("select").filter({ hasText: "KI: passt gut" }).locator("visible=true"), "☆ Ansicht merken", "KI-Note 5 von 5", "Bekanntmachung öffnen", "👍 Interessant", "👎 Passt nicht", "css=#inhalt >> text=+3 T"] }); await h.hoch(); });
  await s("👍 Interessant springt zum nächsten Treffer", async () => { await h.klick("👍 Interessant", 900); });
  await s("Wiedervorlage +1 W und Auftragswert eintragen", async () => { await h.klick(L("Umbau Finanzamt"), 600); await h.klick(L("+1 W"), 600); const f = h.p.locator('#inhalt input[placeholder*="4.500"]').first(); await f.fill("3200"); await h.taste("Tab"); await h.pause(500); });
  await s("Anruf protokollieren", async () => { await h.klick("css=#inhalt button >> text=📞 Anruf", 500); await h.p.locator(".dialog textarea").first().fill("Frau Schmidt meldet sich nächste Woche."); await h.klick("Speichern", 800); await h.da("Frau Schmidt meldet"); });
  await s("👎 Passt nicht mit Grund", async () => { await h.klick(L("Projektleiter Versorgungstechnik"), 600); await h.klick(L("Zu weit weg"), 500); await h.klick("👎 Passt nicht", 900); });
  await s("Filter „KI: passt gut (4–5 ★)“", async () => { await h.p.locator("select").filter({ hasText: "KI: passt gut" }).locator("visible=true").first().selectOption({ label: "KI: passt gut (4–5 ★)" }); await h.pause(500); await h.da(/Einträge/); });
  await s("☆ Ansicht merken, Speichern", async () => { await h.klick("☆ Ansicht merken"); await h.klick("Speichern", 600); await h.da(/KI: passt gut.*×/); });
  await s("☐ Auswählen: mehrere gemeinsam ändern", async () => { await h.p.locator("select").filter({ hasText: "KI: passt gut" }).locator("visible=true").first().selectOption({ label: "Offene" }); await h.pause(400); await h.klick("☐ Auswählen", 400); for (const i of [0, 1]) await h.p.locator("#inhalt .eintrag").nth(i).click(); await h.pause(400); await bild("auswahl", { um: "css=#aw-balken", rand: 14 }); await h.klick("Auswahl beenden", 400); });
  await s("＋ → Eigener Auftrag", async () => { await h.plus("Eigener Auftrag"); await h.p.locator(".dialog input").first().fill("Lüftungskonzept Wohnhaus"); await bild("eigener-auftrag", { um: "css=.dialog" }); await h.klick("Anlegen", 900); await h.da("Lüftungskonzept Wohnhaus"); });
  await s("⟳ holt neue Treffer", async () => { await h.p.locator("header button").nth(-3).click(); await h.pause(1800); });
  h.titel("Pipeline");
  await s("Karte in die nächste Spalte ziehen", async () => { await h.geh("pipeline"); await h.pause(500); await bild("pipeline", {}); const q = h.p.locator("#inhalt [draggable=true]").filter({ hasText: "Umbau Finanzamt" }).first(); await q.dragTo(h.p.locator("#inhalt").getByText("Hierher ziehen").first()); await h.pause(900); });
  await s("Karte anklicken öffnet den Auftrag", async () => { await h.klick(L("Sanierung Wohnanlage"), 700); await h.da("Auftragswert"); });
};
