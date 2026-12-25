export default async (h) => {
  const { schritt: s, bild } = h;
  h.titel("Anmelden");
  await bild("anmelden", { um: "css=form", rand: 40 });
  await s("Passwort eingeben, Anmelden klicken", async () => { await h.p.fill("input[type=password]", "beispiel"); await h.klick("Anmelden", 1800); await h.da("Dein Tag"); });
  h.titel("Aufbau der Oberfläche");
  await bild("aufbau-titel", {}); await bild("aufbau", { nr: ["css=aside nav, nav", "css=#inhalt h2, #inhalt h1", ["Suchen oder Befehl", 0, 0], "css=header button >> nth=-4", "css=header button >> nth=-3", "css=header button >> nth=-2", ["css=header button >> nth=-1", 24, 0], ["Dunkel", 0, 0]] });
  await s("＋ öffnet das Menü zum Anlegen", async () => { await h.plus(); await h.da("Eigener Auftrag"); await bild("plus-menue", { um: "css=.menue" , rand: 16 }); await h.zu(); });
  await s("Strg+K öffnet die Suche, Name eintippen, Treffer öffnen", async () => { await h.taste("Control+k"); await h.da("Gehe zu"); await h.p.keyboard.type("Hartwig"); await h.pause(900); await h.da("Hartwig"); await bild("suche", { um: "css=.palette-hg > *", rand: 14, hoehe: 520 }); await h.taste("Enter"); await h.pause(800); });
  await s("Telefonnummer in die Suche tippen zeigt, wer anruft", async () => { await h.neu(); await h.taste("Control+k"); await h.p.keyboard.type("0221/000400"); await h.pause(900); await h.da("Planwerk Rheinland"); await h.zu(); });
  await s("Aufgabe über die Suche anlegen: „Müller anrufen morgen“", async () => { await h.taste("Control+k"); await h.p.keyboard.type("Müller anrufen morgen"); await h.pause(700); await h.da(/To-do|Aufgabe/); await h.zu(); });
  await s("Glocke zeigt die Erinnerungen", async () => { await h.p.locator("header button").nth(-4).click(); await h.da("Erinnerungen"); await bild("glocke", { um: "css=.glocke-panel", rand: 14 }); await h.p.locator("#inhalt").click({ position: { x: 5, y: 400 } }); await h.pause(); });
  await s("Dunkel schaltet um, Hell schaltet zurück", async () => { await h.neu(); await h.klick("Dunkel"); await h.klick("Hell"); });
  await s("Taste ? zeigt die Tastenkürzel", async () => { await h.neu(); await h.taste("?"); await h.da("Tastenkürzel"); await h.zu(); });
  await s("Alt+5 wechselt den Bereich, G dann K geht zum Kalender", async () => { await h.taste("Alt+5"); await h.da("Neues Angebot"); await h.p.keyboard.press("g"); await h.p.keyboard.press("k"); await h.pause(700); await h.da("Dezember 2026"); });
  h.titel("Einstellungen");
  await s("⋮ → Einstellungen öffnen, Felder ausfüllen, Speichern", async () => {
    await h.neu(); await h.menue(); await bild("punkte-menue", { um: "css=.menue", rand: 16 }); await h.klick("Einstellungen"); await h.da("Dein Name"); await h.hoch(1300);
    await bild("einstellungen", { um: "css=.dialog", rand: 12, nr: [["Absender"], ["Rechnungen"], ["Kunden"], ["Standort und Stundensatz"], ["Datensicherung"]] }); await h.klick("Speichern"); await h.hoch(); });
  await s("Datensicherung herunterladen", async () => { await h.menue("Einstellungen"); await h.klick("Datensicherung"); const [d] = await Promise.all([h.p.waitForEvent("download", { timeout: 8000 }), h.klick("Sicherung herunterladen")]); if (!/\.json/.test(d.suggestedFilename())) throw new Error(d.suggestedFilename()); await h.zu(); });
  await s("⋮ → So installierst du die App", async () => { await h.menue("So installierst du die App"); await h.da("Als App installieren"); await h.zu(); });
  h.titel("Handy");
  await s("Am Handy: Leiste unten, „Mehr“ zeigt alle Bereiche", async () => {
    await h.p.setViewportSize({ width: 390, height: 780 }); await h.neu(); await bild("handy-start", {}); await h.klick("Mehr"); await h.pause(500); });
  await s("Am Handy ein To-do anlegen und abhaken", async () => { await h.neu(); await h.geh("todos"); const f = h.p.locator("#inhalt input[type=text], #inhalt input:not([type])").first(); await f.fill("Kabel kaufen morgen"); await h.klick("Hinzufügen", 700); await bild("handy-todos", {}); });
  await s("Abmelden", async () => { await h.p.setViewportSize({ width: 1360, height: 850 }); await h.neu(); await h.menue("Abmelden"); await h.p.waitForSelector("input[type=password]", { timeout: 5000 }); });
};
