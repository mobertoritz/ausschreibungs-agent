export default async (h) => {
  const { schritt: s, bild } = h, L = (t) => ({ in: "#inhalt", text: t });
  h.titel("Anfragen");
  await s("Anfrage öffnen und lesen", async () => { await h.neu(); await h.geh("anfragen"); await h.klick(L("Deniz Aydin"), 700); await h.hoch(1500); await bild("anfrage", { nr: ["Postfächer jetzt prüfen", "Wartet auf Kunde", "✔ Passt", "📁 Gehört zu", "🔥 Heizlast-Grundinfos", "Zum Angebot"] }); await h.hoch(); });
  await s("Filter: bimundcad.de, Wartet auf Kunde, Aussortiert, Alle", async () => { for (const f of ["bimundcad.de", "Alle Websites", "Wartet auf Kunde", "Aussortiert", "Alle", "Offen"]) await h.p.locator("#inhalt button").filter({ hasText: new RegExp("^" + f + "\\s*\\d") }).first().click().then(() => h.pause(350)); });
  await s("Punkt der Liste antippen und selbst setzen", async () => { await h.klick(L("Deniz Aydin"), 700); await h.klick(L("Fenster ·"), 600); await bild("punkt-setzen", { um: "css=.dialog, .menue" }); await h.zu(); });
  await s("Textbaustein einfügen", async () => { const e = h.p.locator("#inhalt select").filter({ hasText: "Textbaustein einfügen" }).first(); const v = (await h.p.locator("#inhalt textarea").first().inputValue()).length; await e.selectOption({ index: 2 }); await h.pause(600); if ((await h.p.locator("#inhalt textarea").first().inputValue()).length <= v) throw new Error("nichts eingefügt"); });
  await s("Entwurf speichern, Neu prüfen", async () => { await h.klick("Entwurf speichern", 700); await h.klick("Neu prüfen", 1800); });
  await s("Freigeben und senden", async () => { await h.klick("Freigeben und senden", 700); const j = h.p.locator("button").filter({ hasText: /^Ja/ }).locator("visible=true").first(); if (await j.count()) await j.click(); await h.pause(1800); });
  await s("＋ Anfrage einfügen: Text einfügen, Prüfen lassen", async () => { await h.neu(); await h.geh("anfragen"); await h.klick("＋ Anfrage einfügen"); await h.p.locator(".dialog input").first().fill("Karl Sommer"); await h.p.locator(".dialog textarea").first().fill("Hallo, wir brauchen eine Heizlast für ein Einfamilienhaus in 42699 Solingen, Baujahr 1981, 120 m²."); await bild("anfrage-einfuegen", { um: "css=.dialog" }); await h.klick("Prüfen lassen", 3000); await h.da("Karl Sommer"); });
  await s("Regeln für Antworten öffnen, zweite Website wählen", async () => { await h.klick("Regeln für Antworten", 700); await h.p.locator(".dialog button").filter({ hasText: "bimundcad.de" }).first().click(); await h.pause(400); await h.da("Pflicht-Unterlagen"); await h.zu(); });
  await s("Postfächer jetzt prüfen", async () => { await h.klick("Postfächer jetzt prüfen", 2500); });
  await s("Aussortieren und Erledigt", async () => { await h.klick(L("Karl Sommer"), 700); await h.klick("Aussortieren", 900); });
};
