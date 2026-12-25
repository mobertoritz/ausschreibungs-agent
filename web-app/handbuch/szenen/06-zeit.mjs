export default async (h) => {
  const { schritt: s, bild } = h;
  h.titel("Zeiterfassung");
  await s("Uhr starten: Tätigkeit und Projekt eintragen, ▶", async () => { await h.neu(); await h.geh("zeit"); await h.p.fill("#z-was", "Raumliste prüfen"); await h.p.fill("#z-prj", "Wohnanlage Lindenhof"); await bild("zeit", { nr: ["css=#z-was", "css=#z-prj", "css=#z-los", "＋ Nachtragen", "css=.z-weiter", "Rechnung erstellen"] }); await h.klick("css=#z-los", 800); await h.da("Läuft seit"); });
  await s("Die Uhr läuft oben auf jeder Seite weiter, dort stoppen", async () => { await h.geh("kalender"); await h.demo({ stunden: 0.75 }); await h.uhr(); await h.pause(1200); await bild("uhr-oben", { um: "css=#uhr-mini", rand: 16 }); await h.klick("css=#uhr-mini button", 800); await h.geh("zeit"); await h.da("Raumliste prüfen"); });
  await s("Taste T startet und stoppt", async () => { await h.p.evaluate(() => document.activeElement.blur()); await h.taste("t"); await h.pause(700); await h.da("Läuft seit"); await h.taste("t"); await h.pause(700); });
  await s("＋ Nachtragen: Tag, Von und Dauer, Speichern", async () => { await h.klick("＋ Nachtragen"); await h.p.locator('.dialog input[placeholder*="2:30"]').fill("1:30"); await h.feld("Projekt / Kunde", "Akquise"); await bild("zeit-nachtragen", { um: "css=.dialog" }); await h.klick("Speichern", 800); });
  await s("Eintrag anklicken und ändern", async () => { await h.klick({ in: ".z-liste", text: "Heizlast Haus 3" }, 500); await h.da("Stundensatz"); await h.zu(); });
  await s("Aus Stunden eine offene Einnahme anlegen", async () => { await h.klick("Rechnung erstellen", 600); await bild("zeit-rechnung", { um: "css=.dialog" }); await h.klick("Rechnung anlegen", 1000); });
  await s("CSV laden", async () => { await Promise.all([h.p.waitForEvent("download"), h.klick({ in: "#inhalt", text: "CSV", genau: true })]); });
};
